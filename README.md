# Circles

**circles** — Life, well connected. The public entrance at [joincircles.vip](https://joincircles.vip) ([@circles.private](https://www.instagram.com/circles.private/)). The website collects membership applications for human review. The native app, identities and concierge services remain separate.

- `/` is the brand page: the Orbit, “Life, well connected.” and one invitation to apply.
- `/apply` holds the introduction, 14 questions with two personal interludes, an editable review and the receipt. While applications are closed in production it says so and links to Instagram.
- `/privacy` explains collection and rights. On the public site it shows a holding text until the notice is approved.
- The founders' review room has a private address, set per environment as `REVIEW_PATH` and never written in this repository. It asks for a password and a one-time code; records are fetched only for a listed reviewer. Approving someone there emails them an acceptance.
- `/api/upkeep` runs on a schedule: checks with alerts, encrypted daily backups, deletion after 12 months. See [Operations](docs/OPERATIONS.md#backups).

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

To try the whole journey with a throwaway database, start Docker and run `npm run try`. It prints the addresses and a reviewer login, and removes everything on Ctrl-C.

## Verification

```sh
npm test
npm run build
npm run typecheck
npm run start -- -H 127.0.0.1
```

For browser integration tests, stop the server above and use a **new disposable local PostgreSQL 17 cluster** with psql, OpenSSL and Bash. The suite clears its test tables, tests permissions and changes grants. Never use a shared database. The example uses Docker for isolation. The output log about storage being unavailable is expected during the forced write failure.

```bash
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres PGDATABASE=postgres
export PGPASSWORD="$(openssl rand -hex 24)"
docker run --name circles-test --rm -d -e POSTGRES_PASSWORD="$PGPASSWORD" -p 127.0.0.1:55432:5432 postgres:17
until pg_isready -q; do sleep 1; done
for f in supabase/migrations/*.sql; do psql -X -v ON_ERROR_STOP=1 -f "$f"; done
source tests/local-env.sh
node node_modules/@playwright/test/cli.js install chromium webkit --only-shell
npm run build
npm run e2e
docker stop circles-test
```

Run in a fresh shell and close it afterwards. On Linux, add --with-deps to the Playwright install. Ports 3381 and 3382 must be free. Set CAPTURE=1 during the tests to regenerate the screenshots in docs/screenshots from the fictional test data. The local Auth protocol fixture is test-only. Never deploy it. The same setup runs in [GitHub Actions](.github/workflows/checks.yml) with a PostgreSQL service.

## Handover

[Final brief](docs/FINAL_BRIEF.md) · [Refinement report](docs/REFINEMENT_REPORT.md) · [Design](docs/DESIGN_SYSTEM.md) · [Emails](docs/EMAILS.md) · [Database and security](docs/BACKEND.md) · [Opening applications](docs/OPENING_APPLICATIONS.md) · [Deployment and launch](docs/DEPLOYMENT.md) · [Operations and review room](docs/OPERATIONS.md)

Merging into `main` deploys production on Vercel. Applications stay closed until the production database, privacy details and `INTAKE=live` are configured — see [Deployment](docs/DEPLOYMENT.md).
