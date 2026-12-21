# Opening applications

A step-by-step guide for the founder. It takes about 45 minutes and adds no monthly cost by itself.

**The form, the storage, the spam protection, the confirmation screen and the review room are already built and tested.** The public form says “not open yet” only because production has no database, no privacy details and no permission to collect. This guide supplies those three things. No code changes are needed.

| Already done in the code | You do this, once |
| --- | --- |
| Application form, review step and confirmation screen | Create the Supabase project (part 1) |
| Database tables, limits and access rules, as two SQL files | Paste and run them (part 2) |
| Review room at /admin: search, status, notes, CSV, delete | Create your reviewer login (part 3) |
| Encrypted, least-privilege database connection | Copy the connection details (part 4) |
| A safety switch that keeps the form closed until all is set | Fill in 11 settings in Vercel (part 5) |
| The privacy notice text | Approve it and supply who is responsible (part 5) |
| Automated tests on desktop and phone sizes | Send one fictional application and open (part 6) |

## Accounts you need

| Service | Used for | Cost |
| --- | --- | --- |
| **Vercel**, project `joincircles` (you have it) | Hosts the website | Hobby is for non-commercial use only. A membership business probably needs Pro, $20 a month. Your decision. |
| **Supabase** (new) | The database, and the login for reviewers | Free plan is enough. It pauses after about a week without activity and has no downloadable backups. Pro is $25 a month. |
| **An email inbox** you read, for example `privacy@joincircles.vip` | Privacy questions; printed in the notice | Whatever your mail costs now |

Nothing else: no form service, no CAPTCHA, no email service. The site sends no email to applicants, so you contact them yourself.

Have a password manager open. You will create three secrets.

## Part 1 · Create the Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard), sign in and choose **New project**.
2. Name `circles`, region **Central EU (Frankfurt)**. Generate a database password and save it in your password manager as *Supabase database (owner)*. Wait until the project is ready.
3. **Authentication → Sign In / Providers:** turn **off** “Allow new users to sign up”. Leave Email on, and anonymous sign-ins off.
4. **Database → Settings → SSL Configuration:** turn **on** “Enforce SSL on incoming connections”. Then press **Download certificate** and keep the file for part 5.

## Part 2 · Create the tables

1. Open **SQL Editor → New query**.
2. Paste the whole of [202612170001_intake.sql](../supabase/migrations/202612170001_intake.sql) and press **Run**. It should say “Success. No rows returned”. If Supabase warns that the query changes or deletes things, confirm: the project is empty.
3. Do the same with [202612170002_environment.sql](../supabase/migrations/202612170002_environment.sql). Run only these two files, in this order, once each.
4. Make a password for the website's own database user. In a terminal:

   ```sh
   openssl rand -hex 32
   ```

   Save it as *Supabase database (website)*.
5. In a new query, paste this with your password in place of the capitals, then **Run**. The first line marks this database as the production one; the site refuses to use a database without that mark.

   ```sql
   insert into intake.deployment(environment) values ('production');
   alter role circles_web with password 'PASTE_THE_WEBSITE_PASSWORD';
   ```

   Then clear the query and don't save it, because it contains a password.
6. **Project Settings → Data API → Exposed schemas:** check that `intake` is **not** listed.

### What you just created

Everything lives in a private area of the database called `intake`, which Supabase's public API can't reach.

| Table | What it holds |
| --- | --- |
| `applications` | One row per application (fields below) |
| `history` | Every status change and private note: who, when, from, to, note |
| `admins` | Which logins may enter the review room |
| `buckets` | Counters for the spam limit. Scrambled IP addresses, valid for 15 minutes |
| `deployment` | The single `production` mark |

`applications` stores: full name, email (unique), WhatsApp, city, country, role, industries, current work, website, note about the work, Instagram, LinkedIn, other profile, travel, how they found Circles, referral, motivation, interests, contribution, comments, status, time received, form and privacy notice versions, the time they acknowledged the notice, and whether they want news by email.

| Who | May do |
| --- | --- |
| Anyone on the internet | Nothing directly. They can only use the form, and the website checks every answer before storing it. The database then checks lengths, choices and formats again. |
| The website's user, `circles_web` | Add an application through one fixed function. It can't list, change or delete applications unless a verified reviewer is signed in, and it can't read who the reviewers are. |
| A reviewer listed in `admins` | Read, set a status, add notes, export and delete, in /admin only. |
| You, as project owner | Everything, in the Supabase dashboard. Protect that login with two-factor authentication. |

**Spam and abuse protection:** a hidden field that only bots fill in, submissions accepted only from this site, at most 8 attempts per 15 minutes per address, a size limit, one application per email address, and safe retries that never store twice.

## Part 3 · Create your reviewer login

