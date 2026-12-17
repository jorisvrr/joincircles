# Source from the repository root in an isolated test session, against the local Supabase stack
# only, straight after `supabase db reset`. Every value here is local and throwaway.
set -eu
eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
case "$API_URL" in http://127.0.0.1:*) ;; *) echo "Refusing: not the local Supabase stack" >&2; return 1 ;; esac
export PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres PGDATABASE=postgres
export RATE_SECRET="$(openssl rand -hex 32)"
export TEST_PASSWORD="$(openssl rand -hex 24)"
export DATABASE_URL="postgres://circles_web:$TEST_PASSWORD@127.0.0.1:54322/postgres"
export DATA_ENV=development INTAKE=test PLATFORM=test
export SUPABASE_URL="$API_URL" SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" SUPABASE_SECRET_KEY="$SECRET_KEY"
export PLATFORM_URL=http://127.0.0.1:3381
eval "$(node -e 'const w=require("web-push");const k=w.generateVAPIDKeys();console.log(`export VAPID_PUBLIC_KEY=${k.publicKey} VAPID_PRIVATE_KEY=${k.privateKey}`)')"
export VAPID_SUBJECT=mailto:push@example.invalid
# The fictional founder and a fictional outsider who has an account but no role.
for email in reviewer@example.invalid outsider@example.invalid; do
  curl -sf -X POST "$SUPABASE_URL/auth/v1/admin/users" -H "apikey: $SECRET_KEY" -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$TEST_PASSWORD\",\"email_confirm\":true}" > /dev/null
done
psql -X -q -v ON_ERROR_STOP=1 -v test_password="$TEST_PASSWORD" -f tests/setup.sql > /dev/null
