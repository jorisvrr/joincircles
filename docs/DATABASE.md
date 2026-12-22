# Database

Supabase Postgres 17. Migrations are in `supabase/migrations/`, applied in order. **A migration that has been applied to a hosted project is never edited.** Changes go in a new file.

| Migration | What it adds |
|---|---|
| `202612170001_intake.sql`, `…0002_environment.sql` | The private `intake` schema for applications, reachable only by the server role `circles_web`. See [BACKEND.md](BACKEND.md) |
| `202612170003_upkeep.sql` to `…0005_places.sql` | Scheduled tasks, backups’ read-only login, acceptance emails, and the region and country code of a place |
| `202612180001_platform.sql` | The member platform: tables, row-level security, grants, member functions and Realtime |
| `202612180002_admin.sql` | Staff functions in the `admin` schema, access codes, the founder bootstrap, and the photo buckets and their policies |
| `202612210001_beta.sql` | Settings staff can change, resumable onboarding, searching and introductions, announcements, feedback, activity, email records, sign-in and error records, figures, a member’s own export, retention, and backup access |
| `202612220001_marks.sql` | Verification, Affiliate roles and Affiliate profiles, set only by the founder |
| `202612220002_invitations.sql` | Single-use invitation links and their confirmation codes, with the functions that make, end and redeem them |

## Schemas

| Schema | Reached by | Holds |
|---|---|---|
| `public` | Members, through PostgREST (`/rest/v1`), Realtime and Storage, with their own token | Everything a member can see, behind RLS |
| `private` | Nobody directly. It isn't exposed through the API, and only the policies and functions use it | Settings, relationship helpers, rate limits, notification writer, activity per day, onboarding progress |
| `admin` | `circles_web`, from the server | Staff, the audit log, access codes, reserved handles, concierge notes, emails to members, sign-in and error records, staff functions |
| `intake` | `circles_web` | Applications |

**API exposure.** `auto_expose_new_tables` is off. Every grant to `authenticated` is written out at the end of `202612180001_platform.sql`, column by column where a member may write. `anon` has no access to anything. A migration that creates a table or view in `public` first revokes everything from `public`, `anon` and `authenticated` and then grants what is needed: otherwise the platform's default rights (including `TRUNCATE`, which ignores row-level security) come with it. A database test fails if any table or view gives `anon` anything, or `authenticated` more than select, insert, update and delete.

## Tables (public)

| Table | Holds | Members can |
|---|---|---|
| `members` | Status (`invited`, `onboarding`, `active`, `suspended`, `revoked`), membership number, designation, dates, and which version of the members’ notice they were shown | Read their own row |
| `profiles` | Name, handle, headline, company, industry, city, bio, *Currently*, communities, interests, open to, links, photo path, visibility, and one audience per section | Read and update their own row, on the listed columns |
| `people` (view) | The directory: active members the viewer may see, with each section masked for that viewer | Read |
| `member_settings` | Who can message you, notification categories, preview style, push | Read and update their own row |
| `communities`, `interests` | Reference lists from the iOS app | Read |
| `connections` | Requests and accepted connections, one row per pair | Read rows they're part of. Changes go through functions |
| `blocks`, `reports` | Their own blocks and reports | Read their own |
| `posts`, `comments`, `post_reactions`, `saved_posts`, `mentions` | The text-first feed. Replies go one level deep | Write their own. Reading follows the post's audience and blocks |
| `conversations`, `conversation_members`, `messages` | Direct conversations | Read conversations they're in. Sending goes through functions |
| `notifications` | Entries for the Notification Centre: a kind, an actor and a link, never message text | Read, mark read, delete their own |
| `push_subscriptions` | Web Push endpoints | Manage their own |
| `gatherings`, `gathering_details`, `gathering_guests` | Gatherings. The exact place sits in `gathering_details`, which only the host and attending guests read | Host writes. Joining and invitations go through functions |
| `concierge_requests`, `concierge_messages`, `concierge_proposals` | Requests to the human concierge team | Create and read their own. Replies and answers go through functions |
| `plans`, `itinerary_items` | Personal plans | Full control of their own |
| `announcements` | News from the team, for everyone or one group | Read what is meant for them |
| `affiliate_profiles` | An Affiliate's optional section: organisation, services, expertise, places, website, what they offer | Affiliates write their own row. Read by members who can see the person, and only while they are an Affiliate |
| `feedback` | What members tell us, with the screen, device and version. Status, priority and notes are for staff | Add and read their own, without the staff’s part |