1. **Authentication → Users → Add user → Create new user.** Enter your email and a strong password, tick **Auto Confirm User**, and create it. Save the password as *Circles review room*.
2. Click the new user and copy its **User UID**.
3. In the SQL Editor, run this with your UID:

   ```sql
   insert into intake.admins(user_id) values ('PASTE_THE_USER_UID');
   ```

Repeat for each person who may review. A login that isn't in this list is refused.

## Part 4 · Copy the connection details

1. Press **Connect** at the top of the project and open **Transaction pooler**. Copy the URI. It looks like this:

   ```text
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres
   ```

2. Change two things: `postgres.` at the start of the user name becomes `circles_web.`, and `[YOUR-PASSWORD]` becomes the *website* password from part 2. Keep the rest exactly as Supabase shows it:

   ```text
   postgresql://circles_web.abcdefgh:WEBSITE_PASSWORD@aws-0-eu-central-1.pooler.supabase.com:6543/postgres
   ```

## Part 5 · Connect the website (Vercel)

First read the privacy notice in [app/privacy/page.tsx](../app/privacy/page.tsx), or at `/privacy` in the local trial below. It promises deletion within 12 months, for example. **You are responsible for what it says**, so have it checked if you are unsure, and only then set `PRIVACY_APPROVED` to `yes`.

In Vercel open **joincircles → Settings → Environment Variables**. Add each one below, ticking **Production only**, not Preview or Development.

| Name | Value |
| --- | --- |
| `DATA_ENV` | `production` |
| `DATABASE_URL` | The address from part 4 |
| `DATABASE_CA` | Open the certificate from part 1 in a text editor and paste all of it, including the BEGIN and END lines |
| `RATE_SECRET` | A new `openssl rand -hex 32` |
| `SUPABASE_URL` | `https://abcdefgh.supabase.co`, from Project Settings → Data API. No slash at the end |
| `SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → the **publishable** key. Never the secret key |
| `PRIVACY_CONTROLLER` | Your legal name or company name, as shown in the notice |
| `PRIVACY_ADDRESS` | A postal address for privacy matters, shown in the notice |
| `PRIVACY_EMAIL` | The inbox you read |
| `PRIVACY_APPROVED` | `yes` once you approve the notice |
| `INTAKE` | `closed` for now |

## Part 6 · Open and test

Do this in two steps, so the database is proven before the public can use the form.

**Step A, connected but closed**

1. Merge the reviewed change into `main` (or, if it is already live, **Deployments → latest → ⋯ → Redeploy**). Settings only take effect after a new deployment.
2. Sign in at [joincircles.vip/admin](https://joincircles.vip/admin). You should see an empty list and: “The application form is **closed**. Still to set in Vercel: `INTAKE`.” If it names anything else, fix that setting and redeploy.

**Step B, open**

1. Change `INTAKE` to `live` and redeploy. /admin now says the form is **open**.
2. On your phone, open [joincircles.vip/apply](https://joincircles.vip/apply), also once from inside Instagram. Send a clearly fictional application with an email address of your own. You should end on “Thank you, …”.
3. In /admin the application appears as **Received**. Open it, set a status with a note, export the CSV, then delete it.
4. Announce it.

**To close again**, set `INTAKE` to `closed` and redeploy. Answers already received stay safe.

### If something doesn't work

| What you see | What to check |
| --- | --- |
| “Applications aren't open yet” | Sign in to /admin; it names the missing settings. Did you redeploy after changing them? |
| “Review service unavailable” at sign-in | Vercel → **Logs**, search `waiting for`. It names the missing settings. If there is no such line: the password or user in `DATABASE_URL`, an incomplete `DATABASE_CA`, or a paused Supabase project |
| “Access denied.” | The password is right, but the UID isn't in `intake.admins` (part 3) |
| “Sign in with an authorised account.” | Wrong email or password, or `SUPABASE_URL` and the key belong to another project |
| “We couldn't confirm receipt” on the form | The database refused or is paused. Check the `production` mark and the website password (part 2). The applicant's answers stay in their browser |

## Reviewing applications

Open /admin and sign in; a session lasts an hour. Filter by status, name, email, place, role or industry. Open an application to read it in full, set **Under review**, **Waitlisted**, **Approved** or **Declined**, and add private notes. Nothing is sent to the applicant and no account is created. There is no alert for new applications yet, so look every few days; that also keeps a free Supabase project from pausing. More in [Operations](OPERATIONS.md).

## Try it on your own computer first

With Docker running, from the project folder on the `claude/applications` branch:

```sh
npm ci
npm run try
```

It builds the site, creates a throwaway database, and prints the address of the form and a reviewer login. Use your browser's responsive mode for phone sizes. Ctrl-C deletes everything. It never touches production.
