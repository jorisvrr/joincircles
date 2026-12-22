#!/usr/bin/env bash
# Try Circles on this computer: the application form, the member platform and the review room, with
# a throwaway database. Needs Docker, the Supabase CLI, psql and OpenSSL. Nothing here reaches
# production; Ctrl-C stops everything, and the next run starts empty.
set -euo pipefail
cd "$(dirname "$0")/.."
for port in 3381 3382; do
  if lsof -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $port is in use. Stop that program first." >&2; exit 1; fi
done
echo "Starting a throwaway database and building the site (a few minutes the first time)…"
supabase start -x studio,imgproxy,vector,logflare,edge-runtime,postgres-meta,supavisor >/dev/null 2>&1
supabase db reset >/dev/null 2>&1
source tests/local-env.sh >/dev/null
npm run build >/dev/null
cleanup() { kill "${mail:-}" 2>/dev/null || true; rm -rf "$BACKUP_TEST_DIR"; supabase stop --no-backup >/dev/null 2>&1 || true; echo "Removed the test database."; }
trap cleanup EXIT
node tests/mail.mjs & mail=$!
cat <<TEXT

  Application form   http://127.0.0.1:3381/apply
  Member login       http://127.0.0.1:3381/app
  Review room        http://127.0.0.1:3381/$REVIEW_PATH
    Email            reviewer@example.invalid   (the founder, for both)
    Password         $TEST_PASSWORD
    Second step      review room only: choose "Can't scan it?" and add the key to your authenticator app
  Checks and backup  curl -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3381/api/upkeep
  Emails             http://127.0.0.1:3382/emails (kept here, never sent)

  To try joining: approve or invite someone in the review room and open the link it shows.
  Use fictional details. Press Ctrl-C to stop and delete everything.

TEXT
npm run start -- -H 127.0.0.1 -p 3381
