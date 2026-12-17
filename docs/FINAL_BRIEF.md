# Circles · Early membership handover

17 December 2026

**Ready for review.** The site and migration set work together locally. No live collection, production release, paid infrastructure, hosted Auth user or cloud database was created. GitHub is the source repository. The Vercel CLI was signed out, so the existing plan, project, hosted preview and production settings remain unverified.

## Experience

One screen introduces Circles. The Orbit is drawn from the app geometry with a blue point, framed by an engraving derived from the membership card. The central line and two-line mobile treatment won out over a simpler welcome or full card composition. See [Design system](DESIGN_SYSTEM.md) for all three concepts.

The 14 groups allow going back, skipping optional questions, supplying referral context and editing individual responses. The review separates notice acknowledgement from email opt-in. The receipt appears only after confirmed storage. There is no account creation, booking, automated decision or time-to-response promise.

| Chromium desktop | WebKit phone |
| --- | --- |
| [Landing](screenshots/chrome-home.png) | [Landing](screenshots/iphone-home.png) |
| [Introduction](screenshots/chrome-intro.png) | [Introduction](screenshots/iphone-intro.png) |
| [Question](screenshots/chrome-question.png) | [Question](screenshots/iphone-question.png) |
| [Review](screenshots/chrome-review.png) | [Review](screenshots/iphone-review.png) |
| [Receipt](screenshots/chrome-received.png) | [Receipt](screenshots/iphone-received.png) |

These captures show a fictional application and a test Instagram setting. With no verified handle configured, the website omits external Instagram links.

### Research

