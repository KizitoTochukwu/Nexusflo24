# Architecture rules

- Voice transfers redirect the existing provider call server-side using workspace credentials; the gateway yields only after an accepted redirect, so failed tools keep the caller connected. Voice readiness comes from the service health probe and telephone account status, never a frontend constant.

- LinkedIn organic publishing uses a workspace-encrypted Page token in `ad_connections`, verified through a non-public image-upload initialization; both immediate and scheduled publishing share `linkedinPublish.ts`, never the platform personal-profile token.

- Social calendar date shortcuts pass a browser-local date into the composer only for new posts; existing post times take precedence, and creation remains restricted to workspace managers.
- Social calendar defaults to all statuses while preserving explicit filters; a selected composer time emphasizes Schedule and immediate publishing requires confirmation that it overrides that time, avoiding accidental sends.

- AI funnel generation uses a validated copy blueprint and a deterministic renderer-compatible assembler in generate-funnel/landingBlueprint.ts; layouts and form anchors stay reliable independently of model wording, and generation verifies workspace access before inference. Generation preferences are validated in generate-funnel/preferences.ts and enforced by the assembler, not model inference, so colour, section and destination choices remain reliable.

- API key archive cleanup stays in the settings component and deletes only revoked rows scoped to the current workspace, preserving existing authorization and active integrations.

- Scheduled cold-lead scans use ordered keyset pagination for candidates and enrolment history, so excluded records cannot hide later eligible leads.
- AI Video Studio normalises uploaded photos in the browser (src/lib/video/prepareVideoImage.ts) to the video model's size/shape limits, and generate-promo-video re-checks dimensions server-side, so undersized images never reach the model.
- AI Video Studio persists job IDs and metadata in workspace-private storage and recovers them on return; only the matching job may release its lock after failure or successful saving, preventing older status requests from unlocking a newer generation.
- Video model calls use the AI Gateway SDK with generated model contracts, keeping credentials server-side and generation requests out of automatic application retries.
- Social & Ads (`/dashboard/:workspaceId/ads/*`) stores organic posts in `social_posts` with one `social_post_destinations` row per network, so each network's publish status and retry stay independent.
- Social & Ads tables are readable by workspace members and writable only by workspace admins; sample data never creates a connection for a provider that already has a real one, because `ad_connections` is unique per workspace and provider.
- Social publishing claims each `social_post_destinations` row (status-conditional update) before calling a provider and never re-posts a `published` row, so Publish now, Retry and the 5-minute `social-publish-due` cron cannot double-post.
- Social post images live in the private `social-media` bucket under `<workspace_id>/`; the publisher hands providers short-lived signed URLs because public buckets are blocked in this workspace.
- Paid campaigns built in Social & Ads go through the `ads-campaigns` function: drafts never reach Meta; launch needs `confirm_spend`, builds the chain PAUSED, saves each Meta ID as it is created and only then activates, so retries resume instead of duplicating spend.
- Meta video ads reuse AI Video Studio clips (`promo-videos`, workspace folder only, checked by `isWorkspaceVideoPath`) via a short-lived signed URL; Meta's video ID is saved before processing finishes so a relaunch resumes without re-uploading.
- In-builder ad copy goes through Nexus AI's `ad_copy` capability and is parsed by `parseAdCopyVariants`; it only fills the form, never saves or launches.
- Campaign rules (minor-unit budgets, UTM tags, launch validation, cost per enquiry) live once in `supabase/functions/_shared/adCampaignRules.ts`, re-exported by `src/lib/ads/campaignRules.ts`, so browser and server agree.
- Ad lead attribution matches a lead's `utm_campaign` to `ad_campaigns.utm_campaign` (one row per lead); cost per enquiry is shown only for a single currency and the same window, otherwise "Tracking unavailable".
- Social posts accept one image or one MP4/MOV video (≤100 MB) in the private `social-media` bucket; videos publish as Facebook Page videos and Instagram Reels, detected by file extension so stored paths stay the single source of truth.

