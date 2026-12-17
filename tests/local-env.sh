# Source from the repository root in an isolated test session after applying migrations.
set -eu
export RATE_SECRET="$(openssl rand -hex 32)"
export TEST_PASSWORD="$(openssl rand -hex 24)"
export DATABASE_URL="postgres://circles_web:$TEST_PASSWORD@127.0.0.1:${PGPORT:-5432}/postgres"
export DATA_ENV=development INTAKE=test
export SUPABASE_URL=http://127.0.0.1:3382 SUPABASE_PUBLISHABLE_KEY=test
export NEXT_PUBLIC_INSTAGRAM_HANDLE=circles_example
psql -X -v ON_ERROR_STOP=1 -v test_password="$TEST_PASSWORD" -f tests/setup.sql
