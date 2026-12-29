# ARWater volunteer operations · Phase 8B

Local implementation only. Invitation delivery and recovery require an isolated hosted test before release. Keep applications closed on the production host until the database, mail configuration and administrator staffing are ready.

## Hosted rollout after approval

1. Back up the intended project and check that migrations 00100 through 00600 are present in order. First repeat the steps on a disposable Supabase project with a controlled mailbox. Never point the local fixture scripts at a hosted database. Review existing portal roles, revocations and test designations. Resolve unrecognized grants before proceeding.
2. In Supabase SQL Editor, review and run [20261228000700_volunteers.sql](supabase/migrations/20261228000700_volunteers.sql) as one transaction. Do this only after authorization. Stop on error. Do not rerun prior migrations. Keep `water_admin` outside exposed schemas. Keep automatic API grants off, RLS on, and registration, anonymous sign-in and manual linking disabled. Keep email confirmations enabled.
3. Check the number of legacy records against the original roles. Existing role rows, including suspended or revoked access, are preserved. A `legacy` record marks an existing grant, with the migration date, without claiming a quiz pass. No new permissions or points are backfilled. Existing administrators still come from trusted SQL operators. Ordinary new volunteers receive no role until the final training transaction. Never insert volunteer grants manually.
4. Configure the existing HTTPS site origin and publishable Supabase variables from [the distribution guide](DISTRIBUTION.md). Add a dedicated **server-only** Supabase secret API key named `SUPABASE_INVITATION_SECRET_KEY` to the server's secret store. Use a separate key from the evidence service. Never put it into a public variable, email template or browser. Both Supabase secret keys have broad project privileges and bypass RLS. Separate names aid rotation and attribution only. They do not restrict database privileges. The server adapter uses its secret only for Auth invitations and delivery RPCs. Configure the separate intake token as described below. Audit access and rotate compromised credentials before testing. Keep the evidence service separate. No new client key is required.
5. Set Auth Site URL to the canonical HTTPS origin without a trailing slash. Allow only the exact intended HTTPS account setup paths under `/login/password` for each environment. The templates below use a fixed page and a code entered manually. The app does not forward incoming redirect targets. Check host, Origin and TLS forwarding, the production Secure HttpOnly cookie and private no-store responses. Prevent body logging at proxies, mail providers and application monitoring.
6. Configure an approved sender and [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp). The default sender has recipient and throughput restrictions. Use an existing authorized mail service if available. Configure sender authentication, delivery limits, bounce handling and Auth rate limits. No mail provider is provisioned by this project. Configure Auth email OTP expiry to 900 seconds. Verify both invitation and recovery expiration in staging before release.
7. Configure the **Invite user** and **Reset password** templates using [Supabase email variables](https://supabase.com/docs/guides/auth/auth-email-templates). Include the one-time code and the matching plain URL. Do not append tokens, names or emails to the URL. Disable click tracking. Test both templates and the code length (6–10 decimal digits). Save the prior templates for rollback. These settings affect the whole Auth project.

For an optional ARWater logo in either email template, use the following HTML once the website serves the [email logo](public/icons/email-logo.png) over public HTTPS. For ordinary email, replace `{{ .SiteURL }}` with the site's full HTTPS origin or attach the PNG directly.

```html
<img src="{{ .SiteURL }}/icons/email-logo.png" width="76" height="76" alt="ARWater">
```

**Invite user**

```html
<p>ARWater volunteer invitation for Fort Smith, Arkansas</p>
<p>Open <a href="{{ .SiteURL }}/login/password?type=invite">account setup</a> and select New invitation.</p>
<p>Enter your email and this one-time code and choose a password. Use the code within 15 minutes. Sign in and complete orientation within seven days of the first invitation. A resend does not extend the deadline.</p>
<p>{{ .Token }}</p>
<p>Never share this code. Ignore this message if you did not apply.</p>
```

**Reset password**

```html
<p>ARWater account access</p>
<p>Open <a href="{{ .SiteURL }}/login/password?type=recovery">password recovery</a> and enter this one-time code.</p>
<p>{{ .Token }}</p>
<p>Use this code within 15 minutes. For a volunteer invitation, complete orientation within seven days of the first invitation. Ignore unexpected requests. Never share the code.</p>
```

8. Build and start the Next.js server with the configured variables. Use an authorized preview environment first. After approval, release the reviewed server and static assets together. Verify the volunteer links on the map and sign-in page. Disable the application route at the host if intake must stop, and revoke anonymous execution of the application RPC as a separate authorized database action to stop direct requests.
9. Roll back UI changes separately from data. The migration creates private tables, adds the pause flag to portal roles and replaces the Phase 6 review wrapper. It leaves historic records intact. Do not drop the new tables on rollback. Use a reviewed forward fix or restore from a verified backup. Sent messages, created Auth users, purged applications and deleted notes cannot be undone by rolling back the website.

## Operator walkthrough and acceptance checks

- Apply at `/volunteer/apply` in English and Spanish. Verify Fort Smith is the only option, membership is optional and duplicate requests give the same confirmation. Review in `/admin/applications`. Search locally by name, email or affiliation. Email the applicant through the mail link for clarification and separately log the request. Private notes stay in the admin history. Keep administrative notes brief and free of unnecessary personal data.
- Approve, then select **Send invitation** with a private reason. An administrator can also reject before orientation completes. The [Supabase Admin invitation method](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail) is used for new or unconfirmed addresses. A confirmed account without a role uses recovery. An existing portal role, even revoked, blocks provisioning. Resolve conflicts with a trusted operator. Never delete a role to bypass a suspension.
- A row lock allows one send claim. A failed or interrupted attempt can be retried after five minutes, with at most five attempts per application per day. A retry replaces the pending attempt. Email and database transactions are separate. The app cannot guarantee exactly one delivered message. Sent means provider request accepted. Check the inbox and provider logs. If the recipient has changed or Auth refuses an existing unconfirmed address, investigate manually. Rejecting or expiring an invitation blocks access but does not delete the Auth account or invalidate unrelated Auth recovery.
- Test a correct code, a wrong code, replay, expired code, password reset, failed delivery and resend using isolated recipients. Password setup verifies the code, sets the password, ends the temporary session and requires a new sign-in. An existing confirmed account may sign in with its password after a successful invitation. The database checks the bound user, email, live session started after issuance, password presence and expiration. Confirm no field, evidence, profile, service or admin access before passing all four questions and agreeing to the current version. Record future guideline changes through a reviewed migration. The quiz checks understanding and cannot prove physical training.
- Check that a volunteer cannot access another application or administrative screen. From a second browser suspend, resume and revoke the volunteer. Suspension and revocation deny the next protected operation, even in a previously open tab. Resuming a suspension may re-enable a still-live session. Reversing a revocation requires operator review. For compromised accounts terminate Auth sessions separately. Administrators cannot change other administrators through the portal.
- At `/volunteer/service` try overlapping shifts, future work, a duplicate and a valid request. Review from a separate account at `/admin/service`. Test approval, rejection and reduced credit. Original duration stays in the record. For increases or incorrect dates, reject and request a corrected submission. Pending and approved requests reserve the original time. The limit is eight hours per Chicago day over the past 90 days. Split work at midnight and avoid shifts crossing a daylight saving transition. Optional links use the latest 100 personal submissions. Rejected time may be resubmitted. CSV downloads include usernames, times, categories, minutes and decisions. Store them privately. These records do not establish school credit.
- At `/volunteer/leaderboard?period=month` choose a month. Chicago calendar months use inclusive local midnight and exclusive next-month midnight. Only active opted-in volunteers with qualifying credits appear. Ties share rank and sort by handle. The existing weekly and all-time views remain separate. At `/admin/program` set optional prize text for current or future months. Select a completed month and record final review once. Finalized results preserve scores and original ranks. The separate current view reflects audited reversals and eligibility changes. Both use current opted-in handles and hide revoked, paused, test and non-volunteer accounts. Rank gaps may remain in finalized results. No payout or automatic winner selection exists.
- Routine targets default to 21 days, configurable from 1 to 90. The earlier of the target and the site's verification deadline guides fieldwork. The 90-day maximum still applies. A new source earns one point. Eligible return visits earn half a point. Both the time since the prior field verification and time since the last repeat award must reach 504 hours. Genuine earlier changes may still be accepted without points. No interval setting overrides the cooldown. Existing evidence, duplicate, reviewer and reversal rules still apply.
- Check cached URLs after application, orientation, service entry and sign-out. Test both languages, keyboard navigation, screen readers and mobile form controls. Staff operations remain in English. Do not publish test locations or use real inspection evidence.

## Retention and abuse controls

The server issues a signed random ticket with each uncached form. It accepts a ticket after 1.5 seconds and for up to one hour. A successful insert consumes that ticket. SQL serializes decisions, suppresses repeated normalized email addresses and limits new rows to 5 per five minutes, 20 per hour and 80 per rolling day. Additional hourly limits cover two addresses in a plus-alias family and three copies of the same normalized reason. Duplicate submissions do not consume new-row capacity. Rejected addresses can reapply after seven days. The hidden field and time checks deter simple automation. No persistent visitor IDs, cookies, IP hashes or device fingerprints are used for intake.

Addresses are unverified until Auth proves ownership. Applicants can submit invented or third-party addresses. Never send automatic mail on application. Review uncertain submissions and request clarification before invitation. A forged submission can occupy a real address until staff resolve it. Shared limits can block legitimate users, and distributed attackers can fetch fresh forms, vary texts, consume capacity or load the RPC even without the token. Monitor aggregate failures and inbox abuse. Pause intake during sustained abuse. This low-volume implementation loads authorized lists in memory.

Assign a trusted operator to review inactive records weekly. Preview candidates in SQL Editor before approving removal.

```sql
select state, count(*) from water_admin.applications
where changed < now() - interval '90 days' group by state;
```

After authorization, `select water_admin.purge_applications();` permanently removes applications inactive for over 90 days, including abandoned pending requests, and clears associated free-text notes. This is manual, with no automatic scheduler. Retain decision IDs, timestamps, training, service and review history separately. To delete an individual application earlier, verify the UUID, reject any pending invitation and use an operator-reviewed transaction to clear its staff notes and delete the specific application. Review related mailbox copies, backups and orphaned Auth users under separate retention procedures. Never delete linked evidence, points or service history as part of application cleanup.

## Intake credential and privacy

Applications stay closed until the server has a valid `ARWATER_INTAKE_TOKEN` and the database has its matching digest. Use different values for every environment. Generate 32 random bytes with a secure generator and store the **64 lowercase hex characters** in the server secret manager. This value is independent of Supabase credentials and carries no database role. Do not use a Supabase key. In a trusted terminal where that variable is already loaded, print only its SHA-256 digest with

```sh
node -e "const t=process.env.ARWATER_INTAKE_TOKEN; if(!/^[a-f0-9]{64}$/.test(t))throw Error('Check intake token'); console.log(require('node:crypto').createHash('sha256').update(t,'utf8').digest('hex'))"
```

After authorized migration, replace the placeholder with **the digest only** in SQL Editor. The digest covers the UTF-8 hex string. Repeat for rotation and restart the application with the matching value. Old forms stop working. If the token is missing, malformed or mismatched, intake fails closed.

```sql
insert into water_admin.intake_config(singleton,token_digest)
values(true,decode('<64-character digest>', 'hex'))
on conflict(singleton) do update set token_digest=excluded.token_digest;
```

The anonymous role can call the application RPC because the server uses a publishable key. A direct call with the publishable key alone cannot insert an application. SQL checks the intake credential before taking the serialized write gate. The credential travels only in the server-to-database HTTPS POST body. Disable body capture, SQL parameter logging, request tracing and diagnostic dumps containing tokens, codes, emails or application text. Never include credentials in URLs. Keep `water_admin` private. During an incident an operator can disable writes by removing the singleton digest row after authorization, then rotate and re-register the digest before reopening.

## Invitation clocks and race handling

| Control | Validity | Operator action |
| --- | --- | --- |
| Approval | 168 hours from approval | First successful send must be recorded by this deadline. |
| Send reservation | Five minutes | Verify status before retrying an interrupted send. |
| Auth code | Configure 900 seconds in Supabase | Use the latest code. Test expiration for both invitation and recovery messages. |
| Orientation | 168 hours from the first successful send | Resending requires a fresh sign-in and does not move the deadline. |

The two seven-day windows run in sequence. Total elapsed time can approach 14 days. After the applicable window expires, review the application again and use **Renew** with a private reason before sending. Renewal is audited and keeps the original recipient binding. A failed resend blocks activation until a successful retry. A code alone never grants a role. Use the deadline in the queue, not the time the email arrived. The short Auth timeout must be configured and verified separately.

Enrollment decisions, invitation results and orientation completion share a transaction gate and lock the relevant rows. The server checks the pending attempt and sender immediately before dispatch. Completion rechecks sender access, live session and recipient UUID. External email cannot be rolled back. Rejection may race with an already-dispatched email, but the rejected record cannot authorize training. If orientation commits first, rejection fails. Refresh and use **Suspend** or **Revoke** on the joined account. If no role exists yet, reject the application. A suspended account may be resumed, a revoked account cannot. If the sending administrator loses access before onboarding, a current administrator should review and resend.

## Production acceptance gates

- In an approved staging environment verify the direct RPC fails without the intake token. Test duplicate addresses, replay, a closed intake gate, burst and rolling limits, then check a valid form in both languages. Exclude the dynamic application page from all shared caches.
- Test real inbox delivery, incorrect and expired codes, existing-account recovery, application renewal, sender revocation and cancellation during delivery. Confirm a fresh session is required and no unauthenticated or untrained account can read evidence or submit fieldwork.
- In an isolated database finalize a tied month, reverse credit and verify both views. Hide a profile, revoke access, designate a test account and change a role to administrator. Check all disappear from both views. Compare the original private snapshot in `water_admin.months` with the applicable entries in `water_admin.corrections` and `water_admin.staff_events`. Reversal events link to the inspection. Visibility changes alone are not credit reversals. Resolve prize decisions manually and document them separately.
- Import both service CSVs and the impact CSV in the intended spreadsheet software as UTF-8 comma-delimited data with text columns. Verify quotes, delimiters, line breaks, leading spaces and formula-like text using synthetic data. Exports escape delimiters and quotes, flatten control characters and prefix risky text with an apostrophe. Descriptions and comments remain excluded. Spreadsheet re-saving or automatic format conversion can remove protections.
- Confirm private routes, exports and all application payloads stay out of caches, analytics and logs. Inspect the production client bundle for key markers and run the local checks below before authorizing release.

## Local validation

Run `node --test tests/security.test.mjs tests/volunteers.test.mjs`, `npm test`, `npm run build`, `npx tsc --noEmit` and `npm run test:isolated`. Run the [existing PostgreSQL race harness](README.md) after the build. It uses 12 loopback connections and an ephemeral database in ignored build output. The build clears this harness, so reinstall it there before rerunning. Use only synthetic environment overrides and loopback Supabase URLs for tests. The local test runner preloads a loopback socket guard into Next and its REST probe. Never configure ARWATER_TEST_ORIGIN in production. Run `node tests/bundle-privacy.mjs` with the same synthetic credential canaries used during the build. This scans static browser assets for credential markers and supplied values. It cannot detect every possible leak. Local Auth mocks cannot establish hosted email reliability.
