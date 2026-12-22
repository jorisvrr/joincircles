# Founder operations

## Using the review room

1. Open the review room from your bookmark: joincircles.vip/ followed by the value of `REVIEW_PATH` in Vercel. Sign in with your email, password and a one-time code from your authenticator app. The first time, the page shows a QR code to set that app up. The address is not linked anywhere and is excluded from search engines; access depends on the sign-in and the allowlist, not on the address. Don’t share it all the same, and to change it, set a new value and redeploy.
2. **Applications** lists every application, newest first. The lines under the title say whether the form is open, when the last backup was made, and what needs attention or which settings are missing. The tabs across the top filter by status and show counts. Search by name or email, or by city or country, and narrow by industry, role or source; press **Filter**. **Interests** shows how often each benefit was chosen within the current filter.
3. Select a row to read the full application. The **Private review** panel sets the status and adds a private note; **Save review** records both in the history underneath. **Approved is the only status that sends something:** the button then reads **Approve and send email**, and the acceptance goes out once the approval is saved. It tells the applicant when access opens (`LAUNCH_TIMEFRAME`); it creates no account. **Emails to the applicant** shows for each email whether it was sent, delivered, delayed or refused. **Send now** sends one that didn’t go out. **Send again** asks for a second press, because it really sends another.
4. **Export CSV** downloads the applications matching the current filters (in batches of 150 when there are more). Notes are never exported.
5. **Delete application** (at the bottom of the detail page) erases the application and its history permanently: type DELETE, press **Delete permanently**, then **Confirm permanent deletion**.
6. **Activity** is the audit log: sign-ins, refused attempts, and every application opened, reviewed, exported or deleted, with who and when. It can’t be changed from the website and is kept for 12 months.
7. **Sign out** when done. You are signed out after 30 minutes without activity and after an hour in any case.

Approving someone twice, or approving again after another status, never sends a second acceptance. People who were approved before this email existed don’t get it by themselves either; open them and press **Send now**.

## The member platform

These sections appear once the [platform](PLATFORM.md) is open.

