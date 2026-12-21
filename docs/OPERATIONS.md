# Founder operations

## Using the review room

1. Open the review room from your bookmark: joincircles.vip/ followed by the value of `REVIEW_PATH` in Vercel. Sign in with your email, password and a one-time code from your authenticator app. The first time, the page shows a QR code to set that app up. The address is not linked anywhere and is excluded from search engines; access depends on the sign-in and the allowlist, not on the address. Don’t share it all the same, and to change it, set a new value and redeploy.
2. **Applications** lists every application, newest first. The line under the title says whether the form is open and, if not, which settings it still waits for. The tabs across the top filter by status and show counts. Search by name or email, or by city or country, and narrow by industry, role or source; press **Filter**. **Interests** shows how often each benefit was chosen within the current filter.
3. Select a row to read the full application. The **Private review** panel sets the status and adds a private note; **Save review** records both in the history underneath. Nothing about the decision is ever sent to the applicant. **Record** shows whether the automatic confirmation email went out, with **Send now** if it didn’t.
4. **Export CSV** downloads the applications matching the current filters (in batches of 150 when there are more). Notes are never exported.
5. **Delete application** (at the bottom of the detail page) erases the application and its history permanently: type DELETE, press **Delete permanently**, then **Confirm permanent deletion**.
6. **Activity** is the audit log: sign-ins, refused attempts, and every application opened, reviewed, exported or deleted, with who and when. It can’t be changed from the website and is kept for 12 months.
7. **Sign out** when done. You are signed out after 30 minutes without activity and after an hour in any case.

Signing in a few times a week also keeps a free Supabase project from pausing.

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
4. Contact the person separately for membership matters only. A review does not send anything, start a booking, invite the applicant or activate an account. Respect the separate news preference. Do not send marketing until consent handling and unsubscribe procedures are approved.
5. Sign out and close the tab on shared devices. Look at **Activity** now and then for refused sign-ins you don’t recognise. “Source” is a scrambled code that is the same for attempts from the same address.

## Export and privacy requests

- Apply the filters first, then export CSV in batches of 150. Keep the queue stable during multi-file exports and check UUIDs and totals. Treat every export as private. Store encrypted with limited access and delete when its specific purpose ends. Never commit or attach exports to a public issue.
- Monitor the privacy inbox. Log receipt date and request type securely. Verify identity proportionately using the existing contact channel. Avoid collecting identity documents routinely. Respond normally within one month. Escalate complex requests or legal exceptions promptly.
- For access, isolate the person's records and review notes and third-party information before disclosure. The full queue CSV is unsuitable for a data access response. For corrections or consent withdrawal, a database operator should update only verified fields by UUID in a transaction, also updating updated_at. Reconcile any downstream lists. Preserve a minimal private change record when lawful.
- For deletion, find the correct UUID, open the detail page, expand Delete application, type DELETE and confirm. This erases the live application and its review history permanently. Check search, remove exports and track necessary erasures through the backup expiry period to prevent restoration. Handle any separate future membership records according to their own policy.
- Before launch assign a named operator to check retention weekly, sooner around expiry dates. The proposed maximum is 12 months from submission, with earlier removal when no longer necessary. Run the query below to identify records approaching that limit. Review and remove due records before expiry. No unattended retention job is enabled.

```sql
select id,created_at,status from intake.applications
where created_at <= now() - interval '12 months' + interval '7 days'
order by created_at;
```

## Availability

Emails that fail are logged as mail.refused with the provider’s status code or mail.unavailable, never with an address. Check project health, usage, backup recency and the last restore drill before public campaigns. Investigate generic intake.storage_unavailable or review.unavailable events without adding request logging. Check deployment flags, grants, certificate, pooler, Auth and database pause state. On suspected disclosure, stop intake, revoke affected access, rotate secrets, preserve minimal evidence and assess notification obligations with the controller immediately.
