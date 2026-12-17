# Circles

The public entrance to Circles. The website collects applications for human review. The native app, identities and commercial services remain separate.

- `/` shows the Orbit and early membership introduction.
- `/apply` includes the introduction, 14 question groups, editable review and receipt.
- `/privacy` explains collection and rights. The text is a draft pending operator approval.
- `/admin` is the reviewer sign-in. Records are fetched only after authorisation.

## Run locally

Use Node 24 and npm. From this checkout run

```sh
npm ci
cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1
```

Open [localhost](http://127.0.0.1:3000). With blank credentials you can explore the form through review. The submit button stays disabled. For working storage and sign-in use a separate development database and Auth project following [Deployment](docs/DEPLOYMENT.md), with DATA_ENV=development and INTAKE=test. Use fictional details only. Do not copy production data into development.

The app uses Next.js App Router, React, TypeScript, CSS, Zod, Postgres.js and the Supabase Auth HTTP API. The lockfile pins the dependency tree. No design tool, external font, AI service or payment account is required.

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

Run in a fresh shell and close it afterwards. On Linux, add --with-deps to the Playwright install. Ports 3381 and 3382 must be free. Set CAPTURE=1 during the tests to regenerate screenshots using the fictional test data and example Instagram destination. The local Auth protocol fixture is test-only. Never deploy it. The same setup runs in [GitHub Actions](.github/workflows/checks.yml) with a PostgreSQL service.

## Handover

[Final brief](docs/FINAL_BRIEF.md) · [Design](docs/DESIGN_SYSTEM.md) · [Database and security](docs/BACKEND.md) · [Deployment](docs/DEPLOYMENT.md) · [Operations](docs/OPERATIONS.md)

Production collection is closed by default. Keep automatic main deployments disabled until the founder approves launch.