| Section | What you do there |
| --- | --- |
| Members | Find someone, see their status and history, put them in a group, mark a test account, give a role, suspend, revoke or restore |
| Invitations | Every invitation link and its status (Pending, Redeemed, Expired, Revoked), and who is still setting up. Make a link for approved applicants or for anyone, withdraw one, make a new one or email it again |
| Community | Reports, gatherings and announcements. Reported content can be taken down |
| Concierge | Rests until you turn Concierge on |
| Feedback | What members tell you. Give it a status, a priority and a private note |
| Figures | Totals about use, for a period and with or without one group. Never what someone wrote |
| Platform | The [switches](PLATFORM.md#switches) |
| Security | Checks, backup, emails that didn’t arrive, errors, sign-ins and the log |

- **Inviting from an application:** open it, choose Approved and then what should happen: access later, invite now, or no email. For someone approved earlier, use **Invitation** on the same page.
- **Inviting someone on Instagram:** Invitations → Invite someone directly. Leave everything empty and **Email the invitation** unticked, press **Create & copy link**, and paste it into the message. Whoever confirms an email address with it first becomes the member. Add their address if only they should be able to accept it.
- **A link didn’t arrive, ran out or went to the wrong place:** **New link** (or **Email again**) makes a fresh one, and the old one stops working at once. **Withdraw** ends it without a new one.
- **Someone invited with a code, before links existed:** their code still works at `/app/join`; send a new one from Invitations if it ran out.
- **Suspend** for a pause, **revoke** to end a membership. Both work immediately. A revoked account is erased after 90 days; until then you can restore it.
- **Test accounts** are left out of the figures. Mark your own second account as one.
- **You can’t read conversations.** When a member reports a message, the report holds a copy of that message only.
- **A member asks for their data or wants to leave:** they do both themselves under Account. If they can’t sign in, use **Forgot password** first.

## Reports and moderation

Members agree to the [house rules](../app/app/rules/page.tsx) when they join. While a report is open you get an alert once a day.

1. **Within a day,** open **Community → Reports**. A report shows what was reported, why, and for a message a copy of that one message. That is all you get to see: never ask a member for more of a conversation than they choose to show you.
2. **Mark it as Reviewing** so another staff member knows you have it.
3. **Decide,** smallest step that is enough:

   | What happened | What you do |
   | --- | --- |
   | Not against the rules | **Dismiss**, with a short note |
   | A first, small slip (a pitch, a sharp remark) | Write to the member yourself, kindly, then **Actioned** |
   | Something that shouldn’t stay | **Remove** the post, reply or message, then write to the member |
   | Repeated, or harassment of one person | **Suspend** under Members, with a note. Talk before restoring |
   | Threats, hate, sexual content, fraud, a fake identity | **Revoke** at once |

4. **Write the note** as if the member will read it one day: what happened and what you decided. No opinions about the person.
5. **The reporter** isn’t told the outcome automatically. Thank them briefly if they wrote to you. Never tell anyone who reported.
6. **Danger or a crime:** if someone is at risk, call the emergency number first (112). Keep the report, don’t delete anything, and ask for advice before acting further.
7. **A member disagrees:** someone other than the one who decided looks again, within a week.

Look at **Community → Reports** filtered on everything once a month: the same name in several reports is a reason to talk, even if each one was small.

## Authorise a reviewer

Create an individual user through Supabase Auth as an operator, with signup disabled. Use a unique random password and a private delivery channel. Copy the Auth UUID. In an owner psql session, bind the value when prompted.

```sql
\prompt 'Auth user UUID ' reviewer_id
insert into intake.admins(user_id) values (:'reviewer_id'::uuid);
```

They open the review room on the correct environment and set up their authenticator app at the first sign-in. Do that together, directly after creating the account: until the app is set up, the password is the only protection. Check an unlisted identity cannot enter. To revoke access, run the following separately and disable the Auth user and their sessions. Preserve historical reviewer identifiers as required for the retained records.

```sql
\prompt 'UUID to revoke ' reviewer_id
delete from intake.admins where user_id=:'reviewer_id'::uuid;
```

**Lost authenticator.** Make sure it is really them, by phone or in person. Then run this as the owner; the next sign-in shows a new QR code. Change the password as well if the device was stolen.

```sql
delete from auth.mfa_factors
where user_id=(select id from auth.users where email='REVIEWER_EMAIL');
delete from auth.sessions
where user_id=(select id from auth.users where email='REVIEWER_EMAIL');
```

Keep the Supabase, Vercel, GitHub, Resend and Namecheap accounts protected with MFA too: whoever controls those doesn’t need the review room. For password recovery use the project administrator's verified recovery process. Never send credentials in issues.

## Review a queue

1. Use the status tabs, name/email search, city/country, role, industry and referral source. Select Filter. The total and interest counts reflect the active filters. Applicants may choose multiple interests. Counts are descriptive.
2. Open the complete response. Treat links as untrusted text. Keep notes concise, factual and limited to the decision. Avoid sensitive details or irrelevant characteristics.
3. Save a private note, a status change or both. Received is automatic. Under review, Waitlisted, Approved and Declined require a person. A conflict means another reviewer changed the record. Reopen it before retrying.
4. Contact the person separately for membership matters only. A review sends nothing, except on approval, where you choose what goes out. Only an invitation makes an account. Respect the separate news preference. Do not send marketing until consent handling and unsubscribe procedures are approved.
5. Sign out and close the tab on shared devices. Look at **Activity** now and then for refused sign-ins you don’t recognise. “Source” is a scrambled code that is the same for attempts from the same address.

## Export and privacy requests

- Apply the filters first, then export CSV in batches of 150. Keep the queue stable during multi-file exports and check UUIDs and totals. Treat every export as private. Store encrypted with limited access and delete when its specific purpose ends. Never commit or attach exports to a public issue.
- Monitor the privacy inbox. Log receipt date and request type securely. Verify identity proportionately using the existing contact channel. Avoid collecting identity documents routinely. Respond normally within one month. Escalate complex requests or legal exceptions promptly.
- For access, isolate the person's records and review notes and third-party information before disclosure. The full queue CSV is unsuitable for a data access response. For corrections or consent withdrawal, a database operator should update only verified fields by UUID in a transaction, also updating updated_at. Reconcile any downstream lists. Preserve a minimal private change record when lawful.
- For deletion, find the correct UUID, open the detail page, expand Delete application, type DELETE and confirm. This erases the live application and its review history permanently. Check search, remove exports and keep the reference and date of an erasure for 30 days, so you can repeat it if a backup is restored in that time. Handle any separate future membership records according to their own policy.
- Applications are deleted automatically three days before they are 12 months old, with their notes and email records. The detail page shows the date. **Activity** notes how many, not whose. Delete sooner by hand when an application is no longer needed. Accounts made from an application are not affected.

## Backups

Every night after 02:00 UTC the website encrypts a copy of all applications, notes, email records and the activity log (and, once the platform is open, everything in it, with an encrypted copy of each photo), stores it in Vercel’s private storage and reads it back. Each copy deletes itself after 29 days. Only your private key opens it.

- **Check one** every few months, and before a campaign: download the newest file and run `npm run backup check FILE`. It prints totals, never names.
- **Restore** only into an empty Supabase project that has the same SQL files as the old one (all files in `supabase/migrations`, in order, once the member platform is open), with `INTAKE=closed`. Use the owner’s **session** connection address from Supabase:

  ```sh
  RESTORE_CA_FILE=~/Downloads/prod-ca-2021.crt npm run backup restore FILE
  ```

  It refuses a database that already has applications, and restores everything or nothing. Afterwards repeat the erasures of the last 30 days, set the environment mark, the two database passwords and the reviewers again (parts 2 and 3), and only then open the form.
- **Lost the private key?** Existing backups can’t be opened any more. Make a new pair with `npm run backup key`, replace `BACKUP_KEY` in Vercel and redeploy. The next night’s backup uses it.
- **Members after a restore.** Their accounts, profiles, connections, conversations and gatherings come back. Passwords never do: everyone chooses a new one through **Forgot password**. You and other staff also set up the authenticator app again. Notifications on phones have to be turned on again.
- **Photos** are copied separately, every night, each encrypted for the same key, into the same private storage under `photos/`. A copy goes as soon as its photo is gone. After restoring the database into a new project, put them back with `npm run backup photos`. It asks for the private key, the store’s read-write token (Vercel, Storage, circles-backups, `.env.local`), and the new project’s URL and a secret key.

## Alerts

The website checks itself every 15 minutes and emails `NOTIFY_EMAIL` when something is wrong. Alerts never contain anything about an applicant.

| Alert | When | How often at most |
| --- | --- | --- |
| The database can’t be reached | Two tries in a row failed. A paused Supabase project is the usual cause | Every 6 hours |
| An application couldn’t be stored | Immediately, when someone gets “We couldn’t confirm receipt” | Every hour |
| Several applications were refused | Five or more with answers the form shouldn’t allow, since yesterday | Daily |
| Emails aren’t going out | An email failed three times. It is retried for up to a week with growing pauses | Daily |
| An email couldn’t be delivered | The applicant’s address refused it | Every hour |
| Photos aren’t being copied | The copy of members’ photos hasn’t finished for a day and a half | Daily |
| The daily backup isn’t working | No good backup for a day and a half, or none at all after two tries | Daily |
| Old applications weren’t deleted | Something older than 12 months is still there | Daily |
| A member reported something | A report is open, until you have handled it | Daily |
| Emails to members aren’t arriving | Three or more failed since yesterday | Daily |
| Many refused sign-ins | More than fifty since yesterday | Daily |
| Pages in Circles are failing | Ten or more errors since yesterday | Daily |
| Sign-in isn’t responding | Supabase’s login service failed two tries | Every 6 hours |

On Mondays you get **Circles this week**: new applications, emails, the last backup and what will be deleted soon. **If it doesn’t arrive, look.** The alerts are sent by the same website and email service they watch, so when Vercel or Resend itself is down there is no alert. For that gap, GitHub looks at the home page, the form and the database every 30 minutes from outside ([uptime.yml](../.github/workflows/uptime.yml)) and emails you when they don’t answer. Make sure failed workflows reach you: GitHub, Settings, Notifications, Actions.

## Availability

Emails that fail are logged as mail.refused with the provider’s status code or mail.unavailable, never with an address. Check project health, usage, backup recency and the last restore drill before public campaigns. Investigate generic intake.storage_unavailable or review.unavailable events without adding request logging. Check deployment flags, grants, certificate, pooler, Auth and database pause state. On suspected disclosure, stop intake, revoke affected access, rotate secrets, preserve minimal evidence and assess notification obligations with the controller immediately.
