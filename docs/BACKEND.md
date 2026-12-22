# Storage and trust boundaries

## Relational model

Apply [migrations](../supabase/migrations) in filename order on a fresh PostgreSQL 17 database as the database owner. Record which migrations ran per environment. Make corrections with a new migration. The website connects as circles_web, never the owner.

| Private intake relation | Purpose |
| --- | --- |
| deployment | Singleton environment label. Login, review and submission verify this label. |
| applications | Stable random UUID, request UUID, digest, timestamps, role, industry array, projects, links, city, region, country and ISO country code, referral, travel, answers, contact details, benefit array, review status, form and notice versions, acknowledgement time and separate marketing preference. |
| history | Append-only through the review function. Application FK cascades on erasure. Reviewer Auth UUID, timestamp, old and new states, optional note. Notes can be recorded without changing status. |
| admins | Operator-managed Supabase Auth UUID allowlist. Decoupled from auth.users so removal and testing work without copying identities. Revoke this row when disabling an administrator. |
| emails | One row per application and kind (confirmation, notification, acceptance): sending, sent, failed, and what the provider reports: delayed, delivered, bounced, complained. `round` counts deliberate repeats. Claimed atomically before sending. Cascades on erasure. |
| audit | Append-only for the website: time, reviewer UUID, action, application UUID, short detail. No names or answers. Entries older than 12 months are removed as new ones are written. |
| problems | Submissions turned away, as a total per day and kind. 90 days. |
| tasks | When each scheduled task last succeeded and was last tried, and attempts since. |
| buckets | HMAC of request type and provider IP, account or user, attempt count and expiry. Expired entries are cleared on subsequent attempts. |

Email is trimmed, lowercased and unique per retained application. Arrays keep bounded multi-selects compact. The industry GIN index supports filtering. Status and creation indexes support the queue. Name and location search scan filtered rows at this scale. Consider trigram indexes and keyset pagination when measured query times warrant them.

## Intake

A current draft lives only in tab session storage. Reload restores it for up to 24 hours after activity. Expired drafts are discarded on next mount. Storage-disabled browsers retain React state during navigation within the form. The POST handler accepts only JSON sent from this site's own origin (the Origin header must match the host), limits input to 32 KiB and uses a honeypot, a shared database limit of eight attempts per 15 minutes per source and strict Zod validation. Non-Vercel development shares one budget. Require a trusted provider IP header before moving hosts. Rotate RATE_SECRET per environment.

Only an acknowledged current version can reach intake.receive. The application service normalises the answers and computes a SHA-256 digest of the parsed request. A single insert relies on unique constraints to resolve races. Replay of the same request ID and digest returns success for the stored row. A conflicting email or changed payload returns a generic 409. This can still signal a previously used email to a determined caller. Monitor abuse, tighten edge limits or add email verification if necessary. There is no public lookup. A lost response can be retried unchanged. The UI confirms only a positive database result. Never log the body or underlying database exception.

## Email

The words and the design are described in [Emails](EMAILS.md); this is about sending.

