-- store_requests: constrained public submissions
DROP POLICY IF EXISTS "Anyone can submit a store request" ON public.store_requests;
CREATE POLICY "Anyone can submit a store request" ON public.store_requests
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND (user_id IS NULL OR user_id = (select auth.uid()))
    AND request_type IN ('configuration','finder','custom','bundle','plan')
    AND (estimated_price_pence IS NULL OR estimated_price_pence >= 0)
    AND coalesce(char_length(full_name), 0) <= 200
    AND coalesce(char_length(email), 0) <= 320
    AND coalesce(char_length(phone), 0) <= 50
    AND coalesce(char_length(business_name), 0) <= 200
    AND coalesce(char_length(website), 0) <= 500
    AND coalesce(char_length(industry), 0) <= 200
    AND coalesce(char_length(product_slug), 0) <= 200
    AND coalesce(char_length(bundle_slug), 0) <= 200
    AND coalesce(char_length(plan_slug), 0) <= 200
    AND coalesce(char_length(message), 0) <= 5000
    AND coalesce(char_length(answers::text), 0) <= 20000
  );

-- credit_pricing_rules: admins already covered by "Admin manages pricing" (ALL)
DROP POLICY IF EXISTS "Anyone authed views pricing" ON public.credit_pricing_rules;

-- prospecting_plan_limits: staff already covered by cf_limits_staff_write (ALL)
DROP POLICY IF EXISTS "cf_limits_read" ON public.prospecting_plan_limits;

-- regional_prices: admin read only
DROP POLICY IF EXISTS "Authenticated users can read regional_prices" ON public.regional_prices;
CREATE POLICY "Admins can read regional_prices" ON public.regional_prices
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::app_role)));

-- roi_calculator_settings: admin read only (public reads go through get_roi_calculator_settings)
DROP POLICY IF EXISTS "Anyone can read ROI calculator settings" ON public.roi_calculator_settings;
CREATE POLICY "Admins can read ROI calculator settings" ON public.roi_calculator_settings
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::app_role)));

-- platform_plan_versions: platform staff only
DROP POLICY IF EXISTS "Anyone can read plan versions" ON public.platform_plan_versions;
CREATE POLICY "Platform staff can read plan versions" ON public.platform_plan_versions
  FOR SELECT TO authenticated
  USING ((select public.is_platform_staff((select auth.uid()))));

-- storage: public buckets serve files by public URL without a SELECT policy;
-- scope listing to the caller's own folders
DROP POLICY IF EXISTS "Avatars are publicly accessible" ON storage.objects;
CREATE POLICY "Users can list own avatar files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);

DROP POLICY IF EXISTS "Email assets are publicly accessible" ON storage.objects;
CREATE POLICY "Workspace members can list email assets" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'email-assets'
    AND (storage.foldername(name))[1] IN (select w::text from public.user_workspace_ids((select auth.uid())) w)
  );

DROP POLICY IF EXISTS "Anyone can view funnel assets" ON storage.objects;
CREATE POLICY "Workspace members can list funnel assets" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'funnel-assets'
    AND (storage.foldername(name))[1] IN (select w::text from public.user_workspace_ids((select auth.uid())) w)
  );

DROP POLICY IF EXISTS "Public can view blog assets" ON storage.objects;
CREATE POLICY "Admins and staff can list blog assets" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'blog-assets'
    AND (
      (select public.has_role((select auth.uid()), 'admin'::app_role))
      OR (select public.is_platform_staff((select auth.uid())))
    )
  );