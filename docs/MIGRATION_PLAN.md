# Migration plan: from the iOS prototype to a shared, multi-member platform

Written 17 December 2026 on branch `claude/platform`. It covers what exists, what it becomes, the order it is built in, and how each part is accepted. Each feature's status is tracked in [FEATURE_MATRIX.md](FEATURE_MATRIX.md).

## 1. What exists today

| Project | State | Checked on 17 December 2026 |
|---|---|---|
| **iOS prototype** (`../concierge`, read-only reference) | SwiftUI and SwiftData, 190 Swift files, about 37,700 lines. Single-device: other members are fictional sample profiles. Sign-in uses a local email plus an 8-digit access code and Face ID. No server. | `xcodebuild` for the generic iOS Simulator: **BUILD SUCCEEDED** (24 warnings). The UI tests weren't re-run, so they don't disturb the simulator used by another session. The project's own notes report 183 of 184 tests passing on 16 December. |
| **Website** (this repo, `main` at `95d9f37`, live at joincircles.vip) | Next.js 16 landing page, a closed application form, and a founder review room. Data goes through a private `intake` Postgres schema that only the server role `circles_web` can reach, and admins sign in with Supabase Auth. | typecheck, `npm test` (4/4), build, and the end-to-end suite on Chromium and WebKit (10/10) all passed at the merge. |

The iOS app is the product and visual reference. Its rules are carried over, not its storage:

- Handles: format, case-insensitive uniqueness, reserved words, and `@joris` held for membership 000001.
- Profile sections, each with its own audience.
- Messaging eligibility: connections write directly; other members can send one request, whose text stays hidden until it's accepted.
- Blocking that applies everywhere.
- Gathering visibility and approval.
- Concierge categories.
- Plan kinds and statuses.
- Notification categories, with general previews by default.
- No likes, counts or rankings.

Its local access-code sign-in is **not** carried over.

## 2. Target architecture

**One Next.js repository, two hosts, one Supabase project per environment.**

| Surface | Host and path | Who |
|---|---|---|
| Landing, application, privacy | `joincircles.vip/`, `/apply`, `/privacy` | Everyone |
| Founder dashboard | `joincircles.vip/admin` | Staff, with a verified Supabase identity and a row in `admin.staff` |
| Member platform (PWA) | `app.joincircles.vip/today`, `/network`, `/concierge`, `/plans`, `/search`, `/messages`, `/account`, … | Active members |

- **Same paths on both hosts.** The platform's routes are ordinary top-level routes such as `/today`, so preview deployments and local development serve everything from one host.
- **The proxy redirects only when configured.** `proxy.ts` moves requests between hosts only when `PLATFORM_HOST` is set: platform paths go to the app host, and public pages go back to the site. Until the app subdomain has DNS, which needs the founder's approval, nothing redirects.
- **The platform has its own gate.** It refuses to serve members in production unless `PLATFORM=live`. This is separate from the application intake gate, and both stay closed.

**Data.** The member platform lives in Supabase Postgres, in the `public` schema. Every table has row-level security keyed on `auth.uid()`. It is reached through PostgREST, Realtime and Storage, with each member's own token, so the native iOS app can later use the same API and the same rules.

- Anything that needs more than one row's rule goes through `security definer` functions with fixed `search_path`. That covers requests, invitations, capacity, notifications and status changes.
- The tables are not opened to the API by default (`auto_expose_new_tables: false`). Each grant is written down.

**Applications** stay in the private `intake` schema, which only the server reaches.

- Approving an application stays separate from inviting the person.
- Inviting creates an auth user through the Auth admin API, which is server-only and uses the secret key. It writes an `invited` row in `members` and returns a single-use activation link.
- The founder sends the link. Supabase's built-in email only delivers to the project's own team, so the link isn't emailed automatically until a custom SMTP sender is approved.

**Sessions.** Supabase Auth with email and password.

