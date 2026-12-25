ALTER TABLE private.scheduler_state ADD COLUMN IF NOT EXISTS last_trusted_run_at timestamptz;

CREATE OR REPLACE FUNCTION public.scheduler_gate(_job text, _trusted boolean, _min_interval_seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
BEGIN
  IF _job IS NULL OR _job !~ '^[a-z0-9-]{1,64}$' THEN
    RETURN false;
  END IF;

  -- Only signed callers may run a scheduled job; unsigned calls are always refused.
  IF _trusted IS NOT TRUE THEN
    RETURN false;
  END IF;

  INSERT INTO private.scheduler_state (job, secured_at, last_trusted_run_at)
  VALUES (_job, now(), now())
  ON CONFLICT (job) DO UPDATE
    SET secured_at = COALESCE(private.scheduler_state.secured_at, now()),
        last_trusted_run_at = now();
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.scheduler_gate(text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scheduler_gate(text, boolean, integer) TO service_role;