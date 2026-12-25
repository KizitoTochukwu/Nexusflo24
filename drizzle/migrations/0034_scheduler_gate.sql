CREATE TABLE IF NOT EXISTS private.scheduler_state (
  job text PRIMARY KEY,
  secured_at timestamptz,
  last_open_run_at timestamptz
);
ALTER TABLE private.scheduler_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.scheduler_state FROM PUBLIC, anon, authenticated;

-- Returns true when this run may proceed.
--  * A signed (trusted) run always proceeds and permanently closes the unsigned path for that job.
--  * An unsigned run proceeds only while no signed run has ever been seen, and at most once per interval.
CREATE OR REPLACE FUNCTION public.scheduler_gate(_job text, _trusted boolean, _min_interval_seconds integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  _row private.scheduler_state%ROWTYPE;
BEGIN
  IF _job IS NULL OR _job !~ '^[a-z0-9-]{1,64}$' THEN
    RETURN false;
  END IF;

  INSERT INTO private.scheduler_state (job) VALUES (_job) ON CONFLICT (job) DO NOTHING;
  SELECT * INTO _row FROM private.scheduler_state WHERE job = _job FOR UPDATE;

  IF _trusted THEN
    IF _row.secured_at IS NULL THEN
      UPDATE private.scheduler_state SET secured_at = now() WHERE job = _job;
    END IF;
    RETURN true;
  END IF;

  IF _row.secured_at IS NOT NULL THEN
    RETURN false;
  END IF;
  IF _row.last_open_run_at IS NOT NULL
     AND _row.last_open_run_at > now() - make_interval(secs => GREATEST(COALESCE(_min_interval_seconds, 60), 1)) THEN
    RETURN false;
  END IF;

  UPDATE private.scheduler_state SET last_open_run_at = now() WHERE job = _job;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.scheduler_gate(text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scheduler_gate(text, boolean, integer) TO service_role;