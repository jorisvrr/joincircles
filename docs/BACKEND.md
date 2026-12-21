# Storage and trust boundaries

## Relational model

Apply [migrations](../supabase/migrations) in filename order on a fresh PostgreSQL 17 database as the database owner. Record which migrations ran per environment. Make corrections with a new migration. The website connects as circles_web, never the owner.

| Private intake relation | Purpose |
| --- | --- |
| deployment | Singleton environment label. Login, review and submission verify this label. |
| applications | Stable random UUID, request UUID, digest, timestamps, role, industry array, projects, links, location, referral, travel, answers, contact details, benefit array, review status, form and notice versions, acknowledgement time and separate marketing preference. |
| history | Append-only through the review function. Application FK cascades on erasure. Reviewer Auth UUID, timestamp, old and new states, optional note. Notes can be recorded without changing status. |
| admins | Operator-managed Supabase Auth UUID allowlist. Decoupled from auth.users so removal and testing work without copying identities. Revoke this row when disabling an administrator. |
| buckets | HMAC of request type and provider IP, attempt count and expiry. Expired entries are cleared on subsequent attempts. |

Email is trimmed, lowercased and unique per retained application. Arrays keep bounded multi-selects compact. The industry GIN index supports filtering. Status and creation indexes support the queue. Name and location search scan filtered rows at this scale. Consider trigram indexes and keyset pagination when measured query times warrant them.

## Intake

A current draft lives only in tab session storage. Reload restores it for up to 24 hours after activity. Expired drafts are discarded on next mount. Storage-disabled browsers retain React state during navigation within the form. The POST handler accepts only JSON sent from this site's own origin (the Origin header must match the host), limits input to 32 KiB and uses a honeypot, a shared database limit of eight attempts per 15 minutes per source and strict Zod validation. Non-Vercel development shares one budget. Require a trusted provider IP header before moving hosts. Rotate RATE_SECRET per environment.

Only an acknowledged current version can reach intake.receive. The application service normalises the answers and computes a SHA-256 digest of the parsed request. A single insert relies on unique constraints to resolve races. Replay of the same request ID and digest returns success for the stored row. A conflicting email or changed payload returns a generic 409. This can still signal a previously used email to a determined caller. Monitor abuse, tighten edge limits or add email verification if necessary. There is no public lookup. A lost response can be retried unchanged. The UI confirms only a positive database result. Never log the body or underlying database exception.

## Review

The only public admin surface is a sign-in shell. All data operations use same-origin POSTs to /api/admin. Supabase Auth handles passwords. The server stores only the short-lived access token in an HttpOnly, SameSite Strict cookie scoped to that route, Secure on hosted preview and production. Sign back in on expiry. Each operation calls Auth /user and checks the UUID against intake.admins. No browser service key, refresh token, public signup or application-to-admin path exists. Revoke the allowlist entry immediately if a session is suspected compromised. Access tokens can remain valid until expiry.

The server binds the verified UUID with transaction-local set_config. RLS uses intake.reviewer() for reads and erasure. The runtime cannot read the allowlist, update applications directly or insert history. Only narrow owner functions can insert and review. All use fixed search paths. The runtime credential and server are trusted since a holder of that credential could set session variables. Keep them private and rotate on exposure. Do not expose intake via PostgREST or grant it to anon or authenticated. Use separate projects and secrets. Verify grants after each migration.

A review locks the version read, adds history and updates status atomically. Stale edits and deletes fail. Records are rendered as text, including links. Filters are bound values. CSV omits internal digests, request IDs and private notes. It quotes cells, doubles quotes, normalises line breaks and protects formula prefixes using a tab. Use text import and disable formula evaluation when opening exports. CSV sanitisation cannot control every spreadsheet program or subsequent re-save.

The queue query computes per-status counts over the same filters (everything except the status itself) in one grouped, parameterised statement, so the tabs and the total always agree with the list. A password that is valid in Supabase but not on the allowlist is signed out at Supabase immediately after the refusal, so no usable session is left behind.

## HTTP headers and indexing

Every response carries a strict Content-Security-Policy (`default-src 'self'`, no framing, no plugins), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, `Strict-Transport-Security` (two years, subdomains), `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`. /admin and /api always send `X-Robots-Tag: noindex, nofollow`; previews and local builds send it on every page, render `noindex` meta tags and serve a robots.txt that disallows everything. Only the production deployment is indexable, and its sitemap lists `/`, `/apply` and `/privacy` only. Residual risk: Next.js needs `'unsafe-inline'` for scripts unless every page is rendered per request with a nonce; with no third-party scripts and React's escaping this is accepted for now.

## Backups and recovery

Use a restricted operator machine, owner session connection with TLS verification and a password manager or protected pgpass. Outside the checkout, run pg_dump --format=custom --schema=intake --no-owner against the session connection. Encrypt immediately with an approved backup tool, restrict access and store off-site. On Free, schedule this independently, ideally daily while intake is open. Proposed expiry is 30 days. A dump includes private records and notes. CSV cannot restore the database.

Restore with pg_restore --no-owner --exit-on-error into an isolated empty database with the circles_web role precreated. Keep traffic off, verify privileges, clear stale buckets, reconcile the deployment label, reapply erasures since the snapshot and rebuild the allowlist against the correct Auth users. Test restoration before launch and periodically thereafter. PostgreSQL schema dumps do not restore hosted Auth. See [Supabase backups](https://supabase.com/docs/guides/platform/backups).

## Later activation

Keep the UUID immutable. A future privileged invitation service should check Approved status, issue an expiring single-use invitation stored as a hash, verify control of the destination and atomically link a new authenticated member to the originating application. Model the link separately with a unique optional application FK and its own retention rules. Use a separate member UUID, unique handle and membership number. Give iOS only its own session and member-scoped policies. Keep review notes private. Connections, messages, gatherings and concierge data belong to later member-owned tables. No status currently creates an invitation or member.
