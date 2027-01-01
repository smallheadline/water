# Fort Smith Water Access Project

Fort Smith Students for Progress (FSSP) operates this free public service for Fort Smith, Arkansas residents, especially unhoused neighbors.

- Keep water discovery free and accessible without an account. Maintain mobile-first, accessible blue and white design and visible FSSP attribution.
- Never invent or seed locations. Keep the initial directory empty. Publish fountains only with precise field-verified GPS coordinates. Confirm businesses offer free drinking water without any purchase. Never treat basemap features as verified records.
- Use location only on explicit request, locally and transiently for map display. Never collect, log, persist, include in URLs, or transmit visitor GPS coordinates. No tracking. Disclose third-party map tile requests.
- Maintain Next.js, TypeScript, Tailwind CSS and MapLibre GL JS with a free OpenStreetMap-compatible provider. Preserve attribution and follow provider usage rules. No paid APIs or services.
- Use the publishable key and verified user sessions for ordinary operations. Only the isolated evidence server adapter and operator cleanup CLI may use SUPABASE_EVIDENCE_SECRET_KEY. It bypasses RLS. Never share or log it. Deny all client Storage access to field-evidence. Enforce atomic database quotas and server-only sealing after image sanitization. Preview cleanup before authorizing removal. Never delete storage.objects metadata directly. Keep explicit column grants, RLS, approval checks and verification history in SQL. Never expose reviewer identities, evidence paths, submissions, verification logs or status reports to the public. No anonymous direct table writes. Only narrow validated application, registration and issue-report RPCs accept anonymous input.
- Review migrations locally with PGlite. Never apply remote changes without explicit approval. Keep live tests opt-in and read-only. Never put visitor GPS data in any table. Photograph paths refer to private, reviewed site evidence only.
- Require free access without purchase for every approval and confirmed potability for businesses. A physically verified fountain may be listed as infrastructure with unknown flow or potability. Recommend only current, confirmed working, potable, free sources. Warn explicitly about nonpotable water. Never infer seasonal closure. Fountains also require field verification, photographic evidence and documented manual position confirmation when accuracy is insufficient. Preserve measured accuracy. Keep operational status separate from reinspection deadlines. Never treat geographic screening as official city limits.
- Never commit secrets or API keys. Keep credentials out of client code. Do not deploy or push without explicit authorization.
- Run npm test and npm run build before handing off changes.
- Phases 2, 3A and 3B are applied. Never edit applied migrations. Keep portal sessions server-side with HTTP-only cookies and the publishable key. Check the verified Auth user and active database role on every protected request and action. Never trust metadata or client roles. Only trusted SQL operators grant administrator roles. After Phase 9, new volunteer roles require confirmed email, a server-authorized registration or approved time-limited invitation, and v1 training. Keep the first-observation limit, promotion and revocation checks in SQL. Admins may suspend or revoke volunteers via the audited RPC. Keep SUPABASE_INVITATION_SECRET_KEY exclusively in the server invitation adapter, separate from evidence and ordinary sessions. Never cache applications, service records, passwords, codes or profile pictures. Only the isolated community service adapter may construct a client with SUPABASE_COMMUNITY_SECRET_KEY. Keep profile-images separate from evidence and forbid direct Storage access. Keep service hours independent of points and the 21-day routine target separate from the 90-day verification cap. Keep public directory queries independent of portal sessions.
- Field submissions start private and pending. Save only explicitly submitted on-site measurements and keep the adjusted pin separate. Strip image metadata before private storage. Never enable hosted registration without authorization and the tested Before User Created hook. Do not enable automatic publication.
- Phase 4 requires live admin authorization both on the server and inside database operations. Keep volunteers restricted to their own submissions. Stream only ledger-linked evidence through an authenticated no-store endpoint, never issue public or signed photo URLs. Use one transaction for explicit approval, publication and audit. Preserve original inspections. Require documented geography and precise field verification. Never renew a verification date on ordinary edits.
- Cap verification intervals at 90 days. Require a new site-linked field inspection for material identity or address changes and after suspension before restoration. Require explicit renewed observations, applicable confirmations and fresh, privately sealed fountain photos. Never reuse earlier evidence as proof of a new visit.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
