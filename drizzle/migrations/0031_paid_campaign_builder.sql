ALTER TABLE public.ad_campaigns
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'synced',
  ADD COLUMN IF NOT EXISTS client_request_id uuid,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS launched_at timestamptz,
  ADD COLUMN IF NOT EXISTS destination_url text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS page_id text,
  ADD COLUMN IF NOT EXISTS page_name text,
  ADD COLUMN IF NOT EXISTS instagram_actor_id text,
  ADD COLUMN IF NOT EXISTS placements jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS targeting jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS creative jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS external_ad_set_id text,
  ADD COLUMN IF NOT EXISTS external_creative_id text,
  ADD COLUMN IF NOT EXISTS external_ad_id text,
  ADD COLUMN IF NOT EXISTS effective_status text,
  ADD COLUMN IF NOT EXISTS review_feedback text,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS launch_lock_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS ad_campaigns_client_request_uidx ON public.ad_campaigns(workspace_id, client_request_id);
CREATE INDEX IF NOT EXISTS ad_campaigns_utm_idx ON public.ad_campaigns(workspace_id, utm_campaign);
CREATE UNIQUE INDEX IF NOT EXISTS ad_metrics_campaign_date_full_uidx ON public.ad_metrics_daily(campaign_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS ad_attr_lead_uidx ON public.ad_lead_attribution(lead_id);

CREATE OR REPLACE FUNCTION public.mark_ad_attribution_booked()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.workspace_id IS NULL THEN RETURN NEW; END IF;
  UPDATE public.ad_lead_attribution a
     SET has_appointment = true, updated_at = now()
   WHERE a.workspace_id = NEW.workspace_id
     AND a.has_appointment = false
     AND (
       (NEW.lead_id IS NOT NULL AND a.lead_id = NEW.lead_id)
       OR (NEW.guest_email IS NOT NULL AND lower(a.lead_email) = lower(NEW.guest_email))
     );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS bookings_mark_ad_attribution ON public.bookings;
CREATE TRIGGER bookings_mark_ad_attribution AFTER INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.mark_ad_attribution_booked();