After a successful insert the server sends two emails through [Resend](https://resend.com/docs/api-reference/emails/send-email) over HTTPS: a confirmation to the applicant and an alert to `NOTIFY_EMAIL`. It happens after the response, so a mail failure never costs an application. A database claim plus the provider’s idempotency key prevent duplicates. Failed or interrupted emails are retried by the schedule, up to six attempts within a week. The applicant’s address is unverified, so that email contains nothing they typed except a first name made only of letters; anything else becomes “Thank you.” The alert has name, role and place, not the answers, the contact details or the room’s address. Without `RESEND_API_KEY`, `MAIL_FROM` and `NOTIFY_EMAIL` nothing is sent.

An approval claims its acceptance email in the transaction that saves the decision, and sends it after the commit. So a decision that isn’t saved sends nothing, and a crash in between leaves a claim that the schedule finishes. The claim requires the status to be Approved at that moment, and one row per application and kind means a second approval sends nothing. A reviewer’s **Send again** goes through `intake.repeat_email`, which needs a bound reviewer, allows one a minute and is logged. After a failure the repeat keeps the same idempotency key, in case the first one did go out.

Resend reports delivery to `/api/email-events`. The request must carry a valid HMAC signature no older than five minutes. Only our own tags (application UUID, kind, round) are read. A final report is never undone by a late one, and a report about an earlier round is ignored.

## Review

The room’s address is `REVIEW_PATH`, a secret-like setting. Any other address, including the old /admin, is the ordinary 404 page. It is only an extra precaution: every request is authorised as if the address were public.

The page and its single API both run these checks on the server, in this order: the address; for the API, a same-origin JSON request (Origin and Sec-Fetch-Site); a strictly parsed command; a session that Supabase Auth confirms through /user, which also catches ended sessions; the UUID on intake.admins; and a session at assurance level aal2, meaning a one-time code was accepted. The database then checks the allowlist again inside the transaction that runs the command. The dashboard’s markup is sent only once all of that holds. A password alone, for a reviewer, can only set up a first authenticator or enter a code. Supabase itself refuses to add or remove an authenticator, or change the password, without a code once one is set up.

The server keeps only the short-lived access token, in an HttpOnly, SameSite Strict cookie limited to the room’s path, Secure and `__Secure-` prefixed on hosted deployments. It lasts 30 minutes from the last request and never longer than the token’s hour. No refresh token is stored. Signing out ends the session at Supabase, so a copied cookie stops working. Removing someone from the allowlist takes effect on their next request and ends that session.

Sign-in is limited to 8 attempts per 15 minutes per source address and 25 per account, one-time codes to 8 per person. The account limit means someone who knows a reviewer’s email and the room’s address could lock them out for up to 15 minutes; that is preferred over unlimited guessing. A wrong password and a valid account that isn’t a reviewer get the same answer. Refusals are written to the audit log with a keyed, irreversible source code instead of an IP address. No service key, public signup or application-to-reviewer path exists.

The server binds the verified UUID with transaction-local set_config. RLS uses intake.reviewer() for reads and erasure. The runtime cannot read the allowlist, update applications directly or insert history. Only narrow owner functions can insert and review. All use fixed search paths. The runtime credential and server are trusted since a holder of that credential could set session variables. Keep them private and rotate on exposure. The third migration also revokes the schema from anon, authenticated and service_role, so exposing intake in the Data API by mistake still gives “permission denied”. Don’t expose it anyway. Use separate projects and secrets. Verify grants after each migration.

A review locks the version read, adds history and updates status atomically. Stale edits and deletes fail. Records are rendered as text, including links. Filters are bound values. CSV omits internal digests, request IDs and private notes. It quotes cells, doubles quotes, normalises line breaks and protects formula prefixes using a tab. Use text import and disable formula evaluation when opening exports. CSV sanitisation cannot control every spreadsheet program or subsequent re-save.

The queue query computes per-status counts over the same filters (everything except the status itself) in one grouped, parameterised statement, so the tabs and the total always agree with the list. A password that is valid in Supabase but not on the allowlist is signed out at Supabase immediately after the refusal, so no usable session is left behind.

## Schedule and monitoring

[vercel.json](../vercel.json) calls `/api/upkeep` every 15 minutes with `CRON_SECRET`; without it the address is a 404, also on previews. A run checks the database, deletes expired applications and makes the backup when due, retries emails, judges the totals in `intake.vitals()`, checks Supabase Auth and sends the weekly summary. Tasks are claimed in the database, so overlapping, repeated or missed runs do no harm. The totals contain nothing about a person. Alerts have fixed texts, and Resend’s idempotency key limits how often each goes out. Logs name the task that failed, never the error, which could quote data. [lib/problems.ts](../lib/problems.ts) holds the thresholds and texts.

## HTTP headers and indexing

Every response carries a strict Content-Security-Policy (`default-src 'self'`, no framing, no plugins), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, `Strict-Transport-Security` (two years, subdomains), `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`. The review room and /api always send `X-Robots-Tag: noindex, nofollow`; previews and local builds send it on every page, render `noindex` meta tags and serve a robots.txt that disallows everything. Only the production deployment is indexable, and its sitemap lists `/`, `/apply` and `/privacy` only. Residual risk: Next.js needs `'unsafe-inline'` for scripts unless every page is rendered per request with a nonce; with no third-party scripts and React's escaping this is accepted for now.

## Backups and recovery

[lib/server/backup.ts](../lib/server/backup.ts) reads all tables in one repeatable-read transaction through `circles_backup`, a login that can only select. The rows become gzipped JSON lines, encrypted in memory with [age](https://age-encryption.org) to the public key in `BACKUP_KEY`. The private key never touches the server, the storage or this repository, so access to Vercel alone doesn’t open a backup. (Someone who controls the running server can read the live database anyway; encryption protects the copies.) The file goes to a private Vercel Blob store with a 29-day lifetime enforced by the storage, and is read back and compared before the task counts as done. Any age tool can open the file, not only [scripts/backup.mjs](../scripts/backup.mjs).

With the member platform open, the same file also holds its tables and, for each account, the id and email address, never a password. **When a migration adds a table with records, add it to [lib/backup-tables.mjs](../lib/backup-tables.mjs) (parents first) and grant `circles_backup` select with a policy.** A test fails when a table is missing there. Photos aren’t in the file: [lib/server/photos.ts](../lib/server/photos.ts) keeps an encrypted copy of each, once, next to the backups, and removes it as soon as the photo is gone, so erasure reaches the copies within a day. `npm run backup photos` puts them back. The steps for restoring are in [Operations](OPERATIONS.md#backups).

The tests make a backup, open it, refuse a wrong key, refuse a non-empty database, restore, and compare every row. The platform’s suite also loses the whole database, restores it from the encrypted file, and has a member return with a new password.

## Places

An application keeps the city, the region when the same country has another city by that name, the country’s name and its ISO 3166-1 code in `"countryCode"` (XK for Kosovo). The form sends a code from the list; the server sets the name from the code, so the two always agree. Region and code can be empty on applications from before migration 0005 and on ones sent from a form that was already open; a recognised country name still gets its code.

Suggestions come from [GeoNames](https://www.geonames.org/) (CC BY 4.0, credited on the privacy page): about 64,000 places with at least 5,000 inhabitants or an administrative role, with other spellings. [scripts/places.mjs](../scripts/places.mjs) turns the download into static files by first two letters in `public/places/1`, the largest about 32 KB compressed. The browser requests one file per two letters, keeps it for a year and searches it on the device, so no outside service sees what someone types and there is no limit or cost per search. Without the files the city can still be typed, and so can a place that isn’t listed. The country list is part of the page. To refresh the data, follow the steps at the top of the script and use a new folder number.

Use `PlaceFields` from [components/places.tsx](../components/places.tsx) wherever someone says where they live; onboarding and the profile in the member platform use it too, and take all four values from the application.

## From application to member account

Applications are stored so that a member account can be made from them without retyping. The [member platform](PLATFORM.md) adds its tables to this same database in later migrations and doesn’t change `intake`. A member row points to its application by UUID. Only an **Approved** application can become an account, only once, and only for the same email address. Name, role, industry, city, country, current work and links carry over into a profile the founder can check first. Motivation, contribution, WhatsApp, private notes and what the person hopes to get from Circles stay behind on the application.

This was tested by applying the platform’s migrations to a database that already held applications and converting one. The review room’s allowlist and audit log stay as they are.

## Applications and memberships stay apart

An application’s status never gives access. An account is made by a separate, deliberate step in the review room, with its own member UUID, number and handle, and points back to the application by UUID. Review notes and application answers are not readable by members, by the founder’s own member account, or through the member API. How invitations, codes and the member side work is in [the platform guide](PLATFORM.md), and the tables and rules in [Database](DATABASE.md).
