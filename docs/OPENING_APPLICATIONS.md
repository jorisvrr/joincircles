# Opening applications

A step-by-step guide for the founder. It takes about an hour and adds no monthly cost by itself.

**The form, the storage, the spam protection, the confirmation screen, both emails and the review room are already built and tested.** The public form says “not open yet” only because production has no database, no privacy details and no permission to collect. This guide supplies those three things. No code changes are needed.

| Already done in the code | You do this, once |
| --- | --- |
| Application form, review step and confirmation screen | Create the Supabase project (part 1) |
| Database tables, limits and access rules, as three SQL files | Paste and run them (part 2) |
| Review room at a private address: password plus one-time code, search, status, notes, CSV, delete, activity log | Create your reviewer login (part 3), choose the address (part 5) |
| Encrypted, least-privilege database connection | Copy the connection details (part 4) |
| A safety switch that keeps the form closed until all is set | Fill in 12 settings in Vercel (part 5) |
| The privacy notice text | Approve it and supply who is responsible (part 5) |
| Automated tests on desktop and phone sizes, including attempts to get in without permission | Send one fictional application and open (part 6) |
| The confirmation email and your alert | Connect an email service: 3 settings and a few DNS records (part 7) |

## Accounts you need

| Service | Used for | Cost |
| --- | --- | --- |
| **Vercel**, project `joincircles` (you have it) | Hosts the website | Hobby is for non-commercial use only. A membership business probably needs Pro, $20 a month. Your decision. |
| **Supabase** (new) | The database, and the login for reviewers | Free plan is enough. It pauses after about a week without activity and has no downloadable backups. Pro is $25 a month. |
| **Resend** (new, part 7) | Sends the confirmation to applicants and an alert to you | Free up to 100 emails a day and 3,000 a month, one domain |
| **An authenticator app** | The one-time code for the review room | Free: Apple Passwords, 1Password, Google Authenticator |
| **An email inbox** you read, for example `privacy@joincircles.vip` | Privacy questions; printed in the notice | Whatever your mail costs now |

Nothing else: no form service and no CAPTCHA. Applicants get one confirmation email; a decision always comes from you personally.

Have a password manager open. You will create several secrets. Never send them to anyone or paste them in a chat, and turn on two-factor authentication for Supabase, Vercel, GitHub, Resend and Namecheap.

## Part 1 · Create the Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard), sign in and choose **New project**.
2. Name `circles`, region **West Europe (London)**. The privacy notice names this location; it can't be changed afterwards, so choose another one only together with the notice. Generate a database password and save it in your password manager as *Supabase database (owner)*. Wait until the project is ready.
3. **Authentication → Sign In / Providers:** turn **off** “Allow new users to sign up”. Leave Email on, and anonymous sign-ins off. In the Email settings, set the minimum password length to 12 or more.
4. **Authentication → Multi-Factor:** check that the authenticator app (TOTP) is enabled. It normally is, on every plan.
5. **Database → Settings → SSL Configuration:** turn **on** “Enforce SSL on incoming connections”. Then press **Download certificate** and keep the file for part 5.

## Part 2 · Create the tables

1. Open **SQL Editor → New query**.
2. Paste the whole of [202612170001_intake.sql](../supabase/migrations/202612170001_intake.sql) and press **Run**. It should say “Success. No rows returned”. If Supabase warns that the query changes or deletes things, confirm: the project is empty.
3. Do the same with [202612170002_environment.sql](../supabase/migrations/202612170002_environment.sql). Then the same with [202612170003_review.sql](../supabase/migrations/202612170003_review.sql). Run only these three files, in this order, once each.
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
| `emails` | Whether the confirmation and your alert were sent, per application |
| `audit` | The activity log: who opened, reviewed, exported or deleted what, and refused sign-ins. No names. Kept 12 months |
| `buckets` | Counters for the spam and sign-in limits. Scrambled addresses, valid for 15 minutes |
| `deployment` | The single `production` mark |

`applications` stores: full name, email (unique), WhatsApp, city, country, role, industries, current work, website, note about the work, Instagram, LinkedIn, other profile, travel, how they found Circles, referral, motivation, interests, contribution, comments, status, time received, form and privacy notice versions, the time they acknowledged the notice, and whether they want news by email.

