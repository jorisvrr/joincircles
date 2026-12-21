# Source from the repository root in an isolated test session after applying migrations.
set -eu
export RATE_SECRET="$(openssl rand -hex 32)"
export TEST_PASSWORD="$(openssl rand -hex 24)"
export DATABASE_URL="postgres://circles_web:$TEST_PASSWORD@127.0.0.1:${PGPORT:-5432}/postgres"
export DATA_ENV=development INTAKE=test
export REVIEW_PATH="review-$(openssl rand -hex 8)"
export RESEND_API_KEY=re_test MAIL_FROM="Circles <hello@example.invalid>" NOTIFY_EMAIL=founder@example.invalid
export MAIL_TEST_URL=http://127.0.0.1:3382/emails
export SUPABASE_URL=http://127.0.0.1:3382 SUPABASE_PUBLISHABLE_KEY=test
export CRON_SECRET="$(openssl rand -hex 24)" RESEND_WEBHOOK_SECRET="whsec_$(openssl rand -base64 24)"
export BACKUP_DATABASE_URL="postgres://circles_backup:$TEST_PASSWORD@127.0.0.1:${PGPORT:-5432}/postgres"
export BACKUP_PRIVATE_KEY="$(node -e 'import("age-encryption").then((a) => a.generateX25519Identity()).then(console.log)')"
export BACKUP_KEY="$(node -e 'import("age-encryption").then((a) => a.identityToRecipient(process.env.BACKUP_PRIVATE_KEY)).then(console.log)')"
export BACKUP_TEST_DIR="$(mktemp -d)"
psql -X -v ON_ERROR_STOP=1 -v test_password="$TEST_PASSWORD" -f tests/setup.sql
