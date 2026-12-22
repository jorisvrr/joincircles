# The member platform

Members use Circles at [joincircles.vip/app](https://joincircles.vip/app): the same site, Vercel project, Supabase project and database as the public pages and the applications. It installs on a phone as an app. It is closed until the founder opens it, and it is always by invitation.

[Readiness](READINESS.md) · [Beta test plan](BETA_TEST_PLAN.md) · [Database](DATABASE.md) · [Operations](OPERATIONS.md)

## How it fits together

| Part | Where | Who |
|---|---|---|
| Public site, application, applicant notice | `/`, `/apply`, `/privacy` | Everyone |
| Member platform, members’ notice | `/app/…`, `/app/privacy` | Members with an active membership |
| Review room | a private address | Staff, with a password and a one-time code |

- **Members read and write with their own token.** Row-level security in the database decides what each of them gets, for pages, live updates and photos alike. A native app can use the same rules.
- **Staff work through functions in `admin`,** called by the server after Supabase has confirmed who they are and a one-time code was used. There is no function that returns a conversation.
- **The secret key** (`SUPABASE_SECRET_KEY`) is used on the server only, for accounts and files. It has no access to the platform’s tables.
- **Sessions** are HttpOnly cookies for `/app` only. The browser gets a short-lived token for live updates, never the refresh token.

## From application to member

1. **Applied, Under review, Waitlisted, Approved, Declined** describe an application. They live in `intake` and give no access.
2. Approving offers a choice: **access later** (sends the acceptance), **invite now**, or **no email**.
3. **Invited**: the review room makes a personal invitation link, `joincircles.vip/invite/…`, and either emails it or copies it for you to send yourself (Instagram, WhatsApp, Messages). See [Invitation links](#invitation-links). Accounts invited with a code before links existed keep using their code at `/app/join`.
4. **Setting up**: the person has chosen a password and is completing their profile. They can stop and continue on any device. Nobody sees them yet.
5. **Active**: the profile is finished. **Suspended** and **Revoked** take effect on the next request, also for a session that is already open. A revoked account is erased after 90 days.

Why someone applied, their phone number, referral details and the review notes never leave the application.

## Switches

Under **Platform** in the review room. The database checks them on every action, so a switch works at once and can’t be bypassed from a browser.

| Switch | Off means |
|---|---|
| Private beta | The “Beta” mark and the early-access wording disappear. This is the whole step from beta to an ordinary network |
| Member access | Only the team can use `/app` |
| Invitations | No new invitations. Open links and codes wait, and say so |
| Membership applications | The public form is closed |
| Maintenance (on) | Members see “We’ll be right back” |
| Posts, Finding members, Messages, Gatherings | That part rests, and nothing in it is lost |
| Concierge | “Available soon.” The code is complete and stays closed until this is on |
| Short survey | The three extra questions under Give feedback are hidden |

`PLATFORM` in Vercel is the master switch. Without `live` in production there is no platform at all, whatever the database says.

## Opening it, step by step

Only the founder does this, and only after the backup shows **Last backup** in the review room. Merge in this order: the visits fix, then the city field (after its SQL file), then the platform. Steps 1 to 4 change nothing for visitors or applicants.

1. **Database.** In Supabase’s SQL Editor run these files, each once and in this order. Each is one transaction: if it fails, nothing of it stays.
   1. `202612170005_places.sql` (skip it if the city field is already live)
   2. `202612180001_platform.sql`
   3. `202612180002_admin.sql`
   4. `202612210001_beta.sql`
2. **Make yourself the founder.** In the SQL Editor, with the email address you use for the review room:
   ```sql
   select admin.bootstrap_founder('your@email', 'Your Name');
   ```
   It answers `@joris`. Nothing else can give out that name or role. You sign in at `/app` with the same password as the review room.
3. **Supabase → Authentication.** Turn off *Allow new users to sign up*. Keep Email on and set the minimum password length to 10. Set the Site URL to `https://joincircles.vip/app`.
4. **Supabase → Integrations → Data API.** Turn it on, with `public` as the only exposed schema.
5. **Vercel → Environment Variables,** Production only:
   - `SUPABASE_SECRET_KEY`: Supabase → API Keys → a new secret key (`sb_secret_…`)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` from `npx web-push generate-vapid-keys`, and `VAPID_SUBJECT` as `mailto:` with your contact address
   - `PLATFORM` = `live`
6. **Merge and deploy,** then sign in at `/app` and look around. Members can’t exist yet, because nobody has been invited.
7. **Invite yourself** with a second email address (Invitations → Invite someone directly), go through it on your phone, and mark that account as a **Test account** so it stays out of the figures.
8. **Before the first outside tester:** move Vercel to a plan that allows commercial use, and check the points marked *before testers* in [Readiness](READINESS.md).

## Update: verification, Affiliates and the refinement (`claude/refine`)

**Done on 22 December 2026** (check: 1, 1, 0, 0; merged as pull request #11). The steps stay here as a record and for the way back.

The code needs one new SQL file, and the file must come first: the new code reads what it adds, while the code live today works with or without it. Nothing in it changes or removes existing records. It adds two founder-only tables and one table for Affiliate profiles, adds a `verified` column to the member directory, and marks the founder (and only the founder) as verified. Nobody becomes an Affiliate.

1. **Backup.** The review room shows **Last backup** within the last day.
2. **Database.** Supabase → **SQL Editor → New query**. Paste the whole of [202612220001_marks.sql](../supabase/migrations/202612220001_marks.sql) and press **Run**. It is one transaction: it either applies completely or not at all. Run it once.
3. **Check.** In a new query:
   ```sql
   select (select count(*) from admin.verifications) as verified,
          (select count(*) from admin.verifications v join public.members m on m.id = v.member_id
            where m.designation = 'founder') as founder_verified,
          (select count(*) from public.members where designation = 'affiliate') as affiliates;
   ```
   Expect `1`, `1`, `0`.
4. **Merge and deploy** the pull request. Then sign in at `/app` on the Mac and the phone: the seal shows beside your name, Messages opens side by side on a wide screen, and the review room's member list has the Role and Verification filters.

**Going back from this update**, least drastic first:

| What happened | Do this |
|---|---|
| The new version misbehaves | Vercel → Deployments → the previous production deployment → **Instant Rollback**. Leave the database as it is: the previous version works with it (its whole browser suite passed against a database with this file applied). |
| A verification or role was given by mistake | Review room → the member → withdraw it. Each change is recorded. |
| The feature must leave the database entirely | Only after the Instant Rollback, run [the undo script](../supabase/rollback/202612220001_marks_down.sql) in the SQL Editor. It removes verifications, Affiliate roles and Affiliate profiles for good, keeps the audit history, and is one transaction. Download a backup first. |

## Invitation links

A link is the whole invitation. Whoever opens it sees a Circles welcome, confirms an email address with a six-digit code, chooses a password and is a member at once: they complete their profile, see their membership card and enter. Nobody has to approve anything afterwards.

- **Made in the review room** under Invitations: for approved applicants (their profile starts from the application, and only their own address can accept), or directly for anyone, with or without a name and address. Tick **Email the invitation** to have Circles send it; leave it unticked and the link is copied to your clipboard, with a Share button on a phone.
- **One account per link.** The link holds 256 random bits. The database stores only a keyed hash of it, so a database copy can't be turned into working links. Each link is accepted exactly once, also when two people try at the same moment: the database locks the invitation while it checks and redeems it.
- **Opening it changes nothing.** Previews in Instagram, WhatsApp or a mail scanner only see the welcome screen. The link is used up only when someone confirms an address and creates the account.
- **A link without an address** goes to the first person who confirms one. A link with an address shows only a masked form of it (a•••e@example.com) until the code from that inbox is entered.
- **Limits:** a code works for 15 minutes and five tries. One invitation sends at most five codes a day to one address, and to ten addresses a day in all. The server also limits attempts per network address and per email address.
- **Ends:** after 7 days unless you choose 1, 3, 14 or 30. **Withdraw** ends it at once; **New link** ends the old one and makes another; **Email again** sends the invitation again with a new link, and the old one stops working. An expired, withdrawn or used link shows its own screen.
- **What it gives:** an ordinary membership. Founder, team roles, Affiliate and verification are never part of an invitation.

The list shows each link's status (Pending, Redeemed, Expired, Revoked), who it is for, its group, how it was sent, when it was made and by whom, when it ends or was used, and the member it became.

## Update: invitation links (`claude/invite-links`)

**Not done yet.** Like the previous update, the SQL file comes first. The new code needs it; the code live today keeps working with it (see below). It adds two tables, `admin.invitations` and `admin.invitation_claims`, and functions. It changes no existing record and creates no invitation.

1. **Backup.** The review room shows **Last backup** within the last day.
2. **Database.** Supabase → **SQL Editor → New query**. Paste the whole of [202612220002_invitations.sql](../supabase/migrations/202612220002_invitations.sql) and press **Run**. It is one transaction. Run it once.
3. **Check.** In a new query:
   ```sql
   select (select count(*) from admin.invitations) as links,
          (select count(*) from admin.invitation_claims) as codes,
          to_regprocedure('admin.invitation_redeem(text,text,text,uuid,text)') is not null as ready;
   ```
   Expect `0`, `0`, `true`.
4. **Merge and deploy** the pull request. Then, in the review room under Invitations, make a link for a second address of your own, open it on the phone, and go through it. Mark that account as a **Test account**.

**Going back from this update**, least drastic first:

| What happened | Do this |
|---|---|
| A link went to the wrong person | Withdraw it, or suspend the membership it became. Each step is recorded |
| The new version misbehaves | Vercel → Deployments → the previous production deployment → **Instant Rollback**. Leave the database as it is: the previous version works with it (its whole browser suite passed against a database with this file applied) |
| The feature must leave the database entirely | After the Instant Rollback, download a backup and run [the undo script](../supabase/rollback/202612220002_invitations_down.sql). Members who joined by a link stay members; only the links and codes go |

## Going back

| What happened | Do this |
|---|---|
| Something is wrong inside `/app` | Review room → Platform → **Maintenance** on. Works at once |
| One part misbehaves | Turn that part off under Platform |
| The platform has to disappear | Clear `PLATFORM` in Vercel and redeploy. The site, the form and the review room keep working |
| A deployment broke something | Vercel → Deployments → the previous one → **Instant Rollback** |
| Data was lost or damaged | [Restore a backup](OPERATIONS.md#backups) into a new project |

The migrations only add things, and the earlier version of the site works with the new database. So never remove tables to go back. A mistake in a migration is put right with a new migration.

## Things to know

- Turning off someone’s sessions stops the site at once. A token already handed to a browser for live updates runs out within an hour. It gives a suspended or revoked member nothing, because the database checks the membership each time.
- Changing `RATE_SECRET` makes open invitation links and codes invalid. Make new ones.
- Messages are encrypted in transit and at rest, not end-to-end.
- Times of gatherings and plans are Amsterdam time. Times in conversations follow the reader’s device.