| Who | May do |
| --- | --- |
| Anyone on the internet | Nothing directly. They can only use the form, and the website checks every answer before storing it. The database then checks lengths, choices and formats again. |
| The website's user, `circles_web` | Add an application through one fixed function. It can't list, change or delete applications unless a verified reviewer is signed in, and it can't read who the reviewers are. |
| A reviewer listed in `admins` | Read, set a status, add notes, export and delete, in the review room only, with a one-time code. Every one of those actions is logged. |
| You, as project owner | Everything, in the Supabase dashboard. Protect that login with two-factor authentication. |

**Spam and abuse protection:** a hidden field that only bots fill in, submissions accepted only from this site, at most 8 attempts per 15 minutes per address, a size limit, one application per email address, and safe retries that never store or email twice.

## Part 3 · Create your reviewer login

1. **Authentication → Users → Add user → Create new user.** Enter your email and a strong password, tick **Auto Confirm User**, and create it. Save the password as *Circles review room*.
2. Click the new user and copy its **User UID**.
3. In the SQL Editor, run this with your UID:

   ```sql
   insert into intake.admins(user_id) values ('PASTE_THE_USER_UID');
   ```

Repeat for each person who may review. A login that isn't in this list is refused. The authenticator app comes later: the review room sets it up at your first sign-in, so do that soon after creating the login.

## Part 4 · Copy the connection details

1. Press **Connect** at the top of the project and open **Transaction pooler**. Copy the URI. It looks like this:

   ```text
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-1-eu-west-2.pooler.supabase.com:6543/postgres
   ```

2. Change two things: `postgres.` at the start of the user name becomes `circles_web.`, and `[YOUR-PASSWORD]` becomes the *website* password from part 2. Keep the rest exactly as Supabase shows it:

   ```text
   postgresql://circles_web.abcdefgh:WEBSITE_PASSWORD@aws-1-eu-west-2.pooler.supabase.com:6543/postgres
   ```

## Part 5 · Connect the website (Vercel)

First read the privacy notice in [app/privacy/page.tsx](../app/privacy/page.tsx), or at `/privacy` in the local trial below. It promises deletion within 12 months, for example, and names Supabase, Vercel and Resend. **You are responsible for what it says**, so have it checked if you are unsure, and only then set `PRIVACY_APPROVED` to `yes`.

In Vercel open **joincircles → Settings → Environment Variables**. Add each one below, ticking **Production only**, not Preview or Development.

