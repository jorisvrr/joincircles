# Refinement report

17 December 2026 · branch `claude/refinement`, built on Codex's `codex/membership` (db04b46), which stays intact as the baseline.

## Summary

The website was refined from a working prototype into a launch-ready public entrance for joincircles.vip. The landing page became an independent brand page. The application questions became a quiet editorial web form. The full-screen moments from the iOS app were kept and extended with two personal interludes. The review room was redesigned with every function kept. The backend architecture, schema and migrations are unchanged. All changes were verified in real Chromium and WebKit renders and by the browser test suite against a disposable PostgreSQL database.

## Baseline audit (Codex)

- **Landing.** A saturated blue disc and engraved rosette around the Orbit, headline “Good company opens doors.” Strong, but closer to a luxury advertisement than to the app.
- **Form.** Native-iOS styling on the web: large titles, filled input containers, card-style choices, a pinned full-width Continue, browser-default radio and checkbox glyphs, sticky hover colours after taps on phones.
- **Flow.** No acknowledgement after the name or a referral; a generic receipt; `confirm()` for discarding, which some in-app browsers suppress.
- **Review room.** Blue links everywhere, no status overview, a long undifferentiated detail page, a header alignment bug on the sign-in card.
- **Backend.** Sound: parameterised SQL, RLS with a narrow runtime role, idempotent intake, rate limiting, honeypot, formula-safe CSV, release gates. Findings are listed under Security.

## Design decisions

Directions were compared as real browser screenshots on a 390 × 844 WebKit phone and a 1440 × 900 Chromium desktop.

