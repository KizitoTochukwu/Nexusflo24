-- 1. Pipelines: managing is an owner/admin action.
DROP POLICY IF EXISTS pipelines_insert ON public.crm_pipelines;
DROP POLICY IF EXISTS pipelines_update ON public.crm_pipelines;
CREATE POLICY pipelines_insert ON public.crm_pipelines FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));
CREATE POLICY pipelines_update ON public.crm_pipelines FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

-- 2. Outreach campaigns: activation and approval only through the backend.
CREATE OR REPLACE FUNCTION public.guard_prospecting_campaign_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Backend functions (no end-user session) run the readiness and limit checks.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('active', 'approved') OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'A campaign must be launched from the campaign screen';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('active', 'approved') THEN
    RAISE EXCEPTION 'A campaign must be launched or resumed from the campaign screen';
  END IF;
  IF NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
    RAISE EXCEPTION 'Campaign approval is recorded when the campaign is launched';
  END IF;
  IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
    RAISE EXCEPTION 'A campaign cannot be moved to another workspace';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_prospecting_campaign_status ON public.prospecting_campaigns;
CREATE TRIGGER guard_prospecting_campaign_status
  BEFORE INSERT OR UPDATE ON public.prospecting_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.guard_prospecting_campaign_status();

-- 3. Community: authors must still be active members to change their content.
DROP POLICY IF EXISTS "author or moderator deletes posts" ON public.shop_community_posts;
CREATE POLICY "author or moderator deletes posts" ON public.shop_community_posts FOR DELETE TO authenticated
  USING ((author_user_id = auth.uid() AND public.is_community_member(auth.uid(), community_id))
         OR public.can_moderate_community(auth.uid(), community_id));
DROP POLICY IF EXISTS "author or moderator updates posts" ON public.shop_community_posts;
CREATE POLICY "author or moderator updates posts" ON public.shop_community_posts FOR UPDATE TO authenticated
  USING ((author_user_id = auth.uid() AND public.is_community_member(auth.uid(), community_id))
         OR public.can_moderate_community(auth.uid(), community_id))
  WITH CHECK ((author_user_id = auth.uid() AND public.is_community_member(auth.uid(), community_id))
         OR public.can_moderate_community(auth.uid(), community_id));
DROP POLICY IF EXISTS "author or moderator deletes comments" ON public.shop_community_comments;
CREATE POLICY "author or moderator deletes comments" ON public.shop_community_comments FOR DELETE TO authenticated
  USING ((author_user_id = auth.uid() AND public.is_community_member(auth.uid(), community_id))
         OR public.can_moderate_community(auth.uid(), community_id));

-- 4. Permission helpers only answer about the caller (backend callers, which
--    have no end-user session, may still ask about anyone).
CREATE OR REPLACE FUNCTION public.can_manage_commerce(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid())
    AND COALESCE(public.workspace_role(_user_id, _workspace_id) IN ('owner','admin','commerce_manager'), false)
$function$;

CREATE OR REPLACE FUNCTION public.can_fulfil_orders(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid())
    AND COALESCE(public.workspace_role(_user_id, _workspace_id) IN ('owner','admin','commerce_manager','fulfilment_staff'), false)
$function$;

CREATE OR REPLACE FUNCTION public.can_moderate_community(_user_id uuid, _community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid()) AND (
    EXISTS (
      SELECT 1 FROM public.shop_communities c
      WHERE c.id = _community_id
        AND public.can_manage_commerce(_user_id, c.workspace_id)
    ) OR EXISTS (
      SELECT 1 FROM public.shop_community_members m
      WHERE m.community_id = _community_id
        AND m.user_id = _user_id
        AND m.status = 'active'
        AND m.role IN ('owner','moderator')
    )
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.can_moderate_community(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_moderate_community(uuid, uuid) TO authenticated, service_role;

-- 5. Client Finder usage: signed-in members, staff and the backend only.
REVOKE EXECUTE ON FUNCTION public.client_finder_entitlements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_finder_entitlements(uuid) TO authenticated, service_role;