- Session cookies are **HttpOnly** and refreshed by the proxy.
- The browser never holds a refresh token. Realtime gets a short-lived access token from `/api/session`.

**Admin.** The dashboard runs server-side as `circles_web` through functions in an `admin` schema. Each function checks a transaction-local identity that the server sets only after Supabase Auth has verified the user, plus a row in `admin.staff`.

- Staff have no read path to private messages.
- A report can include the reported message's text, copied when the member reports it.
- Every admin action writes a row to `admin.actions`.

## 3. Migration matrix

Complexity: S (a day or less), M (a few days), L (a week or more).

| Feature | Current implementation (iOS) | Target implementation (web and shared backend) | Tables and services | Cx | Depends on | Acceptance criteria |
|---|---|---|---|---|---|---|
| Application | iOS form stored on the device; website form stored in `intake.applications` | Keep the website form and `intake`. iOS later posts to the same endpoint | `intake.*`, Next route | S | – | An application is stored once, idempotently. Intake stays closed in production |
| Review | Simulated on iOS; review room on the website | Review room adds *Invite*, *Resend*, *Revoke invitation* | `intake.history`, `admin.actions` | S | Application | Approving doesn't invite. Inviting is a separate, audited action |
| Invitation and activation | Local membership number | `admin.invite()` plus the Auth admin `generateLink(invite)`. The link verifies the email, and the member then sets a password and accepts the terms | `members`, `admin.invitations`, Supabase Auth | M | Review | The link works once and expires. Only the invited email activates. The member is `onboarding` until their profile is complete |
| Sign-in, sign-out, recovery | Local email, 8-digit code, Face ID | Supabase email and password. PKCE recovery link. HttpOnly cookies refreshed in the proxy | Supabase Auth | M | Activation | Wrong passwords are refused without revealing whether an account exists. Recovery works through the mail catcher. Sign-out clears the session |
| Account deletion | Local reset | Re-enter the password, then delete the Auth user. The cascade removes the member, profile, posts, comments, messages and uploads | all `member_id` foreign keys, Storage | M | Auth | Nothing that belonged to the member is left. Their applications are retained separately under the intake rules |
| Suspension and revocation | – | `members.status`. Every policy requires `active`. Revocation also bans the Auth user | `members`, `admin.actions` | S | Auth | A suspended member reads nothing, even with a valid token |
| Handles | `MemberHandle`, local uniqueness | Check constraint, unique lower-case index, reserved table. `@joris` is held for membership number 1 | `profiles.handle`, `admin.reserved_handles` | S | Profiles | Taken in any case is refused. Reserved names are refused. `@joris` is refused for anyone but member 1 |
| Profiles and privacy | `MemberProfile` with per-section `ProfileAudience` | `profiles` table, readable only by its owner. `people` view masks each section by relationship and hides blocked members and members whose visibility is `only_me` | `profiles`, `people` view, `communities`, `interests` | M | Members | A hidden section is null for that viewer. Search never matches a hidden section |
| Media | PhotosPicker, re-encoded to JPEG, metadata dropped | Client re-encodes to JPEG at most 1,600 px, which drops EXIF. Private buckets. Signed URLs | Storage `avatars`, `posts`; `media` | M | Profiles | Only the owner writes to their folder. Only active members read. Size and type limits |
| Directory and search | Alphabetical, reasons, no scores | `people` view with filters for name, handle, headline, industry, communities and interests. Alphabetical | `people` | M | Profiles | Results respect privacy and blocks. No ranking |
| Connections | Simulated | `request_connection`, `respond_connection`, `remove_connection` | `connections` | S | Profiles | A blocked member can't request. One open request per pair |
| Blocking and reporting | Local | `block`, `unblock`, `report` | `blocks`, `reports` | S | Profiles | Blocking hides the person everywhere: people, posts, comments and messages |
| Feed, posts, comments, reactions, mentions | Text-first activity on the device | Chronological `posts`, audience members or connections. Comments. Reactions that only the author sees. `@handle` mentions that notify | `posts`, `comments`, `post_reactions`, `mentions` | M | Connections | No counts anywhere. Edit and delete your own |
| Messaging | Threads with requests, the 4,000-character cap, reactions | `start_conversation`, `send_message` (idempotent `client_id`), read state, Realtime postgres_changes, pagination, retry | `conversations`, `conversation_members`, `messages` | L | Connections, blocks | A message arrives live in a second browser. A request's text stays hidden until accepted. Staff can't read it |
| Gatherings | Local drafts and publish, simulated guests | Visibility, approval, capacity, invitations, requests, cancellation, `.ics` export. The address is in `gathering_details` and only confirmed guests see it | `gatherings`, `gathering_guests`, `gathering_details` | L | Connections | Capacity can't be exceeded under concurrency. The address is never sent to others |
| Concierge | Local engine and simulated providers | Human-operated requests with statuses, messages, proposals (accept or decline) and internal notes that are staff-only | `concierge_requests`, `concierge_messages`, `concierge_proposals`, `admin.concierge_notes` | M | Members | A member sees only their own requests. Notes never reach the member |
| Plans | Local plans and itinerary | `plans` and `itinerary_items`, plus attending gatherings and confirmed proposals | `plans`, `itinerary_items` | M | Concierge, gatherings | An accepted proposal creates a plan |
| Notifications | Local entries; a dot, never a count | `notifications` written by functions. Realtime. Categories and preview preference | `notifications`, `member_settings` | M | All of the above | General previews by default. Read and delete |
| Web Push | – | VAPID Web Push from the server, with general text only | `push_subscriptions` | M | Notifications | Works when installed on an iPhone home screen (iOS 16.4 or later). Needs a VAPID key pair, which is free |
| Founder dashboard | Review room | Members, invitations, suspend and revoke, reports and moderation, gatherings, concierge queue, aggregate counts | `admin.*` functions | L | All | Every action is audited. No conversation browsing |
| PWA | – | Manifest, icons, standalone shell, safe areas, an offline page. The service worker caches only the public shell | `app/manifest.ts`, `public/sw.js` | S | Shell | Installs. Works offline without leaking member data |

