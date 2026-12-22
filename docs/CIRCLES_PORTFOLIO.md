# Circles: project portfolio and case study

*Living document. Last updated 22 December 2026. Every number here was measured or counted in this repository; where something has not been measured, it says so.*

## 1. Overview

**Circles** is a private, invitation-only membership network. People apply on a public website, the founder reviews each application, and accepted members get access to a closed platform at `/app`: a profile, connections, a text-first timeline, direct messages, gatherings and personal plans. It installs on a phone as a web app with push notifications.

| | |
|---|---|
| Live | The public site and the application process at [joincircles.vip](https://joincircles.vip), accepting real applications since 21 December 2026 |
| Platform | Built and running in production, closed to the public; used by the founder on a Mac and as an installed iPhone app. No external members invited yet |
| Role | Founder, product owner and developer (HBO-ICT student) |
| Period | First commit 17 December 2026; ongoing |
| Repository | Public on GitHub. A separate native iOS app (SwiftUI) exists in its own project and is not part of this repository |

The problem it addresses: existing networks are public by default and optimise for reach. Circles is designed the other way round: every member is admitted by a person, every profile section has its own audience, and the platform shows nothing to anyone who is not an active member.

## 2. Technology and why

| Layer | Choice | Why |
|---|---|---|
| Web framework | Next.js 16 (App Router), React 19, TypeScript | Server Components keep data access on the server; one codebase for the site, the application form, the review room and the platform |
| Validation | Zod 4, shared in `lib/application.ts` and `lib/platform.ts` | The same rules run in the browser and on the server |
| Database | PostgreSQL 17 on Supabase | Row-level security lets the database itself decide what each member may read and write |
| Auth | Supabase Auth, HttpOnly cookies scoped to `/app` | Password plus one-time code (TOTP) for staff; no refresh token ever reaches page scripts |
| Realtime and storage | Supabase Realtime, Supabase Storage | Live messages and notifications under the same row-level rules |
| Server SQL | Postgres.js with parameterised queries | Staff actions run as a restricted role through audited database functions |
| Email | Resend | Transactional email with idempotency keys and signed delivery webhooks |
| Push | Web Push (VAPID) | Notifications on the installed iPhone app without a native build |
| Backups | age encryption, Vercel Blob (private) | Encrypted to a public key; the private key never touches the server |
| Hosting | Vercel (Hobby, Frankfurt functions) | Preview deployments per branch; scheduled tasks |
| Testing | Node test runner, Playwright with axe-core | Database authorisation tests, unit tests, two-browser end-to-end journeys with accessibility checks |

## 3. Architecture

```mermaid
flowchart LR
  V[Visitor] -->|/ , /apply, /privacy| S[Next.js on Vercel]
  M[Member, browser or installed app] -->|/app| S
  F[Founder and staff] -->|private review address + password + one-time code| S
  S -->|member's own token, RLS| DB[(Supabase Postgres)]
  S -->|circles_web role, admin.* functions| DB
  M -->|short-lived token| RT[Supabase Realtime]
  RT --- DB
  S --> ST[Supabase Storage]
  S --> R[Resend email]
  S --> P[Web Push services]
  CRON[Vercel schedule, every 15 min] --> S
  S -->|age-encrypted backup| B[(Private Vercel Blob)]
```

Three ways in, each with its own trust boundary:

- **Visitors** reach only the public pages and one validated, rate-limited application endpoint.
- **Members** read and write with their own token; row-level security in Postgres decides every row they get, for pages, live updates and photos alike.
- **Staff** work only through `admin.*` security-definer functions, called by the server after Supabase has confirmed their identity at assurance level aal2 (a one-time code was used). Each function checks the staff role again and writes to an audit table. There is no function that returns a private conversation.

### Data model (simplified)

```mermaid
erDiagram
  APPLICATIONS ||--o| MEMBERS : "becomes, once, by a deliberate step"
  INVITATIONS |o--o| MEMBERS : "redeemed by at most one"
  APPLICATIONS ||--o{ INVITATIONS : "may be invited by link"
  MEMBERS ||--|| PROFILES : has
  MEMBERS ||--|| MEMBER_SETTINGS : has
  MEMBERS ||--o| VERIFICATIONS : "may be verified"
  MEMBERS ||--o| DESIGNATIONS : "role history"
  MEMBERS ||--o| AFFILIATE_PROFILES : "if Affiliate"
  MEMBERS ||--o{ CONNECTIONS : "requests / accepts"
  MEMBERS ||--o{ POSTS : writes
  POSTS ||--o{ COMMENTS : has
  POSTS ||--o{ POST_REACTIONS : "private to author"
  MEMBERS ||--o{ CONVERSATION_MEMBERS : "takes part"
  CONVERSATIONS ||--o{ CONVERSATION_MEMBERS : has
  CONVERSATIONS ||--o{ MESSAGES : holds
  MEMBERS ||--o{ GATHERINGS : hosts
  GATHERINGS ||--o| GATHERING_DETAILS : "exact place, guests only"
  GATHERINGS ||--o{ GATHERING_GUESTS : has
  MEMBERS ||--o{ NOTIFICATIONS : receives
  MEMBERS ||--o{ PLANS : owns
  STAFF ||--o{ ACTIONS : "audited"
```

Applications live in a separate `intake` schema that members cannot reach. An approved application does not grant access; an account is created in a separate, recorded step, and motivation, contact details and review notes never leave the application. The member directory is a `security_barrier` view that masks each profile section for each viewer.

## 4. Features and their state

| Feature | State |
|---|---|
| Public site, application form, applicant privacy notice | **Operational** (live) |
| Confirmation and founder alert emails | **Operational** (live) |
| Review room: queue, decisions, history, CSV export, audit log | **Operational** (live) |
| Retention and automatic deletion of applications | **Operational**; first automatic deletion falls due December 2027 |
| Encrypted daily backup | **Operational code**; restore tested locally, a restore from a production file is still to be done |
| Member platform: invitations, onboarding, profiles with per-section privacy, connections, search | **Operational**, closed (founder only so far) |
| Timeline with photos, mentions, replies, private reactions, saving, sharing | **Operational**, closed |
| Direct messages with requests, read state, photos, offline retry | **Operational**, closed. Not end-to-end encrypted |
| Gatherings with a private address for confirmed guests, calendar file | **Operational**, closed |
| Personal plans, notifications, push on the installed app | **Operational**, closed |
| Verified badge and Affiliate role, managed from the review room | **Operational**, closed. Only the founder is verified; nobody is an Affiliate |
| Desktop layouts: messages side by side, a right-hand column on Today and Network, two-column Account | **Operational**, closed |
| Brand mark (the Orbit) in the side bar and on Today | **Operational** |
| Single-use invitation links: emailed, or copied to send on Instagram; the recipient confirms an email address and is an active member without further steps | **Built and tested locally**, awaiting the founder's review; not yet in production |
| Concierge (human requests) | **Disabled**: code complete, shown as "Available soon" |
| Stories, AI features | **Future**, deliberately postponed |

## 5. Costs

Only costs that can be verified from the services' plans are listed.

| Service | Plan | Monthly cost |
|---|---|---|
| Supabase | Free | €0 |
| Vercel (hosting, schedule, Blob storage) | Hobby | €0 |
| Resend | Free (100 emails a day, 3,000 a month) | €0 |
| GitHub | Free, public repository | €0 |
| Domain `joincircles.vip` | Annual registration | Paid by the founder; the amount is not recorded in this repository |

Known limits that come with free tiers, documented in [Deployment](DEPLOYMENT.md#7-limits-of-the-free-tiers): Supabase Free can pause an inactive project (a check every 15 minutes keeps it active) and has no downloadable backups (hence the project's own encrypted backup); Vercel Hobby is for non-commercial use, so a paid plan is a prerequisite before outside testers ([Readiness](READINESS.md)).

## 6. Security and privacy

- **Least privilege per path.** The website's database login cannot read the staff allowlist, update applications directly or read message text. The backup login can only select.
- **Row-level security on every table**, enforced by a test that fails when a table lacks it or is missing from the backup.
- **Staff access** needs a confirmed Supabase identity, a one-time code (aal2) and a database-side role check, and is written to an audit log. The review room's address is not a secret relied on: every request is authorised as if it were public.
- **Invitation links** carry 256 random bits and are stored only as keyed hashes. They expire, are redeemed by exactly one account (a row lock inside one transaction), can be withdrawn, and are not used up by merely opening them. The email confirmation code behind them works for 15 minutes and five tries. The older invitation codes follow the same rules.
- **Applicant data** never appears in logs, alerts or emails beyond a first name. Logs name a failed task, never the error text.
- **Strict HTTP headers**: Content-Security-Policy, HSTS, no framing, no referrer; only public pages are indexable.
- **Sign-out** is a same-origin form post that ends the Supabase session and sends `Clear-Site-Data: "cache"`, so cached photos of one account don't survive into the next.
- **Honest limits**: messages are not end-to-end encrypted, and all security checks so far were done by the people who built it. An outside security test is on the list before the official opening.

### Role-based access control: verification and the Affiliate role

A worked example of separating *how someone is shown* from *what they may do*.

| Concept | Stored in | Who changes it |
|---|---|---|
| Staff role (founder, admin, moderator, concierge) | `admin.staff` | Database owner / founder only |
| Shown as (Member, Founder, Affiliate) | `members.designation`, history in `admin.designations` | Founder only, through `admin.set_designation` |
| Verified | `admin.verifications` (when, by whom, optional reason) | Founder only, through `admin.set_verified` |

Rules enforced in the database, each covered by a test in [tests/db/marks.test.ts](../tests/db/marks.test.ts):

- Members cannot read or write the verification and role tables, nor their own `members` row.
- Another administrator is refused; only the founder grants or withdraws.
- Nobody changes their own role; the Founder role cannot be given or taken; the founder cannot be unverified.
- An Affiliate keeps ordinary member permissions: staff functions still refuse them.
- An Affiliate's optional profile section is written only by that Affiliate and is visible only while they hold the role.
- Every change is written to the audit log and appears for everyone on their next page load, without signing in again.

```mermaid
sequenceDiagram
  participant F as Founder (review room)
  participant S as Server
  participant DB as Postgres
  F->>S: Verify member, reason (after a confirmation)
  S->>S: Supabase identity, aal2, same-origin, schema check
  S->>DB: admin.set_verified(member, true, reason) as circles_web
  DB->>DB: admin.require(founder) · status check · insert · admin.log
  DB-->>S: ok
  Note over DB: people.verified is computed in the view,<br/>so every member sees it on the next request
```

## 7. Key flows

### From application to member

```mermaid
flowchart TD
  A[Applies on /apply] --> B[Validated, rate-limited, stored in intake]
  B --> C[Confirmation email + founder alert]
  C --> D{Founder reviews}
  D -->|Declined / Waitlisted| E[Status only, no access]
  D -->|Approved| F[Separate step: a single-use invitation link]
  X[Someone the founder meets] --> F
  F --> G[Emailed by Circles, or sent by the founder on Instagram]
  G --> H[Opens it: confirms an email address with a code, chooses a password]
  H --> I[Member at once: profile, membership card, platform]
```

### Authentication

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant S as Server Component
  participant A as Supabase Auth
  B->>P: GET /app/... (HttpOnly cookie)
  P->>A: verify claims, refresh if needed
  P->>S: request, no-store
  S->>A: getUser (in parallel with the member queries)
  S->>S: ids must match, status must be active
  S-->>B: page rendered with the member's own token and RLS
  B->>S: GET /app/session (same-origin only)
  S-->>B: short-lived access token for Realtime
```

### Messaging

```mermaid
sequenceDiagram
  participant A as Sender
  participant DB as Postgres
  participant RT as Realtime
  participant B as Recipient
  A->>A: shows the message as "Sending…" at once
  A->>DB: send_message(conversation, body, client_id)
  DB->>DB: membership, blocks, rate limit, request rules
  Note over DB: idempotent on (sender, client_id),<br/>so a retry never duplicates
  DB-->>A: stored (or error: "Not sent." with Retry)
  DB-->>RT: insert event, filtered by RLS
  RT-->>B: new message appears, unread dot on the tab
```

### Notifications

```mermaid
flowchart LR
  E[Event: mention, request, reply, message] --> N[notifications row: kind, actor, link, never message text]
  N --> RT[Realtime to open pages]
  N --> Q[push queue]
  Q -->|schedule / after response| WP[Web Push to installed app]
```

### Backup and recovery

```mermaid
flowchart LR
  T[Daily task] --> R[circles_backup: select-only, one repeatable-read transaction]
  R --> G[gzip JSON lines]
  G --> E[age-encrypt to public key]
  E --> U[Private Blob, 29-day lifetime]
  U --> V[Read back and compare before success]
  K[Private key, offline] -.-> O[npm run backup restore]
  U -.-> O
```

### Development and deployment

```mermaid
flowchart LR
  L[Local: Supabase CLI stack + fabricated data] --> T[npm test, test:db, typecheck, build, Playwright]
  T --> BR[Feature branch on GitHub]
  BR --> PV[Vercel preview deployment]
  PV --> RV[Founder reviews]
  RV -->|explicit approval| M[Merge to main]
  M --> PR[Production: joincircles.vip]
  MG[New migration] -->|run by the founder, step by step| DBP[(Production database)]
```

## 8. Engineering challenges

**Slow tab switches in the member platform**
- *Problem:* switching between Today, Network and Messages took about 0.36–0.4 s before content changed on a local build, and opening a conversation about 1 s.
- *Cause:* plain links caused full page reloads; signed photo URLs changed on every render so nothing could be cached (155 signing requests in one test session); data was fetched one query after another; there was no client-side router cache.
- *Investigation:* a measurement script recorded time to feedback, time to content, and every Supabase request per navigation, with an artificial 20 ms delay to mimic a real network.
- *Solution:* client-side links; a same-origin photo route with stable URLs and long-lived private caching; parallel queries; a short router cache; skeleton screens for every page; optimistic actions with rollback.
- *Result:* returning to a tab went from about 0.36–0.4 s to about 50 ms with no requests; a first visit to a main tab, now prefetched, to 45–91 ms. (An earlier version of this page also reported opening a conversation going from 0.97 s to 0.82 s; that figure turned out to be inflated by the test tool, see below.) See [Measurements](#9-measurements).
- *Lesson:* measure the request mix, not only the clock. The biggest cost was invisible in the UI.

**Keeping verification separate from permissions**
- *Problem:* a visible badge must never become a back door to privileges, and the founder's own status must be impossible to remove by mistake.
- *Solution:* two separate tables, writable only through founder-only database functions with explicit refusals, audited; the badge is computed in the directory view, so it appears without a new sign-in.
- *Result:* six database tests covering every refusal path pass on a fresh database.
- *Lesson:* model "how someone is presented" and "what someone may do" as different things from the start.

**Changes that didn't show (found by the tests)**
- *Problem:* after adding the router cache, onboarding stopped advancing: the server saved each step, but the browser showed the cached page again.
- *Cause:* a server action redirected to the same address the browser had cached.
- *Solution:* every member action now clears the client's router cache through one helper, so no screen shows what was true before an action.
- *Lesson:* a cache is a promise about freshness; each write has to keep it.

**A measurement that measured the tool**
- *Problem:* opening a conversation measured about 0.82 s, far above the 0.4 s target, yet felt quick.
- *Investigation:* a trace with a DOM observer, a long-task observer and the server's request log showed the conversation on screen after about 0.35 s. The test tool's "wait until visible" checks less often the longer it waits (up to every 0.5 s), so it reported the moment it looked, not the moment the page was ready.
- *Solution:* the script now checks on every frame, and also waits for the right address, so a page left over from before can't count. Measured that way, opening takes 334–348 ms, both before and after this phase; a conversation opened before reopens in 14–26 ms.
- *Lesson:* before optimising, check that the clock measures the product.

**Clearing everything after every tap**
- *Problem:* after a reaction, the server made 21–22 database requests.
- *Cause:* every action cleared the browser's whole page memory, so the page on screen and every page kept in memory were loaded again; small actions also loaded the full member first.
- *Solution:* actions that change only the page on screen now refresh only that page; reacting, saving and marking as read use the member's own token with one small check that the membership is active, and leave pages alone. The buttons remember the member's choice for the rest of the session, so a page shown again from memory doesn't show an older state. Structural actions (joining, onboarding, connecting) still clear everything, on purpose.
- *Result:* 2–3 requests after a reaction instead of 21–22, measured under identical conditions.
- *Lesson:* a cache rule that is safe everywhere is usually expensive everywhere; decide per action.

**A new table that quietly allowed too much**
- *Problem:* in the new SQL file, the table for Affiliate profiles picked up the platform's default rights for the public and member roles, including `TRUNCATE`, which ignores row-level security. The Data API can't issue it, so it was not reachable, but it broke the project's least-privilege rule.
- *How it was found:* not by the authorisation tests, but by testing the undo script: comparing the database's full structure before the file, after it, after undoing it and after applying it again.
- *Solution:* the file now removes all rights before granting exactly what is needed (it had not been deployed yet). A new database test fails if any table or view in the platform's schemas gives the public role anything, or members more than reading and writing.
- *Lesson:* test the shape of the whole database, not only the rules you meant to write.

**Today sent desktop users to Notifications**
- *Problem:* on a desktop, choosing Today after visiting Notifications opened Notifications again.
- *Cause:* each tab remembers its last screen, the way a phone app does. On a phone Notifications belongs to Today, but on a desktop it has its own place in the side bar.
- *Solution:* in the side bar, Today only remembers its own screens. Found by the measurement script, not by a person.

**Signing out on a shared device**
- *Problem:* after signing out, photos of the previous account could remain in the browser cache.
- *Solution:* sign-out became a same-origin form post to a route that ends the session and sends `Clear-Site-Data: "cache"`; cross-site posts are refused. A first version refused every sign-out, because the site's no-referrer policy makes browsers send `Origin: null` on form posts; the check now relies on `Sec-Fetch-Site`, and tests assert both the refusal and that no session cookie remains.
- *Later:* signing out now also forgets what the browser kept for the member, recent searches and unsent drafts, and a browser test checks that nothing named after Circles remains in the browser's storage afterwards.
- *Lesson:* sign-out is a data-lifecycle event, not only a cookie change.

**Invitation links that survive previews, races and forwarding**
- *Problem:* the founder wanted to paste a link into an Instagram message and have the recipient become a member with no further steps. But Instagram, WhatsApp and mail scanners open links on their own to make previews, a link can be forwarded, and two people could tap it at the same moment.
- *Solution:* opening a link only reads. It is used up when someone confirms an email address with a six-digit code and creates the account, all in one database transaction that first locks the invitation row. A second attempt waits for that lock and then finds the link used; an invitation records one member, and a member can come from only one invitation. Only a keyed hash of each link is stored. A link made for an approved applicant shows only a masked address and accepts only that inbox; a link without an address goes to the first person who confirms one. If anything fails after the sign-in account is created, that account is deleted again, so a failed attempt leaves nothing behind.
- *Evidence:* a database test runs two redemptions of one link on two separate connections at once: exactly one succeeds. Other tests check that opening changes nothing, that wrong codes lock after five tries, that a withdrawn, expired or replaced link fails, and that the new member is never staff, Founder, Affiliate or verified.
- *Lesson:* in a link-based flow, "visited" and "accepted" must be different events.

**An intermittent test failure (open)**
- *Problem:* in one full run, the message-request step of the end-to-end journey failed once and did not recur in four further runs.
- *Status:* not reproduced since, including every full run on 22 December; the cause is unknown and it stays recorded in [Readiness](READINESS.md) rather than hidden. The step now leaves evidence if it fails again: what each browser showed, the rate-limit counters, both members' message settings and the conversation's rows, all fabricated test data.
- *Lesson:* a flake is a finding. Write it down with the conditions it occurred under.

## 9. Measurements

Local production build, fictional demo data, a 20 ms delay on every Supabase request, Chromium. These are simulations, not measurements on a physical phone.

**UI refinement phase** (before it, and after it):

| Measure | Before | After |
|---|---|---|
| Today, first load: time to first byte (phone / desktop) | 167 / 145 ms | 140 / 116 ms |
| Today, Largest Contentful Paint (phone / desktop) | 516 / 488 ms | 480 / 472 ms |
| Layout shift (CLS) | 0 | 0 |
| Switching tabs: first visible response | 57–76 ms | 38–60 ms |
| First visit to a main tab: content shown | 356–399 ms | 45–91 ms |
| Returning to a tab: content shown | 363–399 ms | 48–63 ms, no requests |
| Interaction to Next Paint, worst seen | 16–32 ms | 16–32 ms |
| Supabase requests, first load of Today | 49 | 26 for the page itself; 54–60 including prefetching the other main tabs |
| Transferred on first load of Today (phone) | 32 KB | 52 KB, 78 KB with the prefetched tabs |

**Final refinement phase**: the previous version (`7fbd927`) and the final one, built and measured one after the other with the same script, on the same database. Phone is Chromium at iPhone size.

| Measure | Previous version | Final |
|---|---|---|
| Open a conversation, first time (phone / desktop) | 340 / 336 ms | 340 / 338 ms |
| Open a conversation again | 17–18 ms | 21–25 ms |
| A main tab or side bar place: content shown | 44–89 ms | 42–93 ms |
| Reaction shown after the tap (phone / desktop) | 39 / 35 ms | 37 / 38 ms |
| Supabase requests after a reaction | 21–22 | 2–3 |
| A sent message appears | 35–40 ms | 43 ms |
| Interaction to Next Paint, worst seen | 16 ms | 16–32 ms |
| Supabase requests, first load of Today, prefetching included (phone / desktop) | 54 / 60 | 54 / 60 |
| Transferred on first load of Today (phone / desktop) | 80 / 99 KB | 82 / 123 KB |

The desktop transfer grew by 24 KB: the side-by-side inbox, the right-hand column and the layout code for them. On a wide screen the side bar's Notifications is loaded in the background like the tabs, which keeps it at 42 ms; without that it measured 355 ms. Gatherings, Plans and profiles load on hover or press instead. Not measured: any of this on a physical device, a real mobile network, or production.

Automated tests on the final version: 29 unit tests, 35 database authorisation tests and 50 browser tests pass (2 more are skipped on purpose); the browser suite runs a full member journey in Chromium (desktop) and WebKit (iPhone size) with accessibility checks. One earlier run of the final suite failed in the new sign-out step, because the test left the search page before it had come to life; the test now waits for that, and the next full run passed. A width sweep rendered 18 screens at 16 widths from 320 to 1920 px in both browsers (576 renders): nothing wider than the screen, no page errors. The code live in production passed its whole browser suite against a database with this phase's SQL file applied.

The same run on GitHub's own machines then failed once in that sign-out step on the iPhone size: the test typed a draft before the message box had come to life. The test now types again until the draft is kept; the next runs passed, locally (50 passed, 2 skipped) and on GitHub.

**Invitation links phase** (22 December 2026, local only): 29 unit tests, 43 database tests (8 new, including two simultaneous redemptions of one link on separate connections) and 50 browser tests pass, with 2 skipped on purpose. The browser journey now invites by email, by a copied link for an applicant, and by an open link for someone who never applied, and checks that the new member is a plain member. Two failures were found on the way and fixed: the Invitations page scrolled sideways by 118 px on a phone (a grid column grew to the width of its filter tabs), and a test reused a name across the two browsers' runs. Three later runs failed with timeouts while the laptop was asleep on battery; they are not counted. The code live in production passed its whole browser suite against a database with this phase's SQL file applied, so a rollback of the code needs no database change. Nothing of this phase has been measured on a real device or in production yet.

In production (22 December 2026): after a backup, the phase's SQL file ran in one transaction; a check query found one verified member, the founder, no Affiliates and no loose rights. The code was then merged and deployed. The founder checked the new layouts and the seal on a Mac and on the installed iPhone app, and the new filters in the review room. Speed in production was not measured.

## 10. How it was built

- **Process:** short, written briefs per phase (production setup, private beta, UI refinement), each with explicit constraints and approval gates. Work happens on feature branches with preview deployments; nothing reaches production without the founder's review and approval.
- **AI assistance, honestly:** most of the code was written by AI coding agents (OpenAI Codex for the first version, then Claude Code) working from my briefs. My part: the product concept and scope, the requirements and constraints in each brief, privacy and security decisions, review of the results on my own devices, configuring the production services (Vercel, Supabase, Resend, DNS, keys), and every approval to deploy, merge or open something to the public.
- **Quality gates:** typecheck, unit tests, database tests on a disposable local database only, a production build, and two-browser end-to-end tests with accessibility rules. Test data is always fabricated; real applicant data never enters Git, logs or screenshots.

## 11. Summaries

**One sentence.** Circles is a private, invitation-only membership network I designed and launched, with a live application process and a closed member platform built on Next.js and PostgreSQL row-level security.

**About 50 words.** Circles is a private membership network: people apply on a public site, the founder reviews each application, and accepted members join a closed platform for profiles, connections, posts, messages and gatherings. I led it as founder and product owner, using AI coding agents, with security enforced in the database and tested end to end.

**About 150 words.** Circles is an invitation-only membership network, live at joincircles.vip since December 2026 and accepting real applications. Behind the public site sits a private review room for the founder and a closed member platform: profiles with per-section privacy, connections, a timeline, direct messages, gatherings with private addresses, push notifications on an installed iPhone app, and a verification and Affiliate role system. The stack is Next.js 16, TypeScript, Supabase (PostgreSQL with row-level security, Auth, Realtime, Storage), Resend and Vercel, on free tiers. I acted as founder and product owner: I wrote the briefs and constraints, made the privacy and security decisions, configured production and approved every release, while AI coding agents wrote most of the code. Security is enforced in the database, every staff action is audited, backups are encrypted, and each phase is covered by unit, database and two-browser end-to-end tests.

## 12. For a CV or LinkedIn

**LinkedIn post (draft).** I launched Circles, a private, invitation-only membership network, at joincircles.vip. People apply on the site, every application is reviewed by hand, and accepted members get a closed platform for profiles, connections, posts, messages and gatherings. I built it as founder and product owner with AI coding agents, and focused on doing the unglamorous parts properly: row-level security in PostgreSQL, audited staff actions with one-time codes, encrypted backups, and automated tests in two browsers. Next step: a small private beta.

**CV bullets.**
- Founded and launched Circles, a private membership network with a live application process (Next.js 16, TypeScript, Supabase, Vercel).
- Designed a privacy model with per-section profile audiences and PostgreSQL row-level security, verified by 43 automated database authorisation tests and 50 browser tests.
- Implemented role-based access control separating staff roles, displayed roles and verification, with founder-only audited database functions.
- Directed AI coding agents through written briefs with explicit security constraints and approval gates; reviewed and released every change.
- Ran production on free tiers (€0 monthly hosting), with encrypted backups, monitoring every 15 minutes and transactional email.

## 13. Interview questions and answers

1. **Why did you put authorisation in the database instead of the API?** Because every path (pages, live updates, photos, a future native app) goes through the same rules. If the server has a bug, row-level security still stops a member reading what they shouldn't.
2. **How do staff actions stay accountable?** Staff never touch tables directly. They call `admin.*` functions that check the role in the database, after the server has confirmed a one-time code, and each function writes an audit entry.
3. **How did you use AI, and what did you do yourself?** Agents wrote most of the code from my briefs. I decided what to build and what not to, set the security and privacy constraints, configured production, tested on my own devices and approved every release. I also had to judge when an agent's output was wrong.
4. **What would break first at scale?** Search is plain text on a small directory; beyond a few thousand members it needs indexes and measuring. Free-tier email and hosting limits come before that.
5. **How do you prevent duplicate messages on a bad connection?** Each message carries a client id; the database function is idempotent on sender plus client id, so a retry returns the stored message.
6. **How are backups protected?** They are encrypted with age to a public key. The private key lives offline, so access to the hosting account alone cannot open a backup.
7. **Why is the verified badge separate from roles?** A badge is presentation; a role is permission. Keeping them apart means granting one can never grant the other, and tests prove it.
8. **What did you measure, and what changed?** Navigation time and the request mix. Photo URLs that changed on every render caused 155 signing requests in one session; stable URLs, a router cache and prefetching took returning to a tab from about 0.38 s to about 0.05 s. Later, clearing the whole cache after every tap cost 21–22 requests per reaction; targeted refreshes brought that to 2–3. And once, the slow number was the test tool itself.
9. **How do you make a link that works exactly once?** Store only a keyed hash of a long random token, keep opening the link free of side effects, and redeem it in one transaction that locks the invitation row, so a second attempt waits and then finds it used. A test runs two redemptions at the same moment on two connections and expects exactly one to win.
10. **What isn't finished?** Messages aren't end-to-end encrypted; an independent security test, a paid hosting plan for commercial use, and a real-device test round are prerequisites before outside testers.
11. **What would you do differently?** Define the presentation-versus-permission split and the performance budget at the start, rather than adding them in a later phase.

## 14. Competencies shown

Product ownership and scoping · writing precise requirements for AI agents · relational data modelling · PostgreSQL row-level security and security-definer functions · authentication with multi-factor assurance · privacy by design · web performance measurement · accessible, responsive UI · automated testing at three levels · operating production services within free-tier limits.

## 15. Recommended screenshots

Use only renders with fictional data (from the local test stack), never production records.

- The landing page on a phone and on a desktop.
- One application question and the receipt screen.
- The review room's queue (fictional applications only).
- Today, Network (timeline) and a message thread on a phone.
- Messages side by side, and Today with its right-hand column, on a desktop.
- A profile with the verified badge and the Affiliate section.
- The review room's Recognition card for a fictional member.
- The membership card in full-screen view.

## Keeping this document current

Update this file at the end of each phase: feature states, test counts, measured numbers, costs if a plan changes, and any new engineering challenge. Never add credentials, the review room's address, personal data or unmeasured figures.
