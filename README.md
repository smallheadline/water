# ARWater · Fort Smith, Arkansas

Fort Smith Students for Progress (FSSP) founded ARWater with the Fort Smith Water Access Project. Coverage is limited to Fort Smith, Arkansas. The map and list are free to use without an account. Never seed this directory with examples.

See the [Phase 7B distribution guide](DISTRIBUTION.md) for canonical URL setup, DNS, HTTPS, printed QR codes, the bilingual low-data directory, device tests and the Capacitor assessment.

## Phase 9 · Volunteer access and moderation

Follow the [Phase 9 staging, production and rollback guide](PHASE9.md) after 00900. It supersedes earlier invitation-only setup instructions. Registration starts at `/login/register`. The administrator workspace is `/admin/manage`. New profiles are private by default. Keep hosted public signup disabled until the registration hook is tested and rollout is approved.

## Phase 8B.2 · Field inspections and corrections

After 00800, review and run `supabase/migrations/20261230000900_field_review.sql` once as the migration owner after authorization. Coordinate the portal update with the SQL change. Refresh open volunteer and review tabs. Old admin forms cannot provide the new correction or closure evidence fields. No new keys, buckets or services are needed.

- Select source type, take a fresh GPS reading, check the pin and attach evidence from this visit. Reinspections may prefill the site name and address. Verify both before submitting. The in-memory form retains edits on retry, including successfully uploaded photo IDs. Reloading or closing the tab discards the draft.
- No flow from an intact fountain in cold weather can suggest a seasonal closure. Record the evidence. Damage or other credible evidence can establish malfunction in any season. Warm weather alone cannot establish a fault. Record potability separately.
- A reported closure stays amber and unconfirmed unless the administrator records a confirmation source, such as a posted schedule or operator confirmation. A blue snowflake marks a confirmed closure. Neither qualifies for directions or nearest drinking water. The public API and offline directory keep the existing 00800 status fields.
- Reviewers must write rejection reasons and next steps in the volunteer-facing field. Keep internal decisions, names and private evidence out of this field. Older rejections show a fallback without exposing reviewer notes. A correction requires a new on-site visit. Coordinate duplicates with an administrator.
- Check the review preview, seasonal evidence, rejection feedback, suspended-site workflow, GPS accuracy and photo retry on a physical phone over HTTPS. Use authorized real visits only. Local test commands are `npm test`, `npm run build` and `npm run test:isolated`.

## Phase 8B.1 · Water infrastructure

Apply `supabase/migrations/20261230000800_infrastructure_classification.sql` only after migrations 00100–00700. Review the transaction and test in isolation first. After authorization, run the whole file once in SQL Editor as the migration owner. Apply SQL first. The new application requires the v2 RPC and fails closed if it is missing. No data imports, new keys or storage changes are needed.

During rollout, Phase 8B's anonymous table query and the unversioned `/api/locations` return only current, working, potable and free locations. A legacy shared link to any other location may temporarily show “Listing unavailable”. Use the updated admin portal for reviews. The new public map requests `/api/v2/locations`. The directory, shared pages and map use the anonymous `water_infrastructure_v2()` projection. A classification of `available` expires at `dueAt` or sooner if superseded by a new inspection. The separate v2 offline snapshot is historical only. Worker activation removes v1 data, and the new shell ignores v1 writes by open old tabs. Previously downloaded copies cannot be recalled while disconnected.

Before approving new infrastructure, refresh open tabs and installed apps online and verify a successful new offline sync. Check both API paths, a legacy table read and the saved directory in isolation. Only the new interface should list unconfirmed, nonpotable and overdue records. Check a suspended record disappears from both paths.

Record free access separately from water quality and flow. If a pending fountain's free-water box was unchecked, independently verify that anyone can reach it without payment and document the evidence in the private review. Preserve the original response. If free public access cannot be established, leave it pending or reject it. Never use this procedure for a business. A verified public fountain needs the same documented location review, measurement, precise position and sealed photographs as before. Review pending visits in place. For a previously unchecked potable box, record unknown unless the evidence documents nonpotable water. An edit or inconclusive reinspection cannot clear a nonpotable warning. A fresh inspection is needed to restore a drinking recommendation. Businesses still require free potable water and confirmed participation.

- Green ✓ means confirmed working, potable and free at the latest current inspection.
- A blue snowflake means a confirmed seasonal closure. Review existing seasonal listings against the evidence and confirm in the location editor. Until confirmed, they appear as unconfirmed.
- Red × means confirmed out of service.
- Amber ? means unconfirmed, including overdue records. A confirmed closure or failure takes precedence over unknown potability until the deadline. Explicit nonpotable warnings stay visible regardless of classification.

Check the map, low-data list, shared link, Spanish labels and saved directory. Near me, distance searches and walking directions require availability. A new visit is needed to mark any nonworking or unknown source working or extend an expired deadline. In isolation run `node --test tests/infrastructure.test.mjs` for the upgrade, public permissions, classifications, counts and credit checks. Use only genuine reviewed evidence in production.

## Phase 8B · Volunteer program

Read [the migration, invitation and service-hour guide](VOLUNTEERS.md) before enabling applications. New applicants use `/volunteer/apply`. Administrators review them under `/admin/applications`. The service-hour ledger and monthly competitions are separate. Email delivery still needs hosted verification.

## Phase 7 · Installation and offline access

Use a production build to exercise the service worker. Development mode intentionally leaves registration and directory persistence off. Use a different port from your development server so an existing worker cannot control it.

```sh
npm run build
npm run start -- --hostname 127.0.0.1 --port 3100
```

Visit http://localhost:3100/ in a regular browser profile. For local tests without a hosted database, run `npm run test:isolated` after the build instead. It uses local fixtures, a disposable Chrome profile and simulated disconnection.

### Mobile acceptance checks

1. Use a trusted HTTPS origin for a phone. For a private device test, use an HTTPS reverse proxy in front of the production server on a trusted LAN. Preserve the original Host and HTTPS scheme. The development HTTPS instructions below are for field testing without service worker registration.
2. Open the public map. Expand **Install ARWater** below the listings. On [Android Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en), choose More → Add to Home screen → Install when offered. In [iPhone Safari](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios), use Share → Add to Home Screen, enable Open as Web App if shown, then Add. The site does not request installation or GPS on startup.
3. Launch **ARWater** from its icon while connected. Check the icon, system launch screen where supported, standalone navigation, large text, portrait and landscape safe areas, and VoiceOver or TalkBack. Open **Offline access** and wait for confirmation that the public directory was saved. Installed and browser sessions can have separate storage.
4. Turn on airplane mode, close the app and relaunch. Check the sync time, outdated information warning, text search and verification dates. An empty published directory and a missing snapshot have separate messages. Reconnect and choose **Retry live directory**. Confirm removed listings disappear after a successful sync.

### Cache and privacy boundaries

The service worker handles `/` and `/directory` network-first and uses a separate static text directory if navigation fails. It precaches only the explicit public files in `public/sw.js`. The prebuild step fingerprints the shell automatically. Recreate PNGs with `node scripts/app-icons.mjs`. No map tile downloads for offline use.

The public Finder requests the directory without credentials. The text directory uses the same sessionless query on the server. Only an explicitly selected set of display fields and the server sync time are written to a new local snapshot. No location coordinates, search terms, private photographs, identity, auth headers or session data are included. Never cache Next.js navigation responses, private routes, API responses, or reports. There is no offline submission queue. A failed sync keeps the last successful copy. A successful empty sync clears old listings. Browser storage can be cleared or evicted, and a disconnected device cannot learn about removals. The text directory labels status as historical and checks reinspection deadlines using device time.

### Custom domain and future distribution

Choose a stable FSSP-controlled HTTPS origin before inviting installations. Use the hosting provider's DNS records for that hostname, provision TLS and redirect alternate hostnames to the canonical origin. Serve the Next.js application at the origin root with its server runtime. Preserve Host, Origin, cookies, service worker headers and the public directory sync header. Bypass shared caching for APIs, authentication, portal routes and server actions. Keep the service worker at `/sw.js` with scope `/` and the manifest at `/manifest.webmanifest`. Verify both return their actual files without authentication or rewrites. Review the Supabase site URL and invitation redirect allowlist for the selected HTTPS origin. Keep registration disabled. Retest login, revocation, sign-out, mobile camera and GPS there. Changing origins requires a new local sync and may require reinstallation.

For future store releases, reserve FSSP-owned application identifiers and signing accounts separately. Reuse the vector mark in the icon generator, the canonical HTTPS URLs and the privacy boundaries above. Plan device-specific permission descriptions, navigation, offline behavior, account/session isolation, accessibility checks and store review before shipping a native package. This repository contains the PWA only. No domain, credentials, signing keys, associated-domain files or store registrations are provisioned here.

