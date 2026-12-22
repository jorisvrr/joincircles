# Production readiness

Where Circles stands on 22 December 2026. **Built** means written and covered by automated tests on a local copy of the real stack. It does not mean tried on a phone, or by a person who didn’t build it. Those are separate lines below.

## Status by area

| Area | State |
|---|---|
| Public site and applications | Live |
| Emails to applicants | Live |
| Application retention and deletion | Live, tested. The first automatic deletion falls due in December 2027 |
| Visits counted by Vercel | Live, public pages only (the review room is no longer counted) |
| Encrypted daily backup | Live code, **not yet confirmed in production** |
| Encrypted copies of photos | Built, tested locally. Restoring from Vercel’s storage itself is untested |
| City suggestions and country | Live, tried on an iPhone by the founder |
| Member platform, invitations, review room sections | Live, closed: only the founder has an account, used on a Mac and as the installed iPhone app |
| Verification and Affiliate role, desktop layouts (side-by-side messages, a right-hand column), speed work | Live, closed, since 22 December 2026: SQL file run and checked first, then merged. Checked by the founder on a Mac, the installed iPhone app and in the review room. Only the founder is verified; no Affiliates. [How to go back](PLATFORM.md#update-verification-affiliates-and-the-refinement-clauderefine) |
| Single-use invitation links | Built and tested locally, on branch `claude/invite-links`. Not in production: it needs its SQL file run first, then the founder's review and merge. [Steps](PLATFORM.md#update-invitation-links-claudeinvite-links) |
| Concierge | Code complete, turned off. Members see “Available soon.” |
| Stories, native app connection | Not started, on purpose |

## Before anything of the platform goes live

- [x] The visits fix is merged, so the review room’s address no longer reaches Vercel.
- [ ] The review room shows a **Last backup**, and `npm run backup check` opens that file.
- [x] The city field is merged, with its SQL file run first.
- [ ] The founder has read and approved the [members’ privacy notice](../app/app/privacy/page.tsx), including erasing revoked accounts after 90 days. Consider having a lawyer read it: a membership can reveal a lot about a person.
- [x] The steps under [Opening it](PLATFORM.md#opening-it-step-by-step), 1 to 6.

## Before testers

- [ ] **Vercel on a plan for commercial use.** Hobby doesn’t allow it.
- [ ] **Supabase:** decide about the paid plan. The free one pauses after a week without activity, has no backups of its own, and holds 1 GB of photos. The checks every 15 minutes keep it active. For 20 testers it is enough, with our own backup confirmed.
- [ ] A full round on real devices: iPhone Safari, the installed app with notifications, an Android phone with Chrome, Instagram’s browser (join and sign in), and Safari and Chrome on a Mac.
- [ ] Two real accounts that connect, talk, send a photo, and block each other.
- [ ] An invitation link sent by Instagram message opens and works in Instagram's own browser, on an iPhone and on an Android phone.
- [ ] Invitation, code and password emails arrive in Gmail, Apple Mail and Outlook, and not in spam. Resend’s free plan sends 100 emails a day.
- [ ] A restore into a second, temporary Supabase project, from a real production file, photos included.
- [ ] Check that GitHub emails you about failed workflows (GitHub, Settings, Notifications, Actions). The outside check in `.github/workflows/uptime.yml` starts once this branch is merged.
- [ ] Approve the [house rules](../app/app/rules/page.tsx), and decide who answers a report within a day ([how](OPERATIONS.md#reports-and-moderation)).

## Before the official opening

- [ ] The points that came out of the [two weeks of testing](BETA_TEST_PLAN.md).
- [ ] A security test by someone else. The checks so far were done by the same hands that built it.
- [ ] A higher email plan if invitations go out in large groups.
- [ ] Turn off **Private beta**.

## What was tested, and how

| Kind | What | Result |
|---|---|---|
| Unit tests | Validation, dates, links, usernames, emails, monitoring | 29 passed |
| Database tests | Each role against each table and function: outsiders, invited, active, suspended, blocked, staff; verification and the Affiliate role; invitation links (only staff make them, opening changes nothing, only the invited address, wrong codes lock, exactly once also when two try at the same moment, a plain membership, withdrawn, expired and replaced links, retention); no table or view gives more rights than it should | 43 passed |
| Automated browsers | Chromium at desktop size and WebKit at iPhone size, against a local Supabase, with several accounts at once in separate browsers; since this update also the side-by-side inbox and that signing out leaves nothing private in the browser | 50 passed, 2 skipped on purpose (each checks something only the other browser has). In one earlier full run, step 9 of the journey (message requests) failed once; it hasn’t come back in any run since, on 22 December included. Its cause is still unknown; the step now records what both browsers showed and the relevant rows if it fails again |
| Earlier version | The code that is live now, against a database with all new migrations: an application, its emails, the schedule, a backup that opens, the review room’s sign-in | Passed |
| Earlier version, this update | The code live on 22 December (`7c329d8`), its whole browser suite, against a database with `202612220001_marks.sql` applied | 50 passed, 2 skipped on purpose |
| Invitation links | Making links three ways (emailed to an applicant, copied for an applicant, open for anyone), a withdrawn and an unknown link, accepting with a wrong code and a short password, onboarding to Today, the used link afterwards, the new member's rights; in both browsers, with accessibility checks | Part of the 50 passed, 2 skipped |
| Undoing this update | The undo script on a migrated database, compared with a database that never had the file, then the file applied again; also with 29 fictional members, one of them an Affiliate | Same structure as before, no member, post or message lost, and again 1 verified, 0 Affiliates |
| Earlier version, invitation links | The code live on 22 December (`02e7ccc`), its whole browser suite, against a database with `202612220002_invitations.sql` applied | 50 passed, 2 skipped on purpose |
| Undoing invitation links | The undo script on a migrated database, compared with one that never had the file, then the file applied again; also with a member who joined by a link | Same structure as before and after; the member, their profile and their sign-in records stay |
| Widths | 18 screens at 16 widths from 320 to 1920 px (including 959/960, 1100 and 1199/1200 around the new layouts), in Chromium and WebKit: nothing wider than the screen, no page errors | 576 renders, passed |
| Visits | Which pages load Vercel’s counting script, and what a counted address may contain | Only `/`, `/apply`, `/privacy`, without query |
| In the browser runs | Accessibility rules (WCAG 2.1 AA) on the main screens, losing the connection while sending, a restore after losing everything (photos included), another time zone than the server’s | Passed |
| Simulated only | Phone sizes, touch, the phone keyboard | Not the same as a phone |
| Slow connection, simulated | 1.6 Mbit/s with 150 ms delay and a phone four times slower than a Mac: first visit to the home page, the form, login and Today | 1.4–2.1 s until readable, 190–310 KB. Each page after that 0.25–0.6 s |
| Real devices | City field on an iPhone, by the founder. The platform on the founder’s Mac and as the installed iPhone app with notifications allowed, by the founder | Works |
| **Not done** | The platform on an Android phone or by anyone but the founder, this update on any real device, a push notification actually arriving on a phone, Instagram’s browser, Outlook for Windows, a real slow connection, many members at once, restoring photos from Vercel’s storage, production itself | |

## Known limits

- Messages aren’t end-to-end encrypted.
- Replies go one level deep. No video, voice, calls or group conversations.
- Notifications on an iPhone need Circles on the home screen. That is Apple’s rule.
- Searching is plain text on a small directory. Beyond a few thousand members it needs indexes and measuring.
- The app’s pages need a connection. What you typed stays; what you hadn’t opened isn’t there.
- Everything is in English.
