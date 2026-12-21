#!/usr/bin/env bash
# Try the application form and the review room on this computer, with a throwaway database.
# Needs Docker, psql and OpenSSL. Nothing here reaches production; Ctrl-C removes everything.
set -euo pipefail
cd "$(dirname "$0")/.."
name=circles-try
for port in 3381 3382; do
  if lsof -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $port is in use. Stop that program first." >&2; exit 1; fi
done
export PGHOST=127.0.0.1 PGPORT=55433 PGUSER=postgres PGDATABASE=postgres
PGPASSWORD="$(openssl rand -hex 24)"; export PGPASSWORD
cleanup() { kill "${auth:-}" 2>/dev/null || true; docker rm -f $name >/dev/null 2>&1 || true; [ -z "${kept:-}" ] || rm -rf "$kept"; echo "Removed the test database."; }
trap cleanup EXIT
echo "Starting a throwaway database and building the site (about a minute)…"
docker run --name $name -d -e POSTGRES_PASSWORD="$PGPASSWORD" -p 127.0.0.1:$PGPORT:5432 postgres:17 >/dev/null
until psql -Xqc "select 1" >/dev/null 2>&1; do sleep 1; done
for f in supabase/migrations/*.sql; do psql -Xq -v ON_ERROR_STOP=1 -f "$f"; done
source tests/local-env.sh >/dev/null
npm run build >/dev/null
kept="$BACKUP_TEST_DIR"
node tests/auth.mjs & auth=$!
cat <<TEXT

  Application form   http://127.0.0.1:3381/apply
  Review room        http://127.0.0.1:3381/$REVIEW_PATH
    Email            reviewer@example.invalid
    Password         $TEST_PASSWORD
    Second step      choose "Can't scan it?" and add the key to your authenticator app
  Checks and backup  curl -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3381/api/upkeep
  Emails             http://127.0.0.1:3382/emails (kept here, never sent)

  Use fictional details. Press Ctrl-C to stop and delete everything.

TEXT
npm run start -- -H 127.0.0.1 -p 3381