- The app runs on TanStack Start with file-based routes in `src/routes/`; pages stay in `src/pages/` and route files only wire them up, so page code is shared and routing stays thin.
- Marketing and content routes are server-rendered; sign-in, dashboard, admin, storefront, funnel, form and booking routes set `ssr: false` because they read browser storage and load data client-side.
- Auth and role guards (`WorkspaceGuard`, `AdminGuard`, `PlatformAdminLayout`) are layout routes (`route.tsx`) rendering `<Outlet />`; `RedirectIfAuth` wraps the page inside its route file, so protection always sits on the route tree.
- Navigation imports come from `@/lib/router-compat` (React Router calling conventions over TanStack Router), keeping call sites type-checked without rewriting them.
- Browser-only root widgets (cookie banner, chatbot, cart launcher, inactivity manager, pixel tracker) render inside `<ClientOnly>` in `src/routes/__root.tsx`, since they touch `window`/`localStorage` during render.
- `src/styles.css` keeps colour tokens as HSL triplets wrapped in `@theme inline`, and restores Tailwind v3 behaviour for the container, `shadow-sm`/`blur-sm` sizes, default ring and `space-y-*`, so existing class strings render unchanged.
- Site-wide head tags and analytics snippets (GTM, Google Ads, Meta Pixel with consent, structured data) live in `head()` of `src/routes/__root.tsx`; there is no `index.html`.
- Backend functions remain in `supabase/functions/`; they were intentionally not moved to server functions during the framework migration.

- Backend functions decide who is calling with `supabase/functions/_shared/trusted-caller.ts`: other functions (service key), the scheduler (cron key) and database triggers (`x-internal-secret`, verified by `verify_internal_trigger_key`) are trusted; everyone else must be a signed-in member of the workspace the record belongs to, so a request body can never choose the workspace, recipient or price.
- Database triggers and SQL call backend functions only through `public.invoke_internal_function`, which adds the private key; public request headers such as `x-internal-trigger` are never treated as proof.
- Scheduled workers start through `serveScheduledJob` and are woken by managed schedules that hit `src/routes/api/public/jobs/*`, which verify the scheduler key and forward it; unsigned calls are always refused.
- Email tracking links carry a signature from `_shared/tracking-sig.ts`; unsigned opens and clicks never record activity or start follow-ups.
- Guest access to a shop order is proved by the order's private `access_token` (the `k` link parameter) or a signed-in buyer with a confirmed email, never by an email typed into the request.
- The iPhone/Android app lives in `expo/` and shares the web app's Lovable Cloud backend and accounts; it reads and writes only through zod-declared operations in `src/routes/api/public/mobile/` (generated client `expo/lib/api.gen.ts`), never direct table access, so installed builds survive schema changes and row-level security applies as the caller.
- Phone screens import data operations from `expo/lib/sample-data.ts`, which passes through to the generated client unless a link carries `lovable-sample-data=1`; store screenshots then show made-up records and never a real customer's details.

- Links handed to outside services (payment return pages, sign-in return pages) are built with `appOrigin()` from `supabase/functions/_shared/app-origin.ts`, which only honours the platform's own addresses, so a request header or body can never choose where a customer lands.
- Visitor-supplied text is escaped with `_shared/html-escape.ts` before entering an HTML email, rich text is cleaned with `src/lib/safeHtml.ts` before `dangerouslySetInnerHTML`, and CSV cells go through `csvEscape` in `src/lib/crm/csv.ts`, keeping injection defences in one place each.
- Backend functions identify the caller before looking up a record by a request-supplied ID and answer "not found" to non-members, so IDs cannot be probed; logs never contain emails or phone numbers.
- Unsubscribe links carry a `tracking-sig` signature (purpose `unsubscribe`); unsigned links are honoured only during the dated grace period in `unsubscribe/index.ts`.