## 4. Order of work

1. **Phase 0.** This plan, the branch, the local Supabase stack. The CLI runs in Colima, which is free and local.
2. **Phase 1.** The schema, RLS, grants, types, and database authorisation tests that run as different users against the local stack.
3. **Phase 2.** Invitation, activation, sign-in, recovery, handles, profile completion, suspension and deletion.
4. **Phase 3.** The PWA shell, built from the iOS tab structure (Today, Concierge, Plans, Network, Search), with Account and Messages from the headers.
5. **Phases 4 to 7.** The network, messaging, gatherings, concierge and plans.
6. **Phase 8.** Dashboard expansion. **Phase 9.** Notifications and Web Push.
7. **Phases 10 and 11.** The security audit and the multi-account end-to-end tests on Chromium and WebKit.

## 5. Environments

| Environment | Database | Data | Who sets it up |
|---|---|---|---|
| Local and test | `supabase start` (Docker in Colima), reset with every test run | Fabricated only, created by the tests | Here |
| Preview | A second free Supabase project, linked to Vercel Preview | Fabricated only | Founder, with approval |
| Production | The Supabase project in Frankfurt (eu-central-1) | Real | Founder, with approval. Opening it needs explicit approval |

Test data is never copied between environments. The intake `deployment` label refuses writes from the wrong environment, and the platform checks the same label.

## 6. What needs the founder

- A DNS record and a Vercel domain for `app.joincircles.vip`.
- The Supabase projects, and their secret keys in Vercel.
- A custom SMTP sender, if invitations and password resets should be emailed automatically.
- The VAPID keys for Web Push.
- Approval to open membership.

None of these are done from here.