| Area | Options | Chosen |
| --- | --- | --- |
| Landing | Centred Orbit with midnight-blue light · engraved centrepiece with large wordmark · left-aligned editorial | **Centred Orbit** (founder's choice): intimate, recognisably Circles |
| Questions | Underlined fields and hairline rows · bordered fields and boxed lists | **Underlined and hairline**: furthest from app containers, closest to the Blue Hour restraint |

The landing was then refined: optical centring (the group sits above the geometric middle), a phone-only two-line headline stack, wider gutters on large screens and a view transition that carries the Orbit into the application without redrawing it. See [Design system](DESIGN_SYSTEM.md).

## Application flow

- **Order.** Name and location now come first, then role, worlds, work, links, travel, source and referral, motivation, benefits, contribution, contact and comments. This lets the flow greet the applicant by first name early.
- **Data impact: none.** The reorder and rewording are presentation only. Field names, validation ([lib/application.ts](../lib/application.ts)), the form version, the notice version, the database schema and the migrations are unchanged. Drafts saved under the old order are ignored once (draft key layout 2), so nobody resumes into a shuffled sequence.
- **Interludes.** “Good to meet you, {first name}.” after the name; “You’re well connected.” after a referral is named. Both are full-screen story moments.
- **Receipt.** “Thank you, {first name}.” with a Submitted · Review · Decision timeline, and a link to Instagram.
- **Navigation.** Every question is a browser-history entry. Back, the iOS edge swipe and Instagram's back arrow move between questions; after sending, Back leaves the flow instead of reopening answers. Enter continues on desktop.
- **Discard** is an inline confirmation, not `confirm()`.
- **Closed production state.** When applications are closed on the public site, the introduction says so and links to Instagram instead of letting visitors fill in answers they cannot send.

## Review room

Rebuilt with every function retained: sign-in, list, search, filters, status tabs with live counts, interests distribution, detail grouped by Profile / Work / Circles / Contact / Record, private review panel, history, CSV export in batches, two-step deletion and sign-out. No scoring was added.

## Security and backend

- **Kept.** Architecture, schema, RLS, grants, idempotency, rate limits, honeypot, release gates.
- **Added: status counts.** One grouped, parameterised query for the status tabs.
- **Added: session hygiene.** A password session that is valid in Supabase but not on the allowlist is now signed out at Supabase immediately.
- **Added: headers.** HSTS, COOP and CORP on every response. `X-Robots-Tag: noindex` on /admin and /api, and on every page of previews and local builds.
- **Confirmed: environment isolation.** A preview or local build holding production credentials is refused twice: once by the matching `DATA_ENV` check, and once by the database's own environment label inside Postgres. Production can only be “live” or “closed”, never “test”.
- **Fixed: Back reloaded the page.** The flow's first history write ran before Next.js had patched `history`, which removed the router's markers. Back then reloaded the whole page. History entries now keep the router's state, so Back is an instant in-page step with no network request.
- **Residual: inline scripts.** `'unsafe-inline'` for scripts remains in the CSP; removing it requires per-request nonces.
- **Residual: duplicate emails.** The generic 409 for a duplicate email can still hint that an address applied before.

## Production preparation

- **Brand config.** Brand values are centralised in [lib/site.ts](../lib/site.ts): name, tagline, description, domain joincircles.vip and Instagram @circles.private.
- **Metadata.** Title “Circles — Life, well connected.”, description, canonical URLs, Open Graph and Twitter cards, a branded 1200 × 630 share image, the Orbit favicon (SVG and ICO), an Apple touch icon and theme colours.
- **Indexing.** `robots.txt` and `sitemap.xml` cover public pages only. Previews and local builds are never indexable.
- **Error pages.** Branded not-found, error and global-error pages.
- **Vercel.** `vercel.json` no longer blocks deployments from `main`, so an approved merge publishes production. The www → apex direction is set in Vercel's domain settings, deliberately not in code, to avoid redirect loops.

## Performance and accessibility

Lighthouse (mobile emulation, production build, local):

| Page | Performance | Accessibility | Best practices | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- |
| / | 99 | 100 | 96 | 2.2 s | 0 | 50 ms |
| /apply | 99 | 100 | 96 | 2.1 s | 0 | 40 ms |
| /privacy | 100 | 100 | 96 | 1.9 s | 0 | 20 ms |

The SEO score locally is 60 only because local builds are deliberately `noindex`. Best practices flags the CSP blocking Lighthouse's own injected script. axe (WCAG 2.1 AA) passes on every tested state: landing, intro, name, greeting, review, receipt, privacy, sign-in, dashboard, detail and not-found. The tests wait for entrance fades to settle so contrast is judged on final colours. Layouts were checked at 320 × 568, 375 × 643/667, 390 × 844, 430 × 932, 768 × 1024, 1280 × 720, 1366 × 768, 1440 × 900 and 1920 × 1080 with no horizontal overflow.

## Testing

- **Suites.** `npm test`: 4/4. `npm run typecheck`: clean. `npm run build`: clean. Browser suite: 10/10 on Chromium desktop and WebKit iPhone emulation against a disposable PostgreSQL 17 cluster.
- **New coverage.** The Orbit handover; browser Back between questions with answers kept; reload recovery; Enter to continue; both interludes; the referral reset; editing from review; missing acknowledgement; network failure and retry; forced storage failure; Back after sending; status tabs and counts; the two-step deletion; Instagram links on the landing and receipt; title, description, canonical, Open Graph and Twitter tags; icons; robots; sitemap; noindex headers; the not-found page.
- **Manual checks.** Every screen was reviewed in real renders. The unconfigured production state was also checked: /apply closed with the Instagram button, /privacy holding text, /admin unavailable, API returning 503.
- **Not tested.** No physical iPhone, no Instagram in-app browser on a device, no VoiceOver, no hosted Supabase, Vercel or TLS pooler. These remain on the launch checklist.

## Screenshots

[Current set](screenshots) · [Codex baseline](screenshots/before) · [Before/after comparisons](screenshots/compare). All show fictional data on a local test database.

## Infrastructure and cost

No paid service was created. The two free tiers carry real limits:

- **Vercel Hobby is non-commercial only.** A membership business very likely needs Pro, at $20 per month per member.
- **Supabase Free pauses inactive projects and has no downloadable backups.** A paused project stops intake until it is restored, and backups must be made manually. Supabase Pro ($25 per month) removes both limits.

Details and decision points are in the [final brief](FINAL_BRIEF.md#cost-envelope) and [Deployment](DEPLOYMENT.md#7-limits-of-the-free-tiers).
