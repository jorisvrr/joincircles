# Opening applications

A step-by-step guide for the founder. It takes about an hour and a half and adds no monthly cost by itself. **If applications are already open, only [part 8](#part-8--backups-checks-and-the-acceptance-email) is new.**

**The form, the storage, the spam protection, the confirmation screen, the emails, the backups and the review room are already built and tested.** The public form says “not open yet” only because production has no database, no privacy details and no permission to collect. This guide supplies those three things. No code changes are needed.

| Already done in the code | You do this, once |
| --- | --- |
| Application form, review step and confirmation screen | Create the Supabase project (part 1) |
| Database tables, limits and access rules, as four SQL files | Paste and run them (part 2) |
| Review room at a private address: password plus one-time code, search, status, notes, CSV, delete, activity log | Create your reviewer login (part 3), choose the address (part 5) |
| Encrypted, least-privilege database connection | Copy the connection details (part 4) |
| A safety switch that keeps the form closed until all is set | Fill in 12 settings in Vercel (part 5) |
| The privacy notice text | Approve it and supply who is responsible (part 5) |
| Automated tests on desktop and phone sizes, including attempts to get in without permission | Send one fictional application and open (part 6) |
| The confirmation email and your alert | Connect an email service: 3 settings and a few DNS records (part 7) |
| Daily encrypted backups, automatic deletion after 12 months, checks with alerts, and the acceptance email | Create a storage, a key and a webhook: 5 settings (part 8) |

## Accounts you need

| Service | Used for | Cost |
| --- | --- | --- |
| **Vercel**, project `joincircles` (you have it) | Hosts the website | Hobby is for non-commercial use only. A membership business probably needs Pro, $20 a month. Your decision. |
| **Supabase** (new) | The database, and the login for reviewers | Free plan is enough. It has no downloadable backups of its own; part 8 adds them. Pro is $25 a month. |
| **Resend** (new, part 7) | Sends the confirmation and the acceptance to applicants, and alerts to you | Free up to 100 emails a day and 3,000 a month, one domain |
| **An authenticator app** | The one-time code for the review room | Free: Apple Passwords, 1Password, Google Authenticator |
| **An email inbox** you read, for example `privacy@joincircles.vip` | Privacy questions; printed in the notice | Whatever your mail costs now |

Nothing else: no form service and no CAPTCHA. Applicants get a confirmation, and an acceptance once you approve them. The decision itself is always yours.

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
3. Do the same with [202612170002_environment.sql](../supabase/migrations/202612170002_environment.sql). Then the same with [202612170003_review.sql](../supabase/migrations/202612170003_review.sql). And with [202612170004_operations.sql](../supabase/migrations/202612170004_operations.sql) and [202612170005_places.sql](../supabase/migrations/202612170005_places.sql). Run these five files in this order, once each. If Supabase offers to “enable RLS”, choose to run without changes: the files already do that.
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
6. **Integrations → Data API:** turn it **off**. The website doesn’t use it. (If you ever need it on, `intake` must not be under “Exposed schemas”.)

### What you just created

Everything lives in a private area of the database called `intake`, which Supabase's public API can't reach.

| Table | What it holds |
| --- | --- |
| `applications` | One row per application (fields below) |
| `history` | Every status change and private note: who, when, from, to, note |
| `admins` | Which logins may enter the review room |
| `emails` | Whether the confirmation, your alert and the acceptance were sent and delivered, per application |
| `problems` | How many submissions were turned away per day, and why. Totals only, kept 90 days |
| `tasks` | When the backup, the automatic deletion and the checks last worked |
| `audit` | The activity log: who opened, reviewed, exported or deleted what, and refused sign-ins. No names. Kept 12 months |
| `buckets` | Counters for the spam and sign-in limits. Scrambled addresses, valid for 15 minutes |
| `deployment` | The single `production` mark |

`applications` stores: full name, email (unique), WhatsApp, city, region, country and its code, role, industries, current work, website, note about the work, Instagram, LinkedIn, other profile, travel, how they found Circles, referral, motivation, interests, contribution, comments, status, time received, form and privacy notice versions, the time they acknowledged the notice, and whether they want news by email.

| Who | May do |
| --- | --- |
| Anyone on the internet | Nothing directly. They can only use the form, and the website checks every answer before storing it. The database then checks lengths, choices and formats again. |
| The website's user, `circles_web` | Add an application through one fixed function. It can't list, change or delete applications unless a verified reviewer is signed in, and it can't read who the reviewers are. |
| The backup’s user, `circles_backup` | Read everything, for the daily backup and for sending emails that failed. It can’t change anything. |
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

1. Press **Connect** at the top of the project, choose **Direct**, then **Transaction pooler**. Copy the URI. It looks like this:

   ```text
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-1-eu-west-2.pooler.supabase.com:6543/postgres
   ```

2. Change two things: `postgres.` at the start of the user name becomes `circles_web.`, and `[YOUR-PASSWORD]` becomes the *website* password from part 2. Keep the rest exactly as Supabase shows it:

   ```text
   postgresql://circles_web.abcdefgh:WEBSITE_PASSWORD@aws-1-eu-west-2.pooler.supabase.com:6543/postgres
   ```

## Part 5 · Connect the website (Vercel)

First read the privacy notice in [app/privacy/page.tsx](../app/privacy/page.tsx), or at `/privacy` in the local trial below. It promises deletion within 12 months, for example, and names Supabase, Vercel and Resend. **You are responsible for what it says**, so have it checked if you are unsure, and only then set `PRIVACY_APPROVED` to `yes`.

In Vercel open **joincircles → Settings → Environment Variables**. Add each one below, ticking **Production only**, not Preview or Development. Where Vercel asks for a type, choose **Secret** for passwords and keys.

| Name | Value |
| --- | --- |
| `DATA_ENV` | `production` |
| `DATABASE_URL` | The address from part 4 |
| `DATABASE_CA` | Open the certificate from part 1 in a text editor and paste all of it, including the BEGIN and END lines |
| `RATE_SECRET` | A new `openssl rand -hex 32` |
| `SUPABASE_URL` | `https://abcdefgh.supabase.co`, with your own project’s code, which is also in the address of the dashboard. No slash at the end |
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
2. **Domains → Add domain:** `joincircles.vip`, region **Ireland (eu-west-1)**. Leave click and open tracking off. Resend shows a few DNS records; keep the page open.
3. **Namecheap → Domain List → joincircles.vip → Manage → Advanced DNS → Host Records.** Add each record exactly as Resend shows it: a TXT record for `resend._domainkey` and CNAME records for `send` and `rsend`. In Namecheap the host is only the part before `.joincircles.vip`. Leave the existing records and **Mail Settings** as they are; they serve the website and your mail forwarding. If Resend shows you an MX record instead, stop and ask first: Namecheap only accepts one after switching off its forwarding.
4. Recommended, a TXT record with host `_dmarc` and value `v=DMARC1; p=none;`. It helps your mail be trusted.
5. In Resend press **Verify**. It can take from minutes to a few hours.
6. **API Keys → Create API key**, permission **Sending access**, only for this domain. It is shown once.
7. In Vercel, add these for **Production only**, then redeploy:

| Name | Value |
| --- | --- |
| `RESEND_API_KEY` | The key, starting with `re_` |
| `MAIL_FROM` | `Circles <hello@joincircles.vip>` |
| `NOTIFY_EMAIL` | Your own inbox, for the alerts |

8. Send one more fictional application. You should get a confirmation at the address you applied with, and an alert in your own inbox. Look in the spam folder too. Replies to the confirmation go to `PRIVACY_EMAIL`. Delete the application afterwards.

The alert contains the name, role and place, never the answers or the address of the review room.

## Part 8 · Backups, checks and the acceptance email

Every 15 minutes the website checks itself. Once a night it also makes an encrypted backup and deletes applications that are almost 12 months old. This part switches that on. It takes about 20 minutes and nothing in it costs money. You need a Mac with the project folder, and the certificate file from part 1.

**Order matters if applications are already open:** do steps 1 to 6 first and merge last. The website that is live now keeps working in between.

1. **Database.** If you haven’t yet, run [202612170004_operations.sql](../supabase/migrations/202612170004_operations.sql) in the SQL Editor, as in part 2. It adds to what is there and changes no application.
2. **The key.** In a terminal, in the project folder:

   ```sh
   npm ci
   npm run backup key
   ```

   The **private key** is now on your clipboard. Paste it into your password manager as *Circles backup key* right away. It is the only thing that can open a backup, and it can’t be recovered. Then add the public key from the screen to Vercel as `BACKUP_KEY`.
3. **The backup’s login.** This makes a password, waits while you run one line in Supabase, tests the connection and copies the result:

   ```sh
   npm run backup login ~/Downloads/prod-ca-2021.crt
   ```

   Add what is on your clipboard to Vercel as `BACKUP_DATABASE_URL`.
4. **The storage.** Vercel → project `joincircles` → **Storage → Create → Blob**. Choose access **Private** and region **Frankfurt (fra1)**; neither can be changed later, and the privacy notice names Frankfurt. Connect it to the project for **Production only**. Vercel adds `BLOB_STORE_ID` by itself.
5. **Delivery reports.** Resend → **Webhooks → Add**. Address `https://joincircles.vip/api/email-events`. Select `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.suppressed`, `email.complained` and `email.failed`. Copy the signing secret.
6. In Vercel you now have, all for **Production only**:

   | Name | Value |
   | --- | --- |
   | `BACKUP_KEY` | The public key, starting with `age1` |
   | `BACKUP_DATABASE_URL` | From step 3 |
   | `BLOB_STORE_ID` | Added by Vercel in step 4 |
   | `RESEND_WEBHOOK_SECRET` | From step 5, starting with `whsec_` |
   | `CRON_SECRET` | A new `openssl rand -hex 32` |
   | `LAUNCH_TIMEFRAME` | Optional. When access opens, as it should read in the acceptance email: `in early 2027`, `on 1 March 2027`. Without it the email says “in early 2027” |

7. Merge the reviewed change (or redeploy). Within about half an hour you receive a first “Circles this week” email, and the review room shows **Last backup** with a time.
8. **Prove that you can open it.** Vercel → **Storage → your store → `backups`**: download the newest file, then run this with its name. Paste the private key when asked.

   ```sh
   npm run backup check ~/Downloads/NAME.age
   ```

   It should say “Complete and readable” with the number of applications you expect. Delete the downloaded file. A backup you never opened is only a hope, so repeat this every few months.
9. **Try the acceptance email.** Apply with an address of your own, approve that application in the review room, and check that the email arrives and the review room says **Delivered**. Delete the application afterwards.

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
| “Not sent” or “Couldn’t be sent” under **Emails to the applicant** | Vercel → **Logs**, search `mail.`. A 403 means the domain isn't verified yet or the key is wrong. Then press **Send now** |
| “Email not delivered” in the list | The address refused the email, often because of a typing mistake. Look at the application for another way to reach them |
| “Backups and checks are off” | It names the settings that are missing (part 8). Redeploy after adding them |
| An alert that the backup isn’t working | Vercel → **Logs**, search `backup.failed`. What follows is the reason: `ENOTFOUND` means the wrong address: repeat step 3 with the **Transaction pooler**. A code such as `28P01` comes from the database login, “Vercel Blob” from the storage. Check `BACKUP_DATABASE_URL` and that the storage is still connected to the project. It is tried again by itself |
| “We couldn't confirm receipt” on the form | The database refused or is paused. Check the `production` mark and the website password (part 2). The applicant's answers stay in their browser |

## Reviewing applications

Open your bookmark and sign in with a one-time code. You are signed out after 30 minutes without activity. Filter by status, name, email, place, role or industry. Open an application to read it in full, set **Under review**, **Waitlisted**, **Approved** or **Declined**, and add private notes. **Approving sends the acceptance email**, once; no other status sends anything. No account is created yet; an approved application can later become a member account without retyping. More in [Operations](OPERATIONS.md).

## Try it on your own computer first

With Docker running and the Supabase CLI installed, from the project folder:

```sh
npm ci
npm run try
```

It builds the site, creates a throwaway database, and prints the address of the form, the review room and a reviewer login. The emails are caught locally and never sent. Use your browser's responsive mode for phone sizes. Ctrl-C deletes everything. It never touches production.
