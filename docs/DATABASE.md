# Database

Supabase Postgres 17. Migrations are in `supabase/migrations/`, applied in order. **A migration that has been applied to a hosted project is never edited.** Changes go in a new file.

| Migration | What it adds |
|---|---|
| `202612170001_intake.sql`, `…0002_environment.sql` | The private `intake` schema for applications, reachable only by the server role `circles_web`. See [BACKEND.md](BACKEND.md) |
| `202612180001_platform.sql` | The member platform: tables, row-level security, grants, member functions and Realtime |
| `202612180002_admin.sql` | Staff functions in the `admin` schema, the founder bootstrap, and the photo buckets and their policies |

## Schemas

| Schema | Reached by | Holds |
|---|---|---|
| `public` | Members, through PostgREST (`/rest/v1`), Realtime and Storage, with their own token | Everything a member can see, behind RLS |
| `private` | Nobody directly. It isn't exposed through the API, and only the policies and functions use it | Relationship helpers, rate limits, notification writer |
| `admin` | `circles_web`, from the server | Staff, the audit log, invitations, reserved handles, concierge notes, staff functions |
| `intake` | `circles_web` | Applications |

**API exposure.** `auto_expose_new_tables` is off. Every grant to `authenticated` is written out at the end of `202612180001_platform.sql`, column by column where a member may write. `anon` has no access to anything.

## Tables (public)

| Table | Holds | Members can |
|---|---|---|
| `members` | Status (`invited`, `onboarding`, `active`, `suspended`, `revoked`), membership number, designation, dates | Read their own row |
| `profiles` | Name, handle, headline, company, industry, city, bio, *Currently*, communities, interests, open to, links, photo path, visibility, and one audience per section | Read and update their own row, on the listed columns |
| `people` (view) | The directory: active members the viewer may see, with each section masked for that viewer | Read |
| `member_settings` | Who can message you, notification categories, preview style, push | Read and update their own row |
| `communities`, `interests` | Reference lists from the iOS app | Read |
| `connections` | Requests and accepted connections, one row per pair | Read rows they're part of. Changes go through functions |
| `blocks`, `reports` | Their own blocks and reports | Read their own |
| `posts`, `comments`, `post_reactions`, `mentions` | The text-first feed | Write their own. Reading follows the post's audience and blocks |
| `conversations`, `conversation_members`, `messages` | Direct conversations | Read conversations they're in. Sending goes through functions |
| `notifications` | Entries for the Notification Centre: a kind, an actor and a link, never message text | Read, mark read, delete their own |
| `push_subscriptions` | Web Push endpoints | Manage their own |
| `gatherings`, `gathering_details`, `gathering_guests` | Gatherings. The exact place sits in `gathering_details`, which only the host and attending guests read | Host writes. Joining and invitations go through functions |
| `concierge_requests`, `concierge_messages`, `concierge_proposals` | Requests to the human concierge team | Create and read their own. Replies and answers go through functions |
| `plans`, `itinerary_items` | Personal plans | Full control of their own |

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
- **Audit.** Every staff function that changes something writes to `admin.actions`.

## Functions members call (`/rest/v1/rpc/…`)

| Area | Functions |
|---|---|
| Joining | `activate`, `complete_profile`, `handle_available` |
| Network | `request_connection`, `respond_connection`, `remove_connection`, `block_member`, `unblock_member`, `report` |
| Messaging | `start_conversation`, `send_message`, `respond_request`, `edit_message`, `delete_message`, `mark_read`, `inbox`, `unread_messages` |
| Gatherings | `gathering_places`, `invite_to_gathering`, `join_gathering`, `decline_gathering`, `answer_join_request`, `remove_guest`, `cancel_gathering` |
| Concierge | `concierge_reply`, `cancel_concierge_request`, `respond_proposal` |

## Staff functions (`admin.*`, server only)

`whoami`, `overview`, `members`, `member`, `invitation_for`, `invitable`, `record_invitation`, `revoke_invitation`, `set_status`, `reports`, `resolve_report`, `remove_content`, `gatherings`, `cancel_gathering`, `concierge`, `concierge_request`, `concierge_reply`, `concierge_set_status`, `concierge_propose`, `concierge_withdraw`, `concierge_note`, `history`.

**Roles.** Each function checks `admin.staff`:

| Role | Can use |
|---|---|
| `founder`, `admin` | Everything |
| `moderator` | Reports and gatherings |
| `concierge` | Concierge |

`admin.bootstrap_founder(email)` isn't granted to the app. It's run once by the database owner (see [AUTHENTICATION.md](AUTHENTICATION.md)).

## Realtime

`messages`, `conversation_members` and `notifications` are in the `supabase_realtime` publication. Realtime checks each change against the subscriber's select policy.

## Storage

Both buckets are private. Each member uploads only to the folder named after their own user id.

| Bucket | Limits | Who can read |
|---|---|---|
| `avatars` | 5 MB, JPEG, WebP or PNG | Active members |
| `media` | 8 MB, JPEG, WebP or PNG | Whoever can read the post the photo belongs to |

Pages show photos through short-lived signed URLs. The browser re-encodes photos to JPEG before uploading, which drops EXIF data, including location.

## Types

`lib/database.types.ts` is generated by `supabase gen types typescript --local`. Regenerate it after any migration.

## Tests

`npm run test:db` runs `tests/db/authorisation.test.ts` against the local stack only.

- The harness refuses any host other than `127.0.0.1:54322`.
- Each scenario seeds fabricated members (a founder, active members, an invited one and a suspended one), acts as each of them with their JWT claims, and rolls everything back.
