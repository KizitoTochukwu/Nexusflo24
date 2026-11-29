# Architecture rules

- API key archive cleanup stays in the settings component and deletes only revoked rows scoped to the current workspace, preserving existing authorization and active integrations.

- Scheduled cold-lead scans use ordered keyset pagination for candidates and enrolment history, so excluded records cannot hide later eligible leads.
- AI Video Studio normalises uploaded photos in the browser (src/lib/video/prepareVideoImage.ts) to the video model's size/shape limits, and generate-promo-video re-checks dimensions server-side, so undersized images never reach the model.
- AI Video Studio persists job IDs and metadata in workspace-private storage and recovers them on return; only the matching job may release its lock after failure or successful saving, preventing older status requests from unlocking a newer generation.
- Video model calls use the AI Gateway SDK with generated model contracts, keeping credentials server-side and generation requests out of automatic application retries.