## Rules enforced in the database

- **Active members only.** Every member policy requires `members.status = 'active'`. The exceptions are a member's own `members` and `profiles` rows and notifications during onboarding. A suspended or revoked member reads nothing, even with a token that is still valid.
- **Blocking applies everywhere.** It hides people, posts, comments, gathering guest lists and conversations in both directions. Blocking also removes the connection, declines open message requests and withdraws open gathering invitations.
- **Privacy per section.** `private.shows(audience, relation)` masks each section of `people`. Searching a masked column never matches, because the masked value is null.
- **Handles.**
  - Lower case, 1–30 characters, using `a–z 0–9 _ .`, with no period at the start or end and no `..`.
  - Unique, enforced by a unique index.
  - Reserved words live in `admin.reserved_handles`. `joris` is held for membership number 1, which only `admin.bootstrap_founder` assigns.
- **Message requests.** The recipient can't read a request's text until they accept it. A request allows one message. `send_message` is idempotent on `(sender, client_id)`, so a retry never duplicates.
- **Capacity.** `private.seat` locks the gathering row before it counts guests.
- **Rate limits.** `private.throttle` applies per member and per action. For example: posts 30 a day, messages 60 a minute, message requests 10 a day, connection requests 30 a day, reports 20 a day.
- **Staff can't read conversations.** `circles_web` has no grant on `messages`. A report copies the text of a message the reporter could read, at the time they report it.
- **Settings.** `private.settings` holds the switches from [the platform guide](PLATFORM.md#switches). `private.require_feature` stops an action when its part is off, and `private.open_for` closes everything for members under maintenance. Staff can always get in.
- **Access codes.** `admin.access_codes` holds a keyed hash, never a code. One open code per member, for a limited number of days, single use, locked after five wrong tries.
- **Invitation links.** `admin.invitations` holds a keyed hash of each link, never the link. A partial unique index allows one open link per email address and per application, and `redeemed_by` is unique, so a link becomes at most one member. Opening a link (`invitation_view`) only reads. `invitation_verify` locks the row (`for update`), checks the six-digit code from `admin.invitation_claims` (also a keyed hash; 15 minutes, five tries, five codes a day per address and ten addresses a day per link), and `invitation_redeem` creates the member, its profile, settings and onboarding in the same transaction and marks the link used. A second attempt waits for the lock and then finds the link used. Redemption gives an ordinary membership: it never sets a role, a designation other than `member`, or verification.
- **Activity is a count per day:** visits, profiles opened, searches. Never whose profile, what was searched or what was written.
- **Marks are separate from roles.** How someone is shown (`members.designation`: member, founder or affiliate) and whether they're verified (`admin.verifications`) are two independent facts. Neither is staff access: an Affiliate has ordinary member permissions. Members can't write either; only the founder can, through `admin.set_verified` and `admin.set_designation`. The founder can't be unverified or re-designated, and nobody can change their own. `admin.designations` and `admin.verifications` record when, by whom and an optional reason.
- **Audit.** Every staff function that changes something writes to `admin.actions`.

## Functions members call (`/rest/v1/rpc/…`)

| Area | Functions |
|---|---|
| Joining | `onboarding_reached`, `finish_onboarding`, `handle_available`, `platform_settings` |
| Network | `find_people`, `introductions`, `mutual_connections`, `request_connection`, `respond_connection`, `remove_connection`, `block_member`, `unblock_member`, `report` |
| Messaging | `start_conversation`, `send_message`, `respond_request`, `edit_message`, `delete_message`, `mark_read`, `inbox`, `unread_messages` |
| Gatherings | `gathering_places`, `invite_to_gathering`, `join_gathering`, `decline_gathering`, `answer_join_request`, `remove_guest`, `cancel_gathering` |
| Feed | `feed` |
| Concierge (closed) | `concierge_reply`, `cancel_concierge_request`, `respond_proposal` |
| Own data | `export_my_data`, `note_activity` |

## Staff functions (`admin.*`, server only)

| Area | Functions |
|---|---|
| Members and invitations | `members`, `member`, `account_for`, `creatable`, `invitee`, `create_member`, `issue_code`, `revoke_code`, `check_code`, `redeem_code`, `member_email`, `set_status`, `set_role`, `set_verified`, `set_designation`, `describe_member`, `invitations`, `make_invitation`, `renew_invitation`, `revoke_invitation`, `invitation_for`, `invitation_sent` |
| Community | `reports`, `resolve_report`, `remove_content`, `gatherings`, `cancel_gathering`, `announce`, `announcements`, `withdraw_announcement` |
| Feedback and figures | `feedback`, `update_feedback`, `analytics` |
| Platform | `settings`, `change_setting`, `operations`, `history` |
| Concierge | `concierge`, `concierge_request`, `concierge_reply`, `concierge_set_status`, `concierge_propose`, `concierge_withdraw`, `concierge_note` |
| The server itself | `queue_email`, `email_result`, `email_event`, `claim_updates`, `unsent_announcements`, `push_due`, `push_message`, `push_gone`, `note_auth`, `auth_history`, `recoverable`, `count_error`, `vitals`, `expire`, `departed`, `accounts`, `invitation_email_event` |
| Invitation links, for someone not yet signed in | `invitation_view`, `invitation_code`, `invitation_verify`, `invitation_redeem`. Each needs the link's hash, so they work only for whoever holds the link |

**Roles.** Each function checks `admin.staff`:

| Role | Can use |
|---|---|
| `founder`, `admin` | Everything |
| `moderator` | Reports and gatherings |
| `concierge` | Concierge |

`admin.bootstrap_founder(email, name)` isn't granted to the app. It's run once by the database owner (see [Opening it](PLATFORM.md#opening-it-step-by-step)).

## Realtime

`messages`, `conversation_members` and `notifications` are in the `supabase_realtime` publication. Realtime checks each change against the subscriber's select policy.

## Storage

All four buckets are private. Each member uploads only to the folder named after their own user id.

| Bucket | Limits | Who can read |
|---|---|---|
| `avatars` | 5 MB, JPEG, WebP or PNG | Active members |
| `media` | 8 MB, JPEG, WebP or PNG | Whoever can read the post the photo belongs to |
| `chat` | 8 MB, JPEG, WebP or PNG | Whoever can read the message the photo belongs to |
| `feedback` | 8 MB, JPEG, WebP or PNG | The sender, and staff through the server |

Pages show photos through short-lived signed URLs. The browser re-encodes photos to JPEG before uploading, which drops EXIF data, including location.

## What is removed by itself

Once a day `admin.expire()` and the server remove: notifications after 6 months (90 days once read), activity after 400 days, error counts after 90 days, sign-in records, email records and used codes after 12 months, audit entries, closed reports and closed feedback after 24 months, invitations nobody took up after 90 days, used invitation links after 24 months, confirmation codes a day after they run out, and accounts 90 days after their membership was revoked. An account that is erased, by its owner or by the schedule, loses its files first and then everything that hangs on it.

## Backups

Every table is listed in [lib/backup-tables.mjs](../lib/backup-tables.mjs), either as part of the backup or as left out on purpose. A test compares that list with the database, so a new table can’t be forgotten. Passwords aren’t in it, and photos are copied separately: see [Operations](OPERATIONS.md#backups).

## Types

`lib/database.types.ts` is generated by `supabase gen types typescript --local`. Regenerate it after any migration.

## Tests

`npm run test:db` runs `tests/db/authorisation.test.ts` against the local stack only.

- The harness refuses any host other than `127.0.0.1:54322`.
- Each scenario seeds fabricated members (a founder, active members, an invited one and a suspended one), acts as each of them with their JWT claims, and rolls everything back.
