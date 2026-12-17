# Deployment

No deployment or real intake is authorised yet. Keep main automatic deployments disabled and keep INTAKE=closed. A database is unnecessary for a visual preview.

## 1. Prepare separate projects

1. Confirm available quotas and the Vercel team's commercial eligibility. Do not select paid options, add seats, enable paid backups or start a trial without approval.
2. Use local PostgreSQL for disposable development. For a connected preview and later production use **different** Supabase projects, passwords, Auth users, rate secrets and Vercel environment scopes. Never seed preview with real records. Pick an EU region, preferably Frankfurt to match fra1. Review processors, DPA, regions and logs before any collection.
3. In Supabase [Auth settings](https://supabase.com/docs/guides/auth/general-configuration) turn off new user signup and anonymous sign-in. Keep email/password for administrators only. Disable unused providers. Do not expose the intake schema through the Data API. Enable [SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement).
4. As project owner use the SQL Editor to run each file in supabase/migrations once, in ascending order. Alternatively use psql -X -v ON_ERROR_STOP=1 -f FILE against a verified direct or session connection for each migration. Do not run tests/setup.sql on Supabase.
5. Seed the environment label once. Use exactly one of development, preview or production to match this project. The following example is for preview.

```sql
insert into intake.deployment(environment) values ('preview');
```

6. In a private owner psql session run `\password circles_web` and enter a new random password from a password manager. Do not paste passwords into SQL history. Verify the limited role can connect. For Vercel use the dashboard [Connect dialog](https://supabase.com/docs/guides/database/connecting-to-postgres) shared transaction pooler on port 6543. Replace the postgres user with circles_web, retaining the project suffix. URL-encode the password. Example pattern only

```text
postgresql://circles_web.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:6543/postgres
```

7. Download the database CA certificate from Supabase. Use the trusted CA for the selected endpoint. Verify the hostname and chain from the deployment environment. Never disable verification. Postgres.js uses two connections per instance, a short idle timeout and no prepared statements.
8. Add an administrator manually in Auth, copy the user UUID and use [Operations](OPERATIONS.md) to grant review permission. Verify an unlisted test user gets denied even with a valid password.

## 2. Configure the environment

Use .env.local locally. In Vercel Project Settings → Environment Variables, scope each secret to one environment. Enable Vercel system environment variables so VERCEL and VERCEL_ENV reach the functions. The runtime defaults to development outside Vercel. Redeploy after changes.

| Name | Value |
| --- | --- |
| DATA_ENV | Must equal the environment label in the database and VERCEL_ENV. Use development locally. |
| DATABASE_URL | Restricted role connection string above. No owner credentials. |
| DATABASE_CA | PEM certificate, actual newlines or literal backslash-n. Required except loopback development. |
| RATE_SECRET | Unique secret per environment generated with openssl rand -hex 32. |
| SUPABASE_URL | HTTPS project URL for the same project, without a trailing slash. |
| SUPABASE_PUBLISHABLE_KEY | Project publishable key used on the server for Auth. No service key needed. |
| NEXT_PUBLIC_INSTAGRAM_HANDLE | Verified public handle without @, compiled at build. Empty hides both links. |
| PRIVACY_CONTROLLER, PRIVACY_ADDRESS, PRIVACY_EMAIL | Confirmed operator legal name, contact address and monitored privacy inbox. |
| PRIVACY_APPROVED | Keep no until the reviewed policy is accurate. Only yes removes the draft label. |
| INTAKE | closed by default. test only for isolated development or protected preview. live only in approved production. |

## 3. GitHub and Vercel preview

1. Use [jorisvrr/joincircles](https://github.com/jorisvrr/joincircles) with main as production branch and codex/membership as review branch. Require the Check website workflow before merging. Do not use the code in pull requests with production secrets.
2. On the existing eligible Vercel team, link an empty project to the checkout using `npx vercel link`. Choose Next.js, root directory ./ and Node 24. Decline any paid changes. Do not import a populated production branch if the wizard would publish it. Confirm the selected team's terms first.
3. Configure Preview variables only. For a visual preview leave secrets empty. For a full rehearsal enable deployment protection before setting test intake. In the branch checkout run `npx vercel deploy` without --prod. Confirm the deployment is marked Preview. If linking GitHub via Settings → Git, grant access only to this repository. [Vercel Git integration](https://vercel.com/docs/git) builds branch previews. Restrict secrets to trusted branches and review external contributions before building.
4. [Git configuration](https://vercel.com/docs/project-configuration/git-configuration) in vercel.json disables automatic main builds. This does not block manual deployment or promotion. Do not promote the test build.
5. Check on a real iPhone through Safari and Instagram, including small screens, notch, keyboard and autofill. Verify success against the preview database, failed writes, retry, duplicate conflict, administrator denial, review, export and erasure. Check both app and platform logs for sensitive fields. Test backup restoration.

## 4. Production only after written approval

Confirm every item in [the final brief](FINAL_BRIEF.md). Apply the same migrations to a fresh production project and set its label to production. Provision the real reviewer. Set Production variables separately. Review the notice version and migration whenever changing terms. Merge the reviewed branch only after checks pass. From a clean approved main checkout use `npx vercel deploy --prod` with production intake closed first. Verify the deployment, then after collection approval set PRIVACY_APPROVED=yes and INTAKE=live and rebuild. Verify storage with a clearly fictional application and delete it. Keep automated main builds off until deliberately enabled.

To pause collection set INTAKE=closed and redeploy. For an emergency immediately revoke EXECUTE on intake.receive(uuid,text,jsonb,integer,text,boolean) from circles_web as owner across the affected project. Protect or remove old deployment URLs. Regrant only after resolving the incident. A code rollback does not revert SQL.

Add a domain later via Settings → Domains. Use the DNS records shown for that project. Verify TLS, select the canonical hostname, redirect aliases and test sign-in and application submission there. Do not buy or change DNS during review.
