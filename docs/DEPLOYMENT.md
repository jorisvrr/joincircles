# Deployment

Production: **https://joincircles.vip** on the Vercel project **joincircles**, built from the **main** branch of [jorisvrr/joincircles](https://github.com/jorisvrr/joincircles).

The site is safe to publish before the backend exists. Without database settings, applications are closed: the introduction says “Applications aren’t open yet” and links to Instagram, the API refuses submissions (503), the privacy page shows a short holding text, and the review room reports that it is unavailable. Nothing is collected.

## 1. Check the Vercel project (once)

In the [Vercel dashboard](https://vercel.com/dashboard), open the project **joincircles**.

1. **Settings → Git.** The connected repository is `jorisvrr/joincircles`.
2. **Settings → Environments → Production → Branch Tracking.** The production branch is `main`. Every other branch gets a preview deployment.
3. **Settings → Build and Deployment.** Framework Preset **Next.js**, Root Directory `./`, Node.js Version **24.x**. Leave the build and install commands on their defaults: [vercel.json](../vercel.json) sets `npm ci` and `npm run build`, and the functions region `fra1` (Frankfurt).
4. **Settings → Deployment Protection.** Turn on **Vercel Authentication** with **Standard Protection**. Previews and generated deployment URLs then need a Vercel login; joincircles.vip stays public. This is free.
5. **Plan.** Vercel's Hobby plan is for personal, non-commercial use only ([terms](https://vercel.com/legal/terms), [fair use](https://vercel.com/docs/limits/fair-use-guidelines)). A membership business is very likely commercial. Decide whether to move the project to a Pro team ($20 per month per member) before launch; see the cost section in the [final brief](FINAL_BRIEF.md).

## 2. Make joincircles.vip the primary domain

Both domains are already verified, so **no DNS change is needed**. Only the redirect direction changes.

1. **Settings → Domains → joincircles.vip → Edit.** Choose **Connect to an environment: Production** (not a redirect). Save.
2. **Settings → Domains → www.joincircles.vip → Edit.** Choose **Redirect to Another Domain**, target `joincircles.vip`, status **308 Permanent Redirect**. Save.

Check from a terminal once the change is saved:

```sh
curl -sI https://www.joincircles.vip | grep -i -E "^(HTTP|location)"   # 308, location: https://joincircles.vip/
curl -sI https://joincircles.vip | grep -i "^HTTP"                        # 200 after the first deployment
```

The site does not add its own www redirect, so the two settings above cannot loop.

**DNS reference (Namecheap → Domain List → joincircles.vip → Advanced DNS).** Public DNS on 17 December 2026 already showed the records this project needs. Keep them:

| Type | Host | Value |
| --- | --- | --- |
| A | `@` | `216.198.79.1` |
| CNAME | `www` | `519a04c092de7309.vercel-dns-017.com.` |

If Vercel ever shows different values under Settings → Domains, use Vercel's. Namecheap's default parking records (`URL Redirect` on `@`, `CNAME www → parkingpage.namecheap.com`) must not remain. Leave any mail (`MX`, `TXT`) records alone. HTTPS certificates are issued automatically by Vercel.

## 3. Publish the website (applications closed)

After you approve, merge the reviewed pull request into `main`. Vercel builds and promotes it automatically. No environment variables are needed at this stage.

Then check:

1. https://joincircles.vip shows the landing page; https://www.joincircles.vip redirects to it.
2. /apply says applications aren't open yet and the button opens Instagram.
3. /privacy shows the holding text; /admin shows the sign-in card with “Review service unavailable”.
4. https://joincircles.vip/robots.txt allows crawling and lists the sitemap; https://joincircles.vip/sitemap.xml lists `/`, `/apply` and `/privacy` only.
5. Share https://joincircles.vip in a private chat to see the preview image.

If something is wrong: **Deployments → the previous deployment → ⋯ → Promote** (instant rollback), or revert the merge on GitHub.

## 4. Set up Supabase (before opening applications)

Use the free plan only after reading its limits (section 7). Never connect a preview deployment to the production database.

1. Create a project at [supabase.com](https://supabase.com/dashboard) in region **Central EU (Frankfurt)**. Store the database password in a password manager.
2. **Authentication → Sign In / Providers:** turn **off** “Allow new users to sign up” and anonymous sign-ins. Keep Email (password) only.
3. **Database → Settings:** turn on **Enforce SSL**. **Project Settings → Data API:** make sure the `intake` schema is **not** exposed.
4. **SQL Editor:** paste and run each file in [supabase/migrations](../supabase/migrations), one at a time, in filename order. Never run `tests/setup.sql` here.
5. In the SQL Editor, label the project once:

   ```sql
   insert into intake.deployment(environment) values ('production');
   ```

6. Give the limited website role its own password. In the dashboard, open **Connect**, copy the **Session pooler** connection string (it uses the `postgres` user and port 5432) and open it with psql from a terminal, entering the database password when asked:

   ```sh
   psql "PASTE_SESSION_POOLER_CONNECTION_STRING"
   \password circles_web
   ```

   Generate the password with `openssl rand -base64 32` and keep it in the password manager.
7. **Connect → Transaction pooler (port 6543):** copy the URI and replace the user `postgres.PROJECT_REF` with `circles_web.PROJECT_REF` and the password with the new one (URL-encoded). This is `DATABASE_URL`.
8. **Database → Settings → SSL Configuration → Download certificate.** Its contents are `DATABASE_CA`.
9. **Authentication → Users → Add user → Create new user** for each founder reviewer (email + strong password, “Auto Confirm User” on). Copy the user's UUID, then follow [Operations](OPERATIONS.md#authorise-a-reviewer) to allow them into the review room.

## 5. Production environment variables

Vercel → **Settings → Environment Variables**. Tick **Production only** for every one of these. Do not add them to Preview or Development. Redeploy after any change (**Deployments → latest → ⋯ → Redeploy**).

| Name | Value |
| --- | --- |
| `DATA_ENV` | `production` |
| `DATABASE_URL` | The `circles_web` transaction-pooler URI from step 4.7 |
| `DATABASE_CA` | The certificate from step 4.8 (paste the whole PEM) |
| `RATE_SECRET` | Output of `openssl rand -hex 32` |
| `SUPABASE_URL` | `https://PROJECT_REF.supabase.co` (no trailing slash) |
| `SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → publishable key |
| `PRIVACY_CONTROLLER` | Legal name of the responsible person or company |
| `PRIVACY_ADDRESS` | Contact address for privacy matters |
| `PRIVACY_EMAIL` | A monitored inbox for privacy requests |
| `PRIVACY_APPROVED` | `no` until the notice is approved, then `yes` |
| `INTAKE` | `closed` until launch, then `live` |

Brand values (name, tagline, domain, Instagram) are not environment variables. They live in [lib/site.ts](../lib/site.ts).

Applications open only when **all** of these hold: `VERCEL_ENV` is production, `DATA_ENV=production`, the database's own label is `production`, the TLS certificate is present, `RATE_SECRET` is long enough, the Supabase URL and key are set, the privacy details are filled in, `PRIVACY_APPROVED=yes` and `INTAKE=live`. Previews and local runs can never reach the live state, and the database itself rejects a deployment whose label does not match.

## 6. Open applications

1. With `INTAKE=closed`, redeploy and sign in at https://joincircles.vip/admin. The empty queue proves login, authorisation and the database connection.
2. Set `PRIVACY_APPROVED=yes` and `INTAKE=live`, redeploy.
3. Submit one clearly fictional application from a phone, find it in /admin, export it, then delete it.
4. Announce on Instagram.

To pause collection set `INTAKE=closed` and redeploy. In an emergency, run `revoke execute on function intake.receive(uuid,text,jsonb,integer,text,boolean) from circles_web;` in the Supabase SQL Editor; it stops intake immediately. Re-grant only after resolving the incident.

## 7. Limits of the free tiers

- **Supabase Free** pauses a project after about a week of low activity, and a paused project rejects applications until you restore it in the dashboard. Signing in to /admin a few times a week keeps it active; check the dashboard before campaigns. Free projects have no downloadable backups: make your own (see [Backend](BACKEND.md#backups-and-recovery)). 500 MB database, plenty for applications.
- **Vercel Hobby** is non-commercial only (section 1).

## 8. Updating the website after launch

1. Create a branch, make the change, push it. Vercel posts a preview URL (protected by Vercel Authentication).
2. Open a pull request into `main`. The **Check website** GitHub workflow runs the full test suite against a throwaway database.
3. When the preview looks right and the checks pass, merge. Vercel deploys production automatically.

Changes to the questions or the privacy text need the form version, notice version and a new migration together; see the rules in [AGENTS.md](../AGENTS.md). Never edit a migration that has already run in production.

## Using the Vercel CLI instead of the dashboard (optional)

The CLI was not installed or signed in on the development machine. If you prefer it:

```sh
npx vercel login
npx vercel link --project joincircles
npx vercel env add DATA_ENV production
npx vercel env ls
```

## Launch checklist

- [ ] Pull request reviewed, checks green, merged into `main` with your approval
- [ ] joincircles.vip is Production; www redirects with 308
- [ ] Deployment Protection on for previews
- [ ] Vercel plan decision made (Hobby is non-commercial)
- [ ] Landing, /apply (closed), /privacy (holding), /admin checked on iPhone Safari and inside Instagram
- [ ] Privacy notice details confirmed and the notice reviewed
- [ ] Supabase project created in Frankfurt, signups off, migrations run, label `production`
- [ ] Reviewer accounts created and allow-listed; an unlisted account is refused
- [ ] Production variables set (Production scope only), redeployed, /admin sign-in works
- [ ] Backup routine and the Supabase pause risk understood
- [ ] `PRIVACY_APPROVED=yes`, `INTAKE=live`, redeployed, fictional test application submitted, exported and deleted
