# Circles

**circles** — Life, well connected. The public entrance at [joincircles.vip](https://joincircles.vip) ([@circles.private](https://www.instagram.com/circles.private/)) and, on the `claude/platform` branch, the member platform: a mobile-first web app and installable PWA on Supabase (Auth, Realtime, Storage, Postgres with row-level security). The native iOS app stays a separate project.

- `/` is the brand page: the Orbit, “Life, well connected.” and one invitation to apply.
- `/apply` holds the introduction, 14 questions with two personal interludes, an editable review and the receipt. While applications are closed in production it says so and links to Instagram.
- `/privacy` explains collection and rights. On the public site it shows a holding text until the notice is approved.
- `/admin` is the founder dashboard: applications, invitations, members, the concierge queue, reports and gatherings, and aggregate figures. Every change is audited; members' messages are never shown.
- `/today`, `/network`, `/concierge`, `/plans`, `/search`, `/messages`, `/gatherings`, `/notifications`, `/people/@handle` and `/account` are the member platform, closed unless the platform is configured ([Architecture](docs/ARCHITECTURE.md)). `/join/…` opens an invitation.

Brand values (name, tagline, description, domain, Instagram) live in [lib/site.ts](lib/site.ts). Change them there and every page, metadata tag, robots rule and sitemap entry follows.

## Run locally

Use Node 24 and npm. From this checkout run

```sh
npm ci
cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1
```

Open [localhost](http://127.0.0.1:3000). With blank credentials you can explore the form through review; the submit button stays disabled and the pages are marked as a preview. For working storage and sign-in use a separate development database and Auth project following [Deployment](docs/DEPLOYMENT.md), with DATA_ENV=development and INTAKE=test. Use fictional details only. Do not copy production data into development.

The app uses Next.js App Router, React, TypeScript, CSS, Zod, Postgres.js and the Supabase Auth HTTP API. The lockfile pins the dependency tree. No design tool, external font, AI service or payment account is required.

## Verification

```sh
npm test
npm run build
npm run typecheck
npm run start -- -H 127.0.0.1
```

For the database and browser tests use the **local Supabase stack** only (Docker, the Supabase CLI, psql and OpenSSL). The suites create fabricated people, change grants and clear test tables. Never point them at a hosted or shared project: the setup script refuses anything but 127.0.0.1.

```bash
supabase start -x edge-runtime,logflare,vector,imgproxy,supavisor,studio,postgres-meta
supabase db reset                 # a clean database with every migration applied
npm run test:db                   # row-level security and staff functions, in rolled-back transactions
source tests/local-env.sh         # throwaway keys and passwords, the fictional founder, VAPID keys
node node_modules/@playwright/test/cli.js install chromium webkit --only-shell
npm run build
npm run e2e                       # Chromium desktop and WebKit iPhone
supabase stop
```

Run it in a fresh shell and close it afterwards; run `supabase db reset` again before repeating `source tests/local-env.sh`. On Linux add --with-deps to the Playwright install. Port 3381 must be free. Invitation and sign-in emails land in the local Mailpit inbox at http://127.0.0.1:54324. Set CAPTURE=1 to regenerate the screenshots in docs/screenshots from fictional data. [GitHub Actions](.github/workflows/checks.yml) runs the same steps. Details are in [Testing](docs/TESTING.md).

## Handover

[Final brief](docs/FINAL_BRIEF.md) · [Refinement report](docs/REFINEMENT_REPORT.md) · [Design](docs/DESIGN_SYSTEM.md) · [Database and security](docs/BACKEND.md) · [Deployment and launch](docs/DEPLOYMENT.md) · [Operations and review room](docs/OPERATIONS.md)

Merging into `main` deploys production on Vercel. Applications stay closed until the production database, privacy details and `INTAKE=live` are configured — see [Deployment](docs/DEPLOYMENT.md).
