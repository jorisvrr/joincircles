# Founder operations

## Using the review room

1. Open **https://joincircles.vip/admin** and sign in with your reviewer email and password (created in Supabase, see [Opening applications](OPENING_APPLICATIONS.md) and below). The address is not linked anywhere and is excluded from search engines; access depends on the allowlist, not on secrecy.
2. **Applications** lists every application, newest first. The line under the title says whether the form is open and, if not, which settings it still waits for. The tabs across the top filter by status and show counts. Search by name or email, or by city or country, and narrow by industry, role or source; press **Filter**. **Interests** shows how often each benefit was chosen within the current filter.
3. Select a row to read the full application. The **Private review** panel sets the status and adds a private note; **Save review** records both in the history underneath. Nothing is ever sent to the applicant.
4. **Export CSV** downloads the applications matching the current filters (in batches of 150 when there are more). Notes are never exported.
5. **Delete application** (at the bottom of the detail page) erases the application and its history permanently: type DELETE, press **Delete permanently**, then **Confirm permanent deletion**.
6. **Sign out** when done. Sessions expire after an hour.

Signing in a few times a week also keeps a free Supabase project from pausing.

## Authorise a reviewer

Create an individual user through Supabase Auth as an operator, with signup disabled. Use a unique random password and a private delivery channel. Copy the Auth UUID. In an owner psql session, bind the value when prompted.

```sql
\prompt 'Auth user UUID ' reviewer_id
insert into intake.admins(user_id) values (:'reviewer_id'::uuid);
```

Open /admin on the correct environment. Check an unlisted identity cannot enter. To revoke access, run the following separately and disable the Auth user and their sessions. Preserve historical reviewer identifiers as required for the retained records.

```sql
\prompt 'UUID to revoke ' reviewer_id
delete from intake.admins where user_id=:'reviewer_id'::uuid;
```

Keep provider accounts protected with MFA. The review interface uses password sign-in only. Consider a second factor for dashboard users before expanding reviewer access. For password recovery use the project administrator's verified recovery process. Never send credentials in issues.

## Review a queue

1. Use the status tabs, name/email search, city/country, role, industry and referral source. Select Filter. The total and interest counts reflect the active filters. Applicants may choose multiple interests. Counts are descriptive.
2. Open the complete response. Treat links as untrusted text. Keep notes concise, factual and limited to the decision. Avoid sensitive details or irrelevant characteristics.
3. Save a private note, a status change or both. Received is automatic. Under review, Waitlisted, Approved and Declined require a person. A conflict means another reviewer changed the record. Reopen it before retrying.
4. Contact the person separately for membership matters only. A review does not send anything, start a booking, invite the applicant or activate an account. Respect the separate news preference. Do not send marketing until consent handling and unsubscribe procedures are approved.
5. Sign out and close the tab on shared devices. The session expires within one hour. Reauthenticate after expiry.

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

Check project health, usage, backup recency and the last restore drill before public campaigns. Investigate generic intake.storage_unavailable or review.unavailable events without adding request logging. Check deployment flags, grants, certificate, pooler, Auth and database pause state. On suspected disclosure, stop intake, revoke affected access, rotate secrets, preserve minimal evidence and assess notification obligations with the controller immediately.