- The supplied iOS screens, native colour catalog and Orbit geometry established the palette, typography, question flow and review hierarchy. No Xcode archives, source files or original screenshots are included.
- The supplied Blue Hour captures informed single-question pacing and restraint. [Blue Hour](https://bluehour.vip/) returned no usable text and [A Main Levée Board](https://www.instagram.com/amainlevee.board/) was inaccessible. No independent visual assessment of those live pages is claimed.
- [Apple accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility) supported native controls, touch targets, alternatives to gestures and a static reduced-motion state.

## Engineering

[Next.js App Router](https://nextjs.org/docs/app/getting-started/installation), React, TypeScript, shared Zod schemas and Postgres.js. CSS and SVG handle the limited motion and visual system without adding Tailwind or Motion dependencies. A separate server API uses the [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) with prepared statements disabled. This approach supports real PostgreSQL integration tests and narrowly scoped grants without a service-role key. Supabase Auth is the intended hosted identity provider. The reviewer interface supports a filtered queue, counts, benefit distributions, private history, manual status updates, batch CSV and deliberate deletion.

SQL checks, [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security), deployment labels and transaction-local authorisation protect data. The server verifies each reviewer through Auth. Intake has rate limits using the [provider IP](https://vercel.com/docs/headers/request-headers), duplicate controls, a honeypot and idempotent retries. CSV uses [spreadsheet formula precautions](https://community.owasp.org/attacks/CSV_Injection). See [Backend](BACKEND.md) for trust assumptions, residual risks and recovery.

For iOS, retain the application UUID and add a separate invitation, verified identity and one-time activation transaction. Authorisation for profiles, gatherings, conversations and concierge records should be independent of staff review.

## Verification

- Node 24, production build, TypeScript and four automated unit tests passed. npm audit reported zero known vulnerabilities at the time checked.
- Both migrations applied to a fresh local PostgreSQL 17 cluster. Eight Playwright cases passed across Chromium and WebKit. Real database writes, forced failure by revoking execute permission, network abort, retry, concurrent replay, changed payload, duplicate email, rate limiting, database checks, RLS and denied mutations were exercised.
- Browser tests included navigation, optional skips, reload, invalid email, international phone input, autofill attributes, conditional referral reset, edits, acknowledgement, sign-in and denial, combined filters, private notes, status, export, erasure, sign-out and anonymous API denial. Auth used a loopback protocol fixture. No hosted credentials were used.
- Automated axe checks passed for the tested landing, introduction, selection, review, privacy and login states. Keyboard entry from the landing, reduced motion and smaller viewport changes were exercised. WebKit phone emulation used 390×844, with layout checks at 320×568, 375×643, 430×932 and desktop sizes. Renders led to tighter short-screen spacing and a centred close control. The local closed endpoint returned 503 and stored=false.
- Remaining checks include physical iPhone Safari and Instagram, notch and home indicator, actual software keyboard and autofill suggestions, VoiceOver, hosted signup restrictions, TLS pooler, reviewer sessions, deployment protection, real backup restoration, load and provider logs. Automated accessibility scans cover only the tested states. GitHub workflow configuration is included. Check the PR for the current remote result.

## Cost envelope

The target is **€0 incremental per month** excluding domains. No paid services have been activated. Prices below are provider USD list prices before taxes and exchange rate effects. Recheck quotas, terms and current team usage at setup.

| Service | Included and constraints | Decision point |
| --- | --- | --- |
| [Supabase Free](https://supabase.com/pricing) | Two active free projects subject to account limits, 500 MB database per project, 5 GB egress and 50,000 monthly active Auth users under applicable allowances. Only reviewers sign in. | Watch storage and egress at 70% of quota. Consider Pro from $25/month for uptime, capacity or managed daily backups. |
| [Supabase inactivity](https://supabase.com/docs/guides/platform/free-project-pausing) and [backups](https://supabase.com/docs/guides/platform/backups) | Low activity over seven days may pause the project. Current documentation lists a one-year on-platform restore window. Free needs independent logical exports. | Run encrypted backups and check health before campaigns. A pause can stop applications. Pro includes seven days of daily backups. |
| [Vercel](https://vercel.com/pricing) | Hobby is restricted to personal non-commercial use. [Hobby allowances](https://vercel.com/docs/plans/hobby) include 1 million invocations and 4 active CPU hours monthly. Treat this membership venture as commercial unless Vercel confirms otherwise. | Use an existing eligible paid team within its allowances, with spend controls. Pro starts at $20/month with $20 included usage credit. A new subscription or overage requires approval. |

[Supabase terms](https://supabase.com/terms) contemplate internal business use subject to the order and restrictions. No blanket personal-use-only condition was identified for standard hosted PostgreSQL. Verify the actual plan, DPA coverage and subprocessor terms before collection. Do not rely on an unrelated free product's terms.

If existing Vercel hosting is ineligible, keep the review local for free. Another option to evaluate is [Cloudflare Workers Free](https://developers.cloudflare.com/workers/platform/limits/) with 100,000 requests per day and 10 ms CPU per request. That would require adapter, IP handling, environment, database connectivity and performance work plus fresh commercial and privacy checks. No alternative host has been configured.

## Founder decisions before launch

1. Confirm the legal controller, contact address, monitored privacy email, official Instagram handle, intended jurisdiction and applicable age policy.
2. Review the draft notice with a qualified adviser. Confirm pre-contract necessity for required questions, legitimate interests and balancing for reviews, referrals and abuse controls, and separate revocable consent for updates. Assess indirect notice to named referrers and a code-only alternative. No email delivery service is included.
3. Approve or revise the proposed maximum 12-month application retention, 30-day backup expiry and operational erasure procedure. These periods reflect a proposed internal policy. Assign responsibility for enforcement. Check hosting and Auth log retention separately.
4. Verify processor contracts, international transfers and safeguards, hosting regions, security access, consent withdrawal and rights handling. Update the policy and version before real use. Refer to the [European Commission](https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en), [EDPB rights guide](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en) and [Dutch retention guidance](https://autoriteitpersoonsgegevens.nl/nl/over-privacy/persoonsgegevens/bewaren-van-persoonsgegevens).
5. Follow [Deployment](DEPLOYMENT.md) with separate preview and production credentials, verify [Operations](OPERATIONS.md), then explicitly approve both publication and collection. Automatic main deployments are disabled in this branch.
