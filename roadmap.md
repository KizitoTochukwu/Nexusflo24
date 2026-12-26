# Roadmap

## AI Video Studio upgrades
- [x] Restore pending generations when returning to the studio and preserve the workspace lock until saving succeeds (recovery regression tests passed; a new paid generation was not run)
- [x] Add saved-video download, confirmed deletion, creation dates and duration (existing MP4 downloaded; deletion confirmation checked without deleting the user's clip)
- [x] Add honest estimated progress and required-field validation
- [x] Test safeguards, deploy the video function and verify the signed-in studio (14 tests passed; desktop/mobile checked; cross-workspace access and unsafe deletion rejected)

## Monitoring repairs
- [x] Replace rejected Paystack key (securely saved; live checkout initialization returned 200 for NGN 25,000; no payment made)
- [x] Verify Academy confirmation fields against live database (finding outdated)
- [x] Fix and test cold-lead scanning beyond the first 500 rows (six tests passed; worker deployed)

- [x] Replace stale automation variable menu with CRM-aware groups
- [x] Wire CRM, opportunity, assigned-user, and secure-link values
- [x] Support exact opportunity links in the CRM
- [x] Add interpolation and regression tests
- [x] Verify runtime functions and app build
- [x] Make form messaging-consent purpose editable with protected compliance wording
- [x] Remove Nexus AI from hosted and embedded forms

## Academy
- [x] Phase 1 honest public page
- [x] Phase 2 in-app Academy with progress + premium lock
- [x] Phase 3 no-code course editor (courses, enrolments, testimonials)
- [x] Enrolment form + Stripe payment + live class date agreed after payment
- [ ] Set Premium course prices in admin (waiting on user)
- [ ] Real lesson video links (waiting on user)
- [x] Real testimonials

## Social & Ads
- [x] Click calendar dates to create posts with the selected date pre-filled (nine tests passed; desktop/mobile checked without saving or publishing)
- [x] Phase 1: rename to Social & Ads, add campaign/metrics/attribution/social post storage, real Social Posts, Paid Campaigns and Lead Attribution screens, safe sample data
- [x] Phase 2: composer (images, per-channel captions, previews), calendar, publish now/schedule/edit/cancel, per-network retry, scheduled publisher for Facebook and Instagram
- [x] LinkedIn Page posting via workspace Page ID/token connection (requires the user's LinkedIn publishing permissions; real connection and publication still pending)
- [ ] Meta posting permissions (pages_manage_posts, instagram_content_publish) need Meta App Review before ordinary subscribers can post
- [x] Phase 3: guided Meta traffic campaign builder with spend review/launch approval, pause/resume/budget changes, 6-hourly live Meta sync, UTM lead attribution and cost per enquiry
- [ ] Live test of launch and sync on a real ad account (waits on reconnecting Meta with ad management permission; Meta App Review for ads_management before ordinary subscribers)
- [ ] LinkedIn paid campaigns (waits on LinkedIn Marketing API approval)

## Professional AI Funnel Generator
- [x] Assemble complete styled pages from validated AI copy, with honest claims and working form anchors
- [x] Improve generation brief and inspect editable draft output
- [x] Test layout, generation, access controls and deploy (live generation 200; unauthenticated 401; 11 tests; desktop/mobile rendered with fixture data, no submissions or funnel saved)

## AI Funnel Preferences
- [x] Add explicit style, content and conversion choices to the generation popup
- [x] Validate and assemble selected preferences server-side
- [x] Test preference rules, deploy and check desktop/mobile generation (25 tests; live generation 200; unauthenticated 401; no funnel saved or published)

## Social scheduling clarity
- [x] Emphasize Schedule and warn before overriding a chosen publish time
- [x] Default calendar to all statuses with readable status labels and retain filters
- [x] Test safeguards and check signed-in desktop/mobile without publishing (16 tests passed; build OK; no post saved or published)

## LinkedIn Page connection
- [x] Add secure workspace Page ID/token connection and permission verification
- [x] Wire text, image and video posting into immediate and scheduled publishing
- [x] Test permissions, publishing and signed-in connection screen; deploy functions (32 tests passed; build OK; desktop/mobile checked; unrelated workspace rejected with 403)
- [ ] Connect the real Page and confirm a real publication (waiting on secure credential entry and user-approved post)

## Voice audit repairs
- [x] Correct the tool argument contract and ensure failed transfers keep the conversation open
- [x] Redirect active calls through Twilio before reporting transfer success
- [x] Replace hard-coded readiness with actual service and telephone status; align auth checks
- [x] Run regression tests, deploy functions and verify Voice screens (20 tests; gateway typecheck; desktop/mobile and connected-state fixture checked; actual service and Twilio both report disconnected)
- [ ] Connect the deployed calling service and confirm a real call (waiting on Cloud Run deployment and working Twilio account)

## Framework upgrade and mobile app
- [x] Upgrade the project to TanStack Start (all 182 pages load, 214 tests pass, live-site screenshots match)

## Phone app (iPhone and Android, in `expo/`)
- [x] App shell: navy/gold brand, icon, launch screen, 3 welcome screens, bottom tabs (Home, CRM, Messages, Social, More)
- [x] Secure read feeds for the phone under `src/routes/api/public/mobile/` (account and plan, overview, contacts, pipeline, inbox, social posts)
- [x] Home, CRM (contacts + deals by stage), Messages inbox, Social posts and More (plan, business switcher, notification permission) screens with loading, empty and error states
- [x] Sign-in with the existing NexusFlo24 account: email and password, Google, sign out (wrong-password message and a signed-in session checked in the phone preview; a real password and Google sign-in were not typed in by the check)
- [x] Every tab checked against the signed-in account's real data (Home, CRM, Messages, Social, More)
- [x] CRM writes: add lead, edit contact, add deal, move deal between stages, each logged to the CRM timeline and audit trail like the website (checked with a temporary contact and deal, then removed)
- [x] Contact detail with call, text and email shortcuts, open tasks, deals and timeline
- [ ] Sign in with Apple (needs the owner's own Apple developer credentials; App Store review expects it beside Google)
- [x] Chat screen: open a conversation from the inbox, reply on WhatsApp, SMS, email, Messenger and Instagram through the website's own sending, WhatsApp approved templates, AI Suggest Reply from Nexus AI (conversations, refusals and the AI draft checked with the real account; no real message was sent to a customer by the check)
- [x] Home quick action: Send message
- [ ] Home quick actions for Create post and Book appointment (wait for those screens)
- [ ] Messenger and Instagram sending on the live backend accepts requests without checking who is asking (owner asked; fix waits on their answer because it updates the live backend)
- [ ] Social: create/schedule post, calendar; Meta campaign steps, campaign list with pause/resume, lead attribution
- [ ] More sections: Bookings, Automations, Voice, Campaigns, AI Client Finder, AI Video Studio, Commerce, Analytics, Academy, Community, Settings, Billing
- [ ] Nexus AI floating assistant
- [ ] Push delivery to phones (needs a new table for device tokens and a sender; permission prompt is ready)
- [ ] Account deletion in the app and a privacy screen (required by the app stores)

## Homepage and sign-in smoothness
- [x] Homepage headline keeps its space while it types, lighter top photo, chat button clear of the cookie bar, tidy badge strip on phones
- [x] Header and homepage buttons are single links; header shows Dashboard when signed in (signed-in header not exercised by a check)
- [x] Sign-in cleans the email, keeps "Signing in…" until the dashboard opens, and falls back to /dashboard if the business lookup fails (successful sign-in not typed through by a check)
- [ ] Currency label in the header flips from USD to the visitor's currency a moment after load
- [ ] Other marketing pages still wrap buttons inside links

## Security hardening follow-ups

- [x] Signed schedules have taken over and the three workers now refuse every unsigned call.
- [ ] Remove the three old unsigned timers (`process-scheduled-jobs`, `automations-recover-every-5min`, `cold-lead-reactivation`): they are refused on every run and do nothing, but the schedule tools would not delete them. Waits on: a way to delete non-managed timers.
- [ ] Guest order emails sent before this change have no private key in their link; those buyers must sign in with the order email to download or manage billing. Waits on: owner deciding whether to re-send links.

## Security follow-ups (26 Dec 2026)
- [ ] Publish so the unsubscribe page passes the new link signature; unsigned links stop being honoured after 31 Mar 2027 (waits on publish).
- [ ] Storefront checkout and buyer billing portal still take their return address from the browser; needs each store's own domains allowed (waits on owner's go-ahead).
- [ ] Outlook mailbox connection accepts any https return address (waits on owner's go-ahead).
- [ ] Admin usage export and the lead-import error report do not yet neutralise spreadsheet formulas (waits on owner's go-ahead).
- [ ] Voice gateway change takes effect when the gateway service is deployed (waits on hosting access).