## Phase 6 rollout

1. Verify that the five migrations ending in `00500_evidence_budget_fix.sql` are already applied in order. Do not rerun them. Review `supabase/migrations/20261228000600_engagement.sql` in an isolated project first. It moves the old review function into the private schema, wraps it in an atomic award transaction, creates profiles, a private ledger and moderation records, and adds narrow RPC grants. Keep `water_admin` outside the exposed schemas.
2. After review and authorization, run only that new file as one transaction in Supabase SQL Editor. No new credentials, storage configuration or signup changes are needed. Never test with fabricated live locations. Follow the operator procedure below for confirmed development accounts. Test authors cannot publish through the review RPC. Reject any test or duplicate inspection, including those from ordinary accounts.
3. Start locally with `npm run dev`. Existing invited accounts receive a unique private alias. After email login open `/volunteer/profile` to choose a pseudonym, avatar and optional ranking visibility. Administrators also have a Profile link. Membership starts on the role grant date. Never use real names. Moderators can block inappropriate handles and reset visibility in `/admin/engagement`.
4. Check public search, impact and the directory signed out. Check the volunteer dashboard, leaderboard and fieldwork map on a phone over HTTPS. Check the administrator reports queue, CSV and schedule. To change a deadline, open its location, edit the interval and record a reason. This preserves the field measurement date. Verify that revoking a role denies access with the same session.

### Confirm an existing test account

After Phase 6 is applied, use the trusted project SQL Editor as the migration owner. No account is classified automatically. Portal administrators and API clients cannot run this procedure. Do not infer intent from usernames or email patterns. Obtain explicit confirmation from the account owner or project lead, match the exact UUID in Supabase Authentication, and privately review the current handle and affected sites. Never share these results publicly.

```sql
select r.user_id,p.handle,r.role,r.is_test,r.revoked_at,
  (select count(*) from public.water_locations w
    join public.submissions s on s.id in (w.source_inspection,w.latest_inspection)
    where s.submitted_by=r.user_id and w.is_public) as affected_public_sites
from public.portal_roles r join water_admin.profiles p on p.member=r.user_id
where r.user_id='<confirmed UUID>'::uuid;
```

Stop if the account is mixed-use, unconfirmed or has legitimate work that would be hidden. Test status excludes the account from rankings and credit calculations, blocks new publication of its submissions, and hides sites whose original or latest inspection came from that account. It does not revoke sign-in, remove admin permissions or delete private evidence. Revoke unused roles separately. For each confirmed account, substitute its exact UUID, case-sensitive handle and documented reason including operator and approval reference. Run the entire block together.

```sql
begin;
select water_admin.designate_test_account(
  '<confirmed UUID>'::uuid, '<current handle>', true, '<operator and approval reference>'
);
select member,is_test,operator_name,recorded,reason
from water_admin.test_designations where member='<confirmed UUID>'::uuid
order by id desc limit 1;
commit;
```

Verify rankings, directory and impact totals after the change. To correct a mistake, first review the sites and awards that would reappear. Repeat the same procedure with the current handle, `false` and a new reason. Never edit the audit rows or change the flag directly.

### Search and privacy

