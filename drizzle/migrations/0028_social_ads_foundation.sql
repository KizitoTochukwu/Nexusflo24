ALTER TABLE public.ad_sync_logs ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

CREATE TABLE public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  ad_account_id uuid REFERENCES public.ad_accounts(id) ON DELETE SET NULL,
  provider text NOT NULL,
  external_campaign_id text NOT NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  objective text,
  sub_channel text,
  budget_amount numeric NOT NULL DEFAULT 0,
  budget_type text NOT NULL DEFAULT 'daily',
  currency text NOT NULL DEFAULT 'GBP',
  start_date date,
  end_date date,
  audience_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  external_url text,
  is_demo boolean NOT NULL DEFAULT false,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, external_campaign_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_campaigns TO authenticated;
GRANT ALL ON public.ad_campaigns TO service_role;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
CREATE INDEX ad_campaigns_account_idx ON public.ad_campaigns(ad_account_id);
CREATE INDEX ad_campaigns_ws_created_idx ON public.ad_campaigns(workspace_id, created_at DESC);

CREATE TABLE public.ad_ad_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  external_ad_set_id text,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  budget_amount numeric NOT NULL DEFAULT 0,
  targeting_summary text,
  spend numeric NOT NULL DEFAULT 0,
  impressions bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0,
  leads integer NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_ad_sets TO authenticated;
GRANT ALL ON public.ad_ad_sets TO service_role;
ALTER TABLE public.ad_ad_sets ENABLE ROW LEVEL SECURITY;
CREATE INDEX ad_ad_sets_campaign_idx ON public.ad_ad_sets(campaign_id);
CREATE INDEX ad_ad_sets_ws_idx ON public.ad_ad_sets(workspace_id);

CREATE TABLE public.ad_creatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  ad_set_id uuid REFERENCES public.ad_ad_sets(id) ON DELETE SET NULL,
  external_ad_id text,
  name text NOT NULL,
  format text,
  headline text,
  body text,
  thumbnail_url text,
  destination_url text,
  status text NOT NULL DEFAULT 'active',
  spend numeric NOT NULL DEFAULT 0,
  impressions bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0,
  leads integer NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_creatives TO authenticated;
GRANT ALL ON public.ad_creatives TO service_role;
ALTER TABLE public.ad_creatives ENABLE ROW LEVEL SECURITY;
CREATE INDEX ad_creatives_campaign_idx ON public.ad_creatives(campaign_id);
CREATE INDEX ad_creatives_set_idx ON public.ad_creatives(ad_set_id);
CREATE INDEX ad_creatives_ws_idx ON public.ad_creatives(workspace_id);

CREATE TABLE public.ad_metrics_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  ad_account_id uuid REFERENCES public.ad_accounts(id) ON DELETE SET NULL,
  provider text NOT NULL,
  date date NOT NULL,
  spend numeric NOT NULL DEFAULT 0,
  impressions bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0,
  leads integer NOT NULL DEFAULT 0,
  qualified_leads integer NOT NULL DEFAULT 0,
  appointments integer NOT NULL DEFAULT 0,
  won_deals integer NOT NULL DEFAULT 0,
  revenue numeric NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_metrics_daily TO authenticated;
GRANT ALL ON public.ad_metrics_daily TO service_role;
ALTER TABLE public.ad_metrics_daily ENABLE ROW LEVEL SECURITY;
CREATE INDEX ad_metrics_ws_date_idx ON public.ad_metrics_daily(workspace_id, date);
CREATE INDEX ad_metrics_campaign_date_idx ON public.ad_metrics_daily(campaign_id, date);
CREATE INDEX ad_metrics_account_idx ON public.ad_metrics_daily(ad_account_id);
CREATE UNIQUE INDEX ad_metrics_campaign_day_uidx ON public.ad_metrics_daily(campaign_id, date) WHERE campaign_id IS NOT NULL;

CREATE TABLE public.ad_lead_attribution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  lead_name text,
  lead_email text,
  provider text,
  channel text,
  source text,
  campaign_id uuid REFERENCES public.ad_campaigns(id) ON DELETE SET NULL,
  campaign_name text,
  ad_set_name text,
  creative_name text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  landing_page text,
  first_touch_at timestamptz,
  last_touch_at timestamptz,
  touch_count integer NOT NULL DEFAULT 1,
  is_qualified boolean NOT NULL DEFAULT false,
  has_appointment boolean NOT NULL DEFAULT false,
  deal_status text,
  cost_per_lead numeric NOT NULL DEFAULT 0,
  revenue_attributed numeric NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_lead_attribution TO authenticated;
GRANT ALL ON public.ad_lead_attribution TO service_role;
ALTER TABLE public.ad_lead_attribution ENABLE ROW LEVEL SECURITY;
CREATE INDEX ad_attr_ws_created_idx ON public.ad_lead_attribution(workspace_id, created_at DESC);
CREATE INDEX ad_attr_campaign_idx ON public.ad_lead_attribution(campaign_id);
CREATE INDEX ad_attr_lead_idx ON public.ad_lead_attribution(lead_id);

CREATE TABLE public.social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_by uuid,
  caption text NOT NULL DEFAULT '',
  media_urls text[] NOT NULL DEFAULT '{}',
  link_url text,
  status text NOT NULL DEFAULT 'draft',
  scheduled_at timestamptz,
  published_at timestamptz,
  timezone text NOT NULL DEFAULT 'Europe/London',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_posts TO authenticated;
GRANT ALL ON public.social_posts TO service_role;
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
CREATE INDEX social_posts_ws_sched_idx ON public.social_posts(workspace_id, scheduled_at);
CREATE INDEX social_posts_status_sched_idx ON public.social_posts(status, scheduled_at);

CREATE TABLE public.social_post_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  network text NOT NULL,
  target_id text,
  target_name text,
  caption_override text,
  status text NOT NULL DEFAULT 'pending',
  external_post_id text,
  external_url text,
  last_error text,
  attempts integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_post_destinations TO authenticated;
GRANT ALL ON public.social_post_destinations TO service_role;
ALTER TABLE public.social_post_destinations ENABLE ROW LEVEL SECURITY;
CREATE INDEX social_dest_post_idx ON public.social_post_destinations(post_id);
CREATE INDEX social_dest_ws_idx ON public.social_post_destinations(workspace_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ad_campaigns','ad_ad_sets','ad_creatives','ad_metrics_daily','ad_lead_attribution','social_posts','social_post_destinations'] LOOP
    EXECUTE format('CREATE POLICY "Members view %1$s" ON public.%1$I FOR SELECT TO authenticated USING (public.is_workspace_member(auth.uid(), workspace_id))', t);
    EXECUTE format('CREATE POLICY "Admins insert %1$s" ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id))', t);
    EXECUTE format('CREATE POLICY "Admins update %1$s" ON public.%1$I FOR UPDATE TO authenticated USING (public.is_workspace_admin(auth.uid(), workspace_id)) WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id))', t);
    EXECUTE format('CREATE POLICY "Admins delete %1$s" ON public.%1$I FOR DELETE TO authenticated USING (public.is_workspace_admin(auth.uid(), workspace_id))', t);
    EXECUTE format('CREATE TRIGGER %1$s_updated_at BEFORE UPDATE ON public.%1$I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t);
  END LOOP;
END $$;

CREATE POLICY "Admins insert ad sync logs" ON public.ad_sync_logs FOR INSERT TO authenticated WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));
CREATE POLICY "Admins delete demo ad sync logs" ON public.ad_sync_logs FOR DELETE TO authenticated USING (is_demo AND public.is_workspace_admin(auth.uid(), workspace_id));