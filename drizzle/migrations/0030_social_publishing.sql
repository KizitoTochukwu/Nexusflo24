CREATE POLICY "Members read social media"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'social-media' AND public.is_workspace_member(auth.uid(), ((storage.foldername(name))[1])::uuid));

CREATE POLICY "Admins upload social media"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'social-media' AND public.is_workspace_admin(auth.uid(), ((storage.foldername(name))[1])::uuid));

CREATE POLICY "Admins delete social media"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'social-media' AND public.is_workspace_admin(auth.uid(), ((storage.foldername(name))[1])::uuid));

CREATE UNIQUE INDEX IF NOT EXISTS social_post_destinations_post_network_uidx
  ON public.social_post_destinations(post_id, network);
CREATE INDEX IF NOT EXISTS social_post_destinations_status_idx
  ON public.social_post_destinations(status);

ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.social_post_destinations ADD COLUMN IF NOT EXISTS publishing_started_at timestamptz;