-- 1. Internal trigger key, kept in a schema the API does not expose
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.internal_keys (
  name text PRIMARY KEY,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.internal_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.internal_keys FROM PUBLIC, anon, authenticated;

INSERT INTO private.internal_keys (name, value)
VALUES (
  'internal_trigger',
  replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
)
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.internal_trigger_key()
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT value FROM private.internal_keys WHERE name = 'internal_trigger' LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.internal_trigger_key() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_internal_trigger_key(_candidate text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _candidate IS NOT NULL
     AND length(_candidate) >= 32
     AND _candidate = public.internal_trigger_key()
$$;
REVOKE ALL ON FUNCTION public.verify_internal_trigger_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_internal_trigger_key(text) TO service_role;

CREATE OR REPLACE FUNCTION public.invoke_internal_function(_name text, _body jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _request_id bigint;
BEGIN
  IF _name IS NULL OR _name !~ '^[a-z0-9-]+$' THEN
    RAISE EXCEPTION 'invalid function name';
  END IF;
  SELECT net.http_post(
    url := 'https://stuaikfyuwcjmchcvfie.supabase.co/functions/v1/' || _name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-secret', public.internal_trigger_key()
    ),
    body := COALESCE(_body, '{}'::jsonb),
    timeout_milliseconds := 60000
  ) INTO _request_id;
  RETURN _request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.invoke_internal_function(text, jsonb) FROM PUBLIC, anon, authenticated;

-- 2. Triggers send the internal key instead of a public header
CREATE OR REPLACE FUNCTION public.dispatch_blog_linkedin_share()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'published'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN

    IF NEW.linkedin_shared_at IS NULL THEN
      BEGIN
        PERFORM public.invoke_internal_function('share-to-linkedin', jsonb_build_object('post_id', NEW.id));
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'dispatch linkedin failed: %', SQLERRM;
      END;
    END IF;

    IF NEW.facebook_shared_at IS NULL OR NEW.instagram_shared_at IS NULL THEN
      BEGIN
        PERFORM public.invoke_internal_function('share-to-meta', jsonb_build_object('post_id', NEW.id));
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'dispatch meta failed: %', SQLERRM;
      END;
    END IF;

  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_lead_score_on_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _delta integer;
  _new_score integer;
  _old_status text;
  _new_status text;
  _lead_ws_id uuid;
  _lead_owner_id uuid;
  _lead_assigned_id uuid;
  _notify_target_user uuid;
  _rules jsonb;
  _bands jsonb;
  _hot integer;
  _warm integer;
BEGIN
  SELECT score, status, workspace_id, user_id, assigned_owner_id
  INTO _new_score, _old_status, _lead_ws_id, _lead_owner_id, _lead_assigned_id
  FROM public.leads
  WHERE id = NEW.lead_id;

  SELECT rules, bands INTO _rules, _bands
  FROM public.lead_scoring_settings
  WHERE workspace_id = _lead_ws_id;

  IF _rules IS NOT NULL AND _rules ? NEW.type THEN
    _delta := COALESCE((_rules ->> NEW.type)::integer, 0);
  ELSE
    _delta := CASE NEW.type
      WHEN 'form_submit' THEN 10
      WHEN 'email_open' THEN 5
      WHEN 'link_click' THEN 10
      WHEN 'lead_magnet_download' THEN 20
      WHEN 'website_visit' THEN 5
      WHEN 'pricing_page_visit' THEN 25
      WHEN 'webinar_registration' THEN 30
      WHEN 'call_booking' THEN 50
      WHEN 'email_unsubscribe' THEN -50
      ELSE 0
    END;
  END IF;

  IF _delta = 0 THEN
    RETURN NEW;
  END IF;

  _hot := COALESCE((_bands ->> 'hot')::integer, 81);
  _warm := COALESCE((_bands ->> 'warm')::integer, 21);

  _new_score := GREATEST(0, COALESCE(_new_score, 0) + _delta);

  _new_status := CASE
    WHEN _new_score >= _hot THEN 'Hot'
    WHEN _new_score >= _warm THEN 'Warm'
    ELSE 'New'
  END;

  UPDATE public.leads
  SET score = _new_score,
      status = _new_status,
      updated_at = now()
  WHERE id = NEW.lead_id;

  IF _new_status = 'Hot' AND _old_status IS DISTINCT FROM 'Hot' THEN
    _notify_target_user := COALESCE(_lead_assigned_id, _lead_owner_id);

    INSERT INTO public.notifications (workspace_id, user_id, title, body, type, meta)
    VALUES (
      _lead_ws_id,
      _notify_target_user,
      '🔥 Hot Lead Alert',
      'A lead scored ' || _new_score || ' and is now a Hot Lead!',
      'lead_hot',
      jsonb_build_object('lead_id', NEW.lead_id, 'score', _new_score)
    );

    BEGIN
      PERFORM public.invoke_internal_function(
        'notify-hot-lead',
        jsonb_build_object(
          'lead_id', NEW.lead_id,
          'workspace_id', _lead_ws_id,
          'score', _new_score,
          'notify_user_id', _notify_target_user
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'notify-hot-lead dispatch failed: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$function$;

-- 3. Private access key per shop order
ALTER TABLE public.shop_orders
  ADD COLUMN IF NOT EXISTS access_token text NOT NULL
  DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

-- 4. Shop claims use the confirmed sign-in email, not the editable profile email
CREATE OR REPLACE FUNCTION public.auth_verified_email()
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(u.email)
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.email_confirmed_at IS NOT NULL
    AND COALESCE(u.email, '') <> ''
$$;
REVOKE ALL ON FUNCTION public.auth_verified_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_verified_email() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_shop_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _count integer := 0;
BEGIN
  IF _uid IS NULL THEN RETURN 0; END IF;

  _email := public.auth_verified_email();
  IF _email IS NULL OR _email = '' THEN RETURN 0; END IF;

  WITH claimed AS (
    UPDATE public.shop_orders
    SET user_id = _uid, updated_at = now()
    WHERE user_id IS NULL AND lower(email) = _email
    RETURNING id
  )
  SELECT count(*) INTO _count FROM claimed;

  UPDATE public.shop_customers
  SET user_id = _uid, updated_at = now()
  WHERE user_id IS NULL AND lower(email) = _email;

  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_shop_entitlements()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _count integer := 0;
BEGIN
  IF _uid IS NULL THEN RETURN 0; END IF;
  _email := public.auth_verified_email();
  IF _email IS NULL OR _email = '' THEN RETURN 0; END IF;

  WITH claimed AS (
    UPDATE public.shop_entitlements e
    SET user_id = _uid, updated_at = now()
    WHERE e.user_id IS NULL AND lower(e.email) = _email
    RETURNING e.id
  )
  SELECT count(*) INTO _count FROM claimed;
  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_community_memberships()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _count integer := 0;
BEGIN
  IF _uid IS NULL THEN RETURN 0; END IF;
  _email := public.auth_verified_email();
  IF _email IS NULL OR _email = '' THEN RETURN 0; END IF;

  WITH claimed AS (
    UPDATE public.shop_community_members m
    SET user_id = _uid
    WHERE m.user_id IS NULL AND lower(m.email) = _email
      AND NOT EXISTS (
        SELECT 1 FROM public.shop_community_members x
        WHERE x.community_id = m.community_id AND x.user_id = _uid
      )
    RETURNING m.id
  )
  SELECT count(*) INTO _count FROM claimed;
  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.has_shop_entitlement(_kind text, _resource_ref text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_entitlements e
    WHERE e.kind = _kind
      AND e.resource_ref = _resource_ref
      AND e.status = 'active'
      AND (e.expires_at IS NULL OR e.expires_at > now())
      AND (
        e.user_id = auth.uid()
        OR lower(e.email) = public.auth_verified_email()
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_my_shop_entitlements()
RETURNS TABLE(id uuid, kind text, resource_ref text, resource_label text, status text, granted_at timestamp with time zone, expires_at timestamp with time zone, product_id uuid, store_slug text, store_name text, order_id uuid)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT e.id, e.kind, e.resource_ref, e.resource_label, e.status,
         e.granted_at, e.expires_at, e.product_id,
         s.slug, s.name, e.order_id
  FROM public.shop_entitlements e
  JOIN public.shop_stores s ON s.id = e.store_id
  WHERE auth.uid() IS NOT NULL
    AND (e.user_id = auth.uid() OR lower(e.email) = public.auth_verified_email())
  ORDER BY e.granted_at DESC;
$function$;

-- 5. Academy: paid lesson links only for people who paid, and for managers
CREATE OR REPLACE FUNCTION public.academy_public_modules(_modules jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
    CASE WHEN jsonb_typeof(m -> 'lessons') = 'array' THEN
      jsonb_set(m, '{lessons}', COALESCE((
        SELECT jsonb_agg(
          CASE WHEN jsonb_typeof(l) = 'object'
               THEN jsonb_build_object('title', l -> 'title', 'duration', l -> 'duration')
               ELSE l END)
        FROM jsonb_array_elements(m -> 'lessons') l
      ), '[]'::jsonb))
    ELSE m END
  ), '[]'::jsonb)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_modules) = 'array' THEN _modules ELSE '[]'::jsonb END) m
$$;

CREATE OR REPLACE FUNCTION public.get_academy_courses()
RETURNS SETOF public.academy_courses
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (jsonb_populate_record(
    NULL::public.academy_courses,
    to_jsonb(c) || jsonb_build_object('modules',
      CASE WHEN NOT c.premium
             OR (auth.uid() IS NOT NULL AND public.is_academy_manager(auth.uid()))
             OR EXISTS (
               SELECT 1 FROM public.academy_enrolments e
               WHERE e.user_id = auth.uid()
                 AND e.course_slug = c.slug
                 AND e.status IN ('awaiting_date', 'scheduled', 'completed')
             )
           THEN c.modules
           ELSE public.academy_public_modules(c.modules) END)
  )).*
  FROM public.academy_courses c
  WHERE c.published
  ORDER BY c.position
$$;
REVOKE ALL ON FUNCTION public.get_academy_courses() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_academy_courses() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Published courses are public" ON public.academy_courses;
CREATE POLICY "Managers read courses" ON public.academy_courses
  FOR SELECT TO authenticated
  USING ((SELECT public.is_academy_manager((SELECT auth.uid()))));