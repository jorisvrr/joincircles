# Circles · Early membership handover

17 December 2026

**Ready to publish with applications closed.** The refined site, the production metadata and the migration set work together locally and in the browser suite. The domain joincircles.vip is connected to the Vercel project joincircles (verified by the founder). No hosted database, Auth user, live collection or paid service exists yet. The Vercel CLI was not signed in on the development machine, so the plan, environment variables and project settings were not inspected from here; [Deployment](DEPLOYMENT.md) lists what to check. See the [Refinement report](REFINEMENT_REPORT.md) for what changed and why.

## Experience

A centred brand page introduces Circles: the Orbit drawn from the app geometry, “Life, well connected.”, one sentence and a compact invitation to apply, under a faint midnight-blue light. The Orbit carries across into the application. The questions use a quiet editorial form; the introduction, the personal interludes and the receipt keep the app's full-screen character. See [Design system](DESIGN_SYSTEM.md) for the rejected alternatives.

The 14 groups allow going back, skipping optional questions, supplying referral context and editing individual responses. The review separates notice acknowledgement from email opt-in. The receipt appears only after confirmed storage. There is no account creation, booking, automated decision or time-to-response promise.

| Chromium desktop | WebKit phone |
| --- | --- |
| [Landing](screenshots/chrome-home.png) | [Landing](screenshots/iphone-home.png) |
| [Introduction](screenshots/chrome-intro.png) | [Introduction](screenshots/iphone-intro.png) |
| [Name](screenshots/chrome-question.png) | [Name](screenshots/iphone-question.png) |
| [Greeting](screenshots/chrome-greeting.png) | [Greeting](screenshots/iphone-greeting.png) |
| [Selection](screenshots/chrome-selection.png) | [Selection](screenshots/iphone-selection.png) |
| [Written answer](screenshots/chrome-written.png) | [Written answer](screenshots/iphone-written.png) |
| [Referral](screenshots/chrome-referral.png) | [Referral](screenshots/iphone-referral.png) |
| [Contact](screenshots/chrome-contact.png) | [Contact](screenshots/iphone-contact.png) |
| [Review](screenshots/chrome-review.png) | [Review](screenshots/iphone-review.png) |
| [Receipt](screenshots/chrome-received.png) | [Receipt](screenshots/iphone-received.png) |
| [Review room](screenshots/chrome-dashboard.png) | [Review room](screenshots/iphone-dashboard.png) |
| [Application detail](screenshots/chrome-detail.png) | [Application detail](screenshots/iphone-detail.png) |

These captures use fictional applicants on a local test database. Instagram links point to the official @circles.private account.

### Research