| Name | Value |
| --- | --- |
| `DATA_ENV` | `production` |
| `DATABASE_URL` | The address from part 4 |
| `DATABASE_CA` | Open the certificate from part 1 in a text editor and paste all of it, including the BEGIN and END lines |
| `RATE_SECRET` | A new `openssl rand -hex 32` |
| `SUPABASE_URL` | `https://abcdefgh.supabase.co`, from Project Settings → Data API. No slash at the end |
| `SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → the **publishable** key. Never the secret key |
| `REVIEW_PATH` | The private address of your review room: 12 to 64 characters, only a-z, 0-9 and dashes. Use `openssl rand -hex 12`. Not a word anyone could guess, and never written in the public GitHub repository |
| `PRIVACY_CONTROLLER` | Your legal name or company name, as shown in the notice |
| `PRIVACY_ADDRESS` | A postal address for privacy matters, shown in the notice |
| `PRIVACY_EMAIL` | The inbox you read |
| `PRIVACY_APPROVED` | `yes` once you approve the notice |
| `INTAKE` | `closed` for now |

## Part 6 · Open and test

Do this in two steps, so the database is proven before the public can use the form.

**Step A, connected but closed**

1. Merge the reviewed change into `main` (or, if it is already live, **Deployments → latest → ⋯ → Redeploy**). Settings only take effect after a new deployment.
2. Open `joincircles.vip/` followed by your `REVIEW_PATH`, and bookmark it. Sign in with your email and password. Scan the QR code with your authenticator app and enter the six digits.
3. You should see an empty list and: “The application form is **closed**. Still to set in Vercel: `INTAKE`.” If it names anything else, fix that setting and redeploy. A line about the emails is expected until part 7.
4. Check from a private window: joincircles.vip/admin is “not found”, and your review address shows only the sign-in card.

**Step B, open**

1. Change `INTAKE` to `live` and redeploy. The review room now says the form is **open**.
2. On your phone, open [joincircles.vip/apply](https://joincircles.vip/apply), also once from inside Instagram. Send a clearly fictional application with an email address of your own. You should end on “Thank you, …”.
3. In the review room the application appears as **Received**. Open it, set a status with a note, export the CSV, then delete it. **Activity** lists each of those steps.
4. Connect the emails (part 7), then announce it.

**To close again**, set `INTAKE` to `closed` and redeploy. Answers already received stay safe.

## Part 7 · Emails

The form works without this part. Until it is done, no email is sent and the review room says so.

1. Create an account at [resend.com](https://resend.com) and turn on two-factor authentication.
2. **Domains → Add domain:** `joincircles.vip`, region **Ireland (eu-west-1)**. Resend shows a few DNS records: a TXT record named `resend._domainkey`, and an MX and a TXT record named `send`. Keep the page open. Leave click and open tracking off.
3. **Namecheap → Domain List → joincircles.vip → Manage → Advanced DNS.** Add both TXT records under **Host Records**. Don't touch the A and CNAME records; they point to the website.
4. The MX record needs care. Your domain currently uses Namecheap's **Email Forwarding**, and Namecheap only accepts your own MX record after switching **Mail Settings** to **Custom MX**, which removes the forwarding records.
   - First look at **Domain → Redirect Email**. If no address is forwarded there, nothing is lost by switching.
   - If you do use forwarding, write down what is there. After switching, add these five along with Resend's record, all with host `@`: `eforward1`, `eforward2` and `eforward3.registrar-servers.com` with priority 10, `eforward4.registrar-servers.com` with 15, `eforward5.registrar-servers.com` with 20. Also keep a TXT record on `@` with `v=spf1 include:spf.efwd.registrar-servers.com ~all`. Then send yourself a test from another account. Namecheap doesn't document this combination, so if the test doesn't arrive, switch **Mail Settings** back to **Email Forwarding** and ask Namecheap's support.
5. Recommended, a TXT record with host `_dmarc` and value `v=DMARC1; p=none;`. It helps your mail be trusted.
6. In Resend press **Verify**. It can take from minutes to a few hours.
7. **API Keys → Create API key**, permission **Sending access**, only for this domain. It is shown once.
8. In Vercel, add these for **Production only**, then redeploy:

| Name | Value |
| --- | --- |
| `RESEND_API_KEY` | The key, starting with `re_` |
| `MAIL_FROM` | `Circles <hello@joincircles.vip>` |
| `NOTIFY_EMAIL` | Your own inbox, for the alerts |

9. Send one more fictional application. You should get a confirmation at the address you applied with, and an alert in your own inbox. Look in the spam folder too. Replies to the confirmation go to `PRIVACY_EMAIL`. Delete the application afterwards.

The alert contains the name, role and place, never the answers or the address of the review room.

### If something doesn't work

| What you see | What to check |
| --- | --- |
| “Applications aren't open yet” | Sign in to the review room; it names the missing settings. Did you redeploy after changing them? |
| “Review service unavailable” at sign-in | Vercel → **Logs**, search `waiting for`. It names the missing settings. If there is no such line: the password or user in `DATABASE_URL`, an incomplete `DATABASE_CA`, or a paused Supabase project |
| “This page isn't here” at your review address | `REVIEW_PATH` is missing, has capitals or other characters, or is shorter than 12. Redeploy after changing it |
| “Those details don't give access.” | Wrong email or password, the UID isn't in `intake.admins` (part 3), or `SUPABASE_URL` and the key belong to another project |
| “That code isn't right.” | Use the newest code, and check that your phone sets its time automatically |
| You lost your authenticator app | [Operations](OPERATIONS.md#authorise-a-reviewer) explains how to reset it |
| “Too many attempts.” | Wait 15 minutes. If it wasn't you, look at **Activity** and change your password |
| “Confirmation email: Not sent” on an application | Vercel → **Logs**, search `mail.`. A 403 means the domain isn't verified yet or the key is wrong. Then press **Send now** |
| “We couldn't confirm receipt” on the form | The database refused or is paused. Check the `production` mark and the website password (part 2). The applicant's answers stay in their browser |

## Reviewing applications

Open your bookmark and sign in with a one-time code. You are signed out after 30 minutes without activity. Filter by status, name, email, place, role or industry. Open an application to read it in full, set **Under review**, **Waitlisted**, **Approved** or **Declined**, and add private notes. Your decision isn't sent to the applicant and no account is created yet; an approved application can later become a member account without retyping. Sign in every few days even without alerts, which also keeps a free Supabase project from pausing. More in [Operations](OPERATIONS.md).

## Try it on your own computer first

With Docker running, from the project folder on the `claude/applications` branch:

```sh
npm ci
npm run try
```

It builds the site, creates a throwaway database, and prints the address of the form, the review room and a reviewer login. The emails are caught locally and never sent. Use your browser's responsive mode for phone sizes. Ctrl-C deletes everything. It never touches production.