Typing filters verified records locally by name, street, address and access instructions. **Search** manually submits typed text through a server proxy to the [Photon demo](https://github.com/komoot/photon#demo-server). Its operator allows very occasional searches only, with no guaranteed availability. The single-process proxy caches normalized text and results in memory for up to 24 hours and allows ten uncached requests per rolling hour, at least five seconds apart. Restarts clear that state. Before running multiple instances or exceeding occasional use, set server-only `PHOTON_URL` to your own HTTPS Photon API endpoint and restart. The search rectangle is a vicinity filter, not an official city boundary. Public places only. Results use [OpenStreetMap data](https://www.openstreetmap.org/copyright) and never create verified sources.

**Near me** uses browser permission and sorts locally by straight-line miles, including availability warnings. My location also requests map tiles covering the selected area. Walking links send only the published destination to Google Maps when opened. Do not log query bodies, send GPS samples to geocoding, or add analytics. Reports contain a public site ID and category only. The database accepts at most one report per site per minute, eight per site per rolling day and thirty project-wide per ten minutes. The same category at the same site remains blocked while open and for at least one hour from submission. A single attacker can exhaust shared limits or delay a genuine update. Moderators should clear investigated reports promptly. No visitor identifier, IP, fingerprint, GPS data or cookie is stored for throttling. Infrastructure access logs are outside these controls. Reports require human review and cannot change publication.

### Points and impact

Awards start at migration time. There is no automatic historical credit because past test and duplicate records cannot be safely classified. One new source earns two integer units. A due visit or documented material change earns one unit. Two units equal one point. Separate reviewers must confirm genuine work. Self-review earns nothing. Phase 6 used a 30-day cooldown. After Phase 8B, repeat credits require 21 days between visits and 21 days between repeat awards per site. The global routine target defaults to 21 days. A qualifying change before the target requires the material-change checkbox and a changed field, position or suspended site. The minimum still applies. The database screens same-kind duplicate names with matching addresses and nearly coincident points. Reviewers must still verify real-world identity and necessity. A flagged registration rolls back by default. Compare the actual sources and evidence in the admin dashboard. For separate physical fixtures only, expand **Override a suspected duplicate**, attest to distinctness and enter a separate justification describing the difference. All existing verification and evidence gates still run. A successful override records the inspection, new site, matching site IDs, reviewer, justification and timestamp together in `water_admin.duplicate_overrides`. SQL operators can inspect this private table by inspection UUID. A valid registration still earns normal credit. Reject real duplicates.

The ledger records awards and separate permanent reversals. Reversing an award recalculates scores and achievements and leaves site management separate. Review and suspend inaccurate publications independently. Leaderboard periods use Central time, weeks start Monday, and equal scores sort by case-insensitive username. Only active, opted-in, non-test members appear. A member's accepted inspection counts describe review outcomes independently of credit. Public infrastructure totals include every eligible listing. Available, out of service, seasonally unavailable and unconfirmed partition that total. Overdue is a subset of unconfirmed. Availability may change after inspection. Completed visits count accepted non-test reinspections excluding reversed credits. Active contributors are non-revoked members with valid credits. CSV contains aggregate counts only.

Run `npm test`, `npm run build`, and `npm run test:isolated`. Install the optional race harness below **after** the build, which clears its directory, then run `node tests/parallel.mjs`. Browser tests mock remote services. No hosted data is required.

## Local development

Use Node.js 24 LTS or newer and npm. Run `npm ci` on a fresh checkout. If .env.local does not already exist, copy .env.example to .env.local and fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the project's Connect dialog. The public directory and portal authentication need only the publishable key. Never commit credentials.

Run `npm run dev` and open http://localhost:3000. Restart after environment changes. The map remains usable if the directory is unavailable. A successful empty response displays “No verified locations yet”.

## Phase 4 — review and publication

Phases 2, 3A and 3B have already been applied to the FSSP project. Do not rerun them. Live submission, Storage, volunteer permission and phone tests are still pending.

### Migration review

1. Confirm the project. Review [20261228000400_admin_review.sql](supabase/migrations/20261228000400_admin_review.sql). It requires the existing Auth session helper, portal roles, inspection columns, private evidence ledger, Storage metadata and Phase 2 verification triggers. No new keys or buckets are needed. Confirm the existing server-only evidence key is configured for photo display.
2. Inspect the five admin functions at the end of the migration. Only authenticated callers get execution rights, and each function checks the active admin role and current confirmed session internally. No direct table grants or Storage policy changes are made. Keep water_admin out of exposed schemas. The functions run with their owner's privileges, so use the trusted SQL Editor owner, keep the fixed search paths and do not grant additional execution rights.
3. When authorized, open Supabase SQL Editor → New query. Copy only the complete Phase 4 transaction from BEGIN through COMMIT. Run once. Stop on any error and inspect the transaction before retrying. Existing approved public rows are preserved. The geographic constraint applies on new writes. For pre-existing public records without documentation, perform an actual reinspection with geographic notes before ordinary edits or suspend them pending review.
4. Restart the application and open /admin with a confirmed administrator account. Confirm that signed-out visitors go to login and volunteers go to their own portal. Do not create example locations on the hosted project. Use an isolated environment for destructive tests. Complete the real volunteer acceptance checks below before publishing any genuine inspection.

### Review workflow

Select a count to filter the paginated list. Condition and reinspection counts include suspended locations. The Published count only includes public approved rows. Open a pending inspection and review all public-facing text for privacy, the evidence, the original reading, the volunteer pin, and the proposed position. Check existing locations for the same source before approving. Each submission can be published once. Separate reports of the same physical source require manual comparison.

The screen indicator describes the submitted or stored position before edits. Document the final pin's eligibility using reliable geographic evidence. A configured rectangle is only a screening tool. Reviewers must establish actual eligibility, free access and precise placement, review potability findings and verify applicable business consent. Moving a fountain pin away from measured GPS or exceeding 5 m accuracy requires a written position verification method. The map does not prove these facts. Reject incomplete submissions with an explanation and request another field visit if appropriate. Reviewer IDs, dates, notes, geography and photographic evidence stay private.

**Approve and publish** creates one location and accepts the original inspection atomically. A fresh map load reads the change. Rejection creates no location. Changing operating condition does not suspend publication. Use suspension to remove a location immediately.

### Reinspection integrity

- PostgreSQL enforces **1–90 days**. Before applying Phase 4, check for existing intervals above 90 and resolve them with the project operator. The migration will fail if any remain. Existing suspended rows receive a suspension timestamp at migration so only subsequent visits can restore them.
- Use **Start a new field reinspection** on a location. The link binds the private field form to that location. An active volunteer or administrator can complete it. Take a new GPS reading and new photographs on site. Keep the source type unchanged. Only capitalization and equivalent whitespace in names and addresses can be corrected as ordinary edits. Submit any other identity or address change through reinspection and confirm that it is still the same source.
- The new submission stays pending. Compare the existing and proposed identity, position and public details. Select the observed operating status and independently review current potability findings and reconfirm free access, applicable business participation or fresh fountain evidence, geographic eligibility and precise placement. An unknown condition can renew a fountain infrastructure record only. Business reinspections require a known operating condition. Acceptance updates the existing site and preserves its original GPS accuracy. Each visit retains its own measurement and photographs in the history.
- The new server upload handler fingerprints normalized JPEG bytes during sealing. Apply the migration and update the application together before collecting photos. Fountain photos without a fingerprint (including legacy uploads) require a fresh visit. Photos must be uploaded within 24 hours of GPS capture, after the last verification and any suspension for a reinspection. An identical accepted fountain image cannot qualify under another filename. A fingerprint cannot establish the actual capture date or detect all altered copies. Reviewers must check freshness independently.
- A suspended location stays private after successful reinspection. **Restore publication** requires a current, accepted visit after suspension, matching identity, condition and linked evidence, plus fresh geographic notes. Restoration and ordinary edits do not reset the verification clock.

Private images use the authenticated same-origin evidence route. It resolves a submission and photo slot through the admin-only RPC and returns uncached JPEG bytes. No Storage URL or credential is supplied to the browser. Admins can still see and copy evidence they are authorized to view. Revoking a role blocks future requests, not previously delivered data.

### Isolated tests

Run `npm test`, `npm run build`, then `npm run test:isolated`. The last command runs the portal, map and read-access checks using local fixtures, including mocked map tiles and Supabase services. It does not run against the hosted project. The PostgreSQL 17 concurrency test below additionally exercises twelve simultaneous approval requests. Only run `npm run test:live` separately when a hosted anonymous read check is authorized.

## Phase 3B — private field inspections (already applied)

The following database setup instructions apply to fresh environments after Phase 2 and Phase 3A.

1. Confirm the intended Supabase project and check that the bucket ID `field-evidence` is unused. Do not create it manually. Review [the new migration](supabase/migrations/20261228000300_field_collection.sql) and run the entire transaction once in SQL Editor when authorized. Leave automatic API grants disabled. The migration uses the existing private water_admin schema and active session policy.
2. In Storage, verify the bucket is **private**, JPEG only, 5 MiB maximum per stored image. Check that the project's global file size setting permits this. Do not create public links or add broader policies. In Table Editor verify RLS is enabled on submissions. Only the original submitter can read their own inspection fields directly. Phase 4 adds gated admin review functions without broadening direct access.
3. For actual photo uploads and cleanup, create a dedicated [Supabase secret API key](https://supabase.com/docs/guides/getting-started/api-keys) under Project Settings → API Keys. Store it as `SUPABASE_EVIDENCE_SECRET_KEY` in ignored .env.local on a trusted server. Use a modern sb_secret_ key and the standard https://PROJECT.supabase.co URL. This key has **project-wide service_role privileges and bypasses RLS**. A dedicated name permits rotation but does not narrow its authority. Never use a NEXT_PUBLIC_ prefix, paste it into SQL, distribute it to volunteers or log it. Rotate immediately on suspected exposure. The Next.js server-only adapter and operator CLI are the only consumers. Uploads fail closed if the key is missing. Never attach user cookies or JWTs to this client.
4. Restart `npm run dev`. Run `npm run test:live` for anonymous read-only checks. It does not exercise authenticated writes or upload data. Tests use simulated privileged access locally. No other hosted service is needed.

### Real volunteer acceptance check

- Use a confirmed volunteer with a role assigned by a trusted operator as described below. Test while signed out first. Both `/volunteer/collect` and `/volunteer/submissions` must redirect to login.
- Sign in at `/login`. Choose **New field inspection**. Use an actual field visit with permission. If there is no real inspection, stop before submitting. Capture GPS, measure again, drag the blue pin and reset it. Confirm the measured position and accuracy remain unchanged by pin moves. The most recent successful GPS sample replaces earlier samples. The saved reading includes the device time and original accuracy. The adjusted pin is stored separately.
- Confirm business participation explicitly for businesses. Mark potability and free access only when verified. Unknown or negative observations can be reported without approving the source. Use the notes to explain. At least one photo is required for a fountain. Avoid people and identifying information. Choose up to three JPEG, PNG or WebP images, each at most 12 MiB and 52 megapixels. For HEIC-only devices use JPEG capture or export to JPEG first. The app rotates, resizes to at most 2400 pixels per side, strips metadata and stores a new JPEG under a random name. Preview is local. Original files reach the Next.js server over HTTPS for processing. Do not log request bodies.
- Press **Submit for review**. Confirm **My submissions** shows your report as pending. In SQL Editor check the matching submitted_by, original measured fields, final pin, status and private photo references. Use the trusted Storage dashboard to check the JPEG and absence of GPS tags. The public directory should be unchanged. No water_locations record is created.
- Sign in as a different active account. Confirm the first account's inspection is absent from **My submissions**, including for an administrator. Phase 4 admins review across accounts only through the protected dashboard. Revoke the dedicated test volunteer using the SQL below. Without signing out, refresh history and check protected routes redirect to login. Revocation blocks subsequent operations. It does not erase information already rendered. Sign out on shared devices. The portal session lasts at most one hour and unsent drafts exist only in the open tab.

### Mobile HTTPS

Use a trusted private Wi-Fi network, a development computer and a phone you control. Avoid public tunnels and exposing the dev server to the internet. Install [mkcert](https://github.com/FiloSottile/mkcert#mobile-devices) on the computer. Stop the existing development server first. In PowerShell, set the actual LAN IPv4 address of the computer and run:

```powershell
$env:FIELD_HTTPS_HOST = Read-Host "Development computer LAN IPv4 address"
New-Item -ItemType Directory -Force certificates
mkcert -install
mkcert -cert-file certificates/site.pem -key-file certificates/site-key.pem $env:FIELD_HTTPS_HOST localhost 127.0.0.1
mkcert -CAROOT
npm.cmd run dev -- --hostname $env:FIELD_HTTPS_HOST --experimental-https --experimental-https-cert certificates/site.pem --experimental-https-key certificates/site-key.pem
```

Transfer only the public rootCA.pem from the reported CA folder to the phone over a trusted channel. Verify its fingerprint, install it as a trusted CA for the test and enable full trust on iOS. Never transfer rootCA-key.pem or site-key.pem. Limit firewall access to the phone. Open `https://COMPUTER-IP:3000/login` with the exact IP used above. Do not bypass certificate warnings. This mode sets Secure cookies and permits the configured dev origin. Allow precise location and camera access when prompted. **Take a photo** requests the rear camera when supported. The device file picker is also available. After testing sign out, stop the server, remove the phone's test CA and any temporary firewall rule, and run `Remove-Item Env:FIELD_HTTPS_HOST`. Keep private keys out of Git.

### Evidence handling and tests

The bucket denies direct client uploads, downloads, listings, changes and deletions, including for portal administrators. The authenticated session opens an attempt. Next.js checks signatures, decodes raster bytes, rotates and re-encodes to JPEG without embedded metadata. Only the server can reserve the actual output size and write the generated path. Only a successful write and server seal can make a photo attachable. The database rechecks the original session, role, object existence and size. It tracks the volunteer in water_admin.evidence.actor because the object is written with a server key. A declared content type, filename or manually uploaded object never qualifies as evidence. Image processing cannot remove identifying details visible in the picture.

The single private water_admin.evidence_budget row holds the following adjustable project defaults. A database write lock serializes concurrent checks across app instances. Rolling windows include failed attempts or reserved uploads. Cleanup does not reset daily limits.

| Scope | Limit |
| --- | --- |
| Per account, including admins | 6 attempts per 60 seconds and 40 per 24 hours |
| Per account per 24 hours | 15 reservations and 20 MiB of encoded bytes |
| Per account retained | 80 MiB |
| Entire field-evidence ledger | 700 MiB |

These caps count reservations, pending, attached and deleting photos. They do not measure other buckets, out-of-band privileged writes, bandwidth or plan changes. Monitor actual project usage and lower caps if needed. A failed upload conservatively holds reserved capacity until cleanup. A 429 response means wait for the rolling window or ask an operator to check retained usage. Submit only once and retry from the same tab.

### Operator cleanup

Run from the trusted project checkout. Verify the project URL first. The default previews at most 50 candidates without changing anything. Review the IDs and reserved byte counts. Only run the second command after authorizing deletion of currently eligible records.

```powershell
npm.cmd run evidence:cleanup
npm.cmd run evidence:cleanup -- --apply
```

Run manually each week or as needed. Apply mode re-evaluates the current batch, which may differ from the preview. Only managed reservations older than 48 hours without references in submissions, water locations, reports or verification snapshots are eligible. Linked evidence stays protected even if a submission is rejected. Claim and attachment take the same row lock. Claims block subsequent attachments before [Storage API removal](https://supabase.com/docs/guides/storage/management/delete-objects). Space is released only after object absence is confirmed. Failed operations remain retryable. Apply also prunes expired attempts with no reservation. Repeat preview and apply until clear. Unknown objects are excluded for operator investigation. Never delete storage.objects rows using SQL. The cleanup command is not exposed as a web route.

Local verification uses `npm test` with a disposable database and simulated Supabase schemas, `npm run build`, `npm run test:portal` with a local HTTP stand-in for Auth, REST and Storage, and `npm run test:browser` against the running local app. The browser tests use simulated GPS and no persistent inspection data.

For the additional 12-connection PostgreSQL 17 race test on Windows, run the following in an idle checkout with loopback port 39431 free. This installs only into ignored build output. Each run initializes an isolated cluster under .next/pg-test with a random password and stops it afterward. Do not run a build concurrently.

```powershell
npm.cmd install --ignore-scripts --no-fund --prefix .next/pg-test embedded-postgres@17.12.0-beta.19 pg
node tests/parallel.mjs
```

## Phase 3A — first administrator

Phase 2 is already installed on the FSSP project. Skip the fresh database section below.

1. Select the intended project in Supabase. Open SQL Editor, create a new query and run the complete [Phase 3A migration](supabase/migrations/20261228000200_portal_access.sql) once. It depends on Phase 2 and creates no users or role assignments. Keep public signup, anonymous sign-ins and manual linking disabled. Keep email authentication and confirmation enabled.
2. Open Authentication → Users → Add user → Create new user. Enter your own email and a unique password in the dashboard only. Confirm ownership of the mailbox. If using the dashboard's auto-confirm option, use it only for your own verified address. Check that the user is confirmed and copy their user UUID.
3. In SQL Editor, replace the placeholder below with that exact UUID. Check the email and ID in Authentication first. Run this once as a trusted project operator.

```sql
insert into public.portal_roles (user_id, role)
values ('YOUR_CONFIRMED_USER_UUID'::uuid, 'admin')
returning user_id, role;
```

4. Open http://localhost:3000/login and sign in. Confirm that /admin and /volunteer open, the public map is available, and signing out returns you to login. Reopen both protected URLs after logout. Both should redirect to /login.
5. With Phase 8B, use the application, invitation and orientation workflow for volunteers. Never insert a volunteer role manually. Verify /admin redirects to /volunteer. Creating an Auth account alone grants no portal access.

Only trusted database operators grant administrator roles. With Phase 8B, use Applications for audited volunteer suspension or revocation. For emergency operator revocation, check the exact UUID and document the action.

```sql
update public.portal_roles set revoked_at = now()
where user_id = 'USER_UUID_TO_REVOKE'::uuid
returning user_id, role, revoked_at;
```

Revocation takes effect on the next protected request. Sign out old sessions in Supabase before reinstating a user. An administrator can use both portals. Publication requires the Phase 4 admin review workflow. The public map always uses a separate anonymous client. Each protected page verifies the user and reads the current role through RLS, which also checks the Auth session. See [Supabase sessions](https://supabase.com/docs/guides/auth/sessions).

The server stores only the access token in a host-only HTTP-only SameSite=Lax cookie, Secure in production. Use HTTPS in production. Sign in again after token expiry or one hour, whichever comes first. There is no persistent refresh token. Sign out ends the current session and clears the cookie. A warning indicates when remote logout could not be confirmed.

Run `npm test` for isolated PostgreSQL policy tests. Run `npm run build` then `npm run test:portal` for the local Chrome suite with a simulated Auth and REST service and production server on port 32781. No real passwords are needed. The hosted account checks above remain manual.

## Phase 2 — fresh databases only

1. Confirm the intended project in the Supabase dashboard. Check that the four table names below are unused. This initial migration is designed for a fresh schema.
2. Open SQL Editor and choose New query. Copy the complete contents of [the migration](supabase/migrations/20261228000100_water_access.sql), including BEGIN and COMMIT. No environment values belong in SQL.
3. Review the grants and publication policy. When authorized, run the entire query once. If it fails, stop and inspect the error before retrying. Do not drop existing tables or enable automatic API grants.
4. In Table Editor confirm water_locations, submissions, verification_logs and status_reports exist, are empty and have RLS enabled. Leave automatic RLS enabled. The Data API must expose the public schema. Only water_locations has a client read policy.
5. Run `npm run test:live` locally. Refresh the app or choose Try again. Verify that /api/locations returns an empty JSON array before any approvals. The SQL Editor runs with broader privileges than the website, so an Editor query alone cannot verify anonymous access.

## Data and privacy

Phase 8B.1 uses GET /api/v2/locations for the full map. The list reads the same projection on the server. The server uses a sessionless Supabase client and a fixed column list. It sends no visitor coordinates. My location is optional and transient. OpenStreetMap receives the browser IP and requests for the visible tiles. Keep attribution visible and follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/).

Only trusted database operators manage publication. Anonymous clients can select the granted fields on approved, public, verified locations. Phase 3B allows active portal users to create private pending inspections and read their own details. Every location insert or update records a private snapshot in verification_logs. Evidence photo_paths hold private object references only.

## Verification and administrative review

Record actual site coordinates, measured accuracy in meters, address, access instructions, hours and accessibility. Never record visitor positions. Both categories require a reviewer, verification time and free access without purchase. Phase 8B.1 allows unconfirmed fountains to be listed as infrastructure only. Approve and make public only after review.

Fountains require field verification and a nonblank private photo path. Reviewers must verify the actual photograph and water evidence. SQL checks references and confirmations only. Above 5 m measured uncertainty, confirm the precise position separately and record position_confirmed_by, position_confirmed_at and position_confirmation_method before final verification. Preserve the original gps_accuracy_m. To move a fountain, return it to pending, clear field verification and all three manual fields, correct the coordinates, then reverify.

Use the SQL Editor as an administrator to check the private review queue.

```sql
select * from water_admin.location_review
where needs_geographic_review or needs_reinspection;
```

Leave water_admin outside exposed API schemas. Its optional fort_smith_screen table takes one row with south, north, west, east decimal degrees and a documented source. No limits are supplied. Until configured, all sites require geographic review. The view recalculates when bounds or coordinates change. This envelope flags exceptions for human review without enforcing a city boundary or blocking publication.

Operational status defaults to unknown. Record working, broken or seasonal_unavailable based on evidence. The reinspection interval defaults to 90 days and can be set per site. Missing verification or reaching the deadline flags a review. A stale record retains its last reported condition and publication status. Suspend or hide records separately when appropriate.

## Verification

- `npm test` runs filter and mocked API tests and applies SQL to disposable local PGlite with simulated roles. It checks RLS, grants, private fields, denied writes and publication logic without inserting sites.
- `npm run test:browser` needs Chrome, the local server and network for map tiles. It intercepts directory requests and simulates location, loading, failure and retry.
- `npm run build` checks TypeScript and the production build.
- `npm run test:live` is opt-in after migration. It uses .env.local to read the public projection and check denied queries with zero requested rows. It never tests writes remotely. Full marker and detail validation requires actual approved records.