- The supplied iOS screens, native colour catalog and Orbit geometry established the palette, typography, question flow and review hierarchy. No Xcode archives, source files or original screenshots are included.
- The supplied Blue Hour captures informed single-question pacing and restraint. [Blue Hour](https://bluehour.vip/) returned no usable text and [A Main Levée Board](https://www.instagram.com/amainlevee.board/) was inaccessible. No independent visual assessment of those live pages is claimed.
- [Apple accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility) supported native controls, touch targets, alternatives to gestures and a static reduced-motion state.

## Engineering

[Next.js App Router](https://nextjs.org/docs/app/getting-started/installation), React, TypeScript, shared Zod schemas and Postgres.js. CSS and SVG handle the limited motion and visual system without adding Tailwind or Motion dependencies. A separate server API uses the [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) with prepared statements disabled. This approach supports real PostgreSQL integration tests and narrowly scoped grants without a service-role key. Supabase Auth is the intended hosted identity provider. The reviewer interface supports a filtered queue, counts, benefit distributions, private history, manual status updates, batch CSV and deliberate deletion.

SQL checks, [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security), deployment labels and transaction-local authorisation protect data. The server verifies each reviewer through Auth. Intake has rate limits using the [provider IP](https://vercel.com/docs/headers/request-headers), duplicate controls, a honeypot and idempotent retries. CSV uses [spreadsheet formula precautions](https://community.owasp.org/attacks/CSV_Injection). See [Backend](BACKEND.md) for trust assumptions, residual risks and recovery.

For iOS, retain the application UUID and add a separate invitation, verified identity and one-time activation transaction. Authorisation for profiles, gatherings, conversations and concierge records should be independent of staff review.

## Verification

- Node 24, production build, TypeScript and four automated unit tests passed.
- Both migrations applied to a fresh local PostgreSQL 17 cluster. Ten Playwright cases passed across Chromium and WebKit, including the new checks for browser Back between questions, Enter to continue, interludes, status tabs, the Orbit handover, Instagram links, metadata, robots, sitemap and the not-found page. Real database writes, forced failure by revoking execute permission, network abort, retry, concurrent replay, changed payload, duplicate email, rate limiting, database checks, RLS and denied mutations were exercised.
- Browser tests included navigation, optional skips, reload, invalid email, international phone input, autofill attributes, conditional referral reset, edits, acknowledgement, sign-in and denial, combined filters, private notes, status, export, erasure, sign-out and anonymous API denial. Auth used a loopback protocol fixture. No hosted credentials were used.
- Automated axe checks passed for the tested landing, introduction, selection, review, privacy and login states. Keyboard entry from the landing, reduced motion and smaller viewport changes were exercised. WebKit phone emulation used 390×844, with layout checks at 320×568, 375×643, 430×932 and desktop sizes. Renders led to tighter short-screen spacing and a centred close control. The local closed endpoint returned 503 and stored=false.
- Remaining checks include physical iPhone Safari and Instagram, notch and home indicator, actual software keyboard and autofill suggestions, VoiceOver, hosted signup restrictions, TLS pooler, reviewer sessions, deployment protection, real backup restoration, load and provider logs. Automated accessibility scans cover only the tested states. GitHub workflow configuration is included. Check the PR for the current remote result.

## Cost envelope

The target is **€0 incremental per month** excluding domains. No paid services have been activated. Prices below are provider USD list prices before taxes and exchange rate effects. Recheck quotas, terms and current team usage at setup.

| Service | Included and constraints | Decision point |
| --- | --- | --- |
| [Supabase Free](https://supabase.com/pricing) | Two active free projects subject to account limits, 500 MB database per project, 5 GB egress and 50,000 monthly active Auth users under applicable allowances. Only reviewers sign in. | Watch storage and egress at 70% of quota. Consider Pro from $25/month for uptime, capacity or managed daily backups. |
| [Supabase inactivity](https://supabase.com/docs/guides/platform/free-project-pausing) and [backups](https://supabase.com/docs/guides/platform/backups) | Low activity over seven days may pause the project. Current documentation lists a one-year on-platform restore window. Free needs independent logical exports. | Run encrypted backups and check health before campaigns. A pause can stop applications. Pro includes seven days of daily backups. |
| [Vercel](https://vercel.com/pricing) | The project **joincircles** exists; its plan was not visible from here. Hobby is restricted to personal non-commercial use. [Hobby allowances](https://vercel.com/docs/plans/hobby) include 1 million invocations and 4 active CPU hours monthly. Treat this membership venture as commercial unless Vercel confirms otherwise. | Use an existing eligible paid team within its allowances, with spend controls. Pro starts at $20/month with $20 included usage credit. A new subscription or overage requires approval. |

[Supabase terms](https://supabase.com/terms) contemplate internal business use subject to the order and restrictions. No blanket personal-use-only condition was identified for standard hosted PostgreSQL. Verify the actual plan, DPA coverage and subprocessor terms before collection. Do not rely on an unrelated free product's terms.

If existing Vercel hosting is ineligible, keep the review local for free. Another option to evaluate is [Cloudflare Workers Free](https://developers.cloudflare.com/workers/platform/limits/) with 100,000 requests per day and 10 ms CPU per request. That would require adapter, IP handling, environment, database connectivity and performance work plus fresh commercial and privacy checks. No alternative host has been configured.

## Founder decisions before launch

1. Confirm the legal controller, contact address, monitored privacy email, intended jurisdiction and applicable age policy. (Domain joincircles.vip and Instagram @circles.private are confirmed and configured.)
2. Review the draft notice with a qualified adviser. Confirm pre-contract necessity for required questions, legitimate interests and balancing for reviews, referrals and abuse controls, and separate revocable consent for updates. Assess indirect notice to named referrers and a code-only alternative. No email delivery service is included.
3. Approve or revise the proposed maximum 12-month application retention, 30-day backup expiry and operational erasure procedure. These periods reflect a proposed internal policy. Assign responsibility for enforcement. Check hosting and Auth log retention separately.
4. Verify processor contracts, international transfers and safeguards, hosting regions, security access, consent withdrawal and rights handling. Update the policy and version before real use. Refer to the [European Commission](https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en), [EDPB rights guide](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en) and [Dutch retention guidance](https://autoriteitpersoonsgegevens.nl/nl/over-privacy/persoonsgegevens/bewaren-van-persoonsgegevens).
5. Follow [Deployment](DEPLOYMENT.md), verify [Operations](OPERATIONS.md), then explicitly approve publication (merge into main, applications closed) and, separately, collection (`INTAKE=live`).
