#!/usr/bin/env bash
# Menyiapkan Postgres di VPS: role pemilik, role aplikasi (app_user), dan database. Jalankan sebagai root, SEKALI.
# Password lewat environment (tidak masuk repo, tidak masuk argumen proses):
#   export OWNER_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"
#   export APP_USER_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"
#   sudo -E bash deploy/setup-db.sh
# Catat kedua password di password manager; keduanya dipakai di /etc/lintasartha/*.env.
set -euo pipefail
: "${OWNER_PASSWORD:?OWNER_PASSWORD belum diisi}"
: "${APP_USER_PASSWORD:?APP_USER_PASSWORD belum diisi}"
DB_NAME="${DB_NAME:-lintas}"
OWNER_ROLE="${OWNER_ROLE:-lintas_owner}"

# Di VPS: lewat user OS `postgres` (peer auth). Untuk uji di mesin lain: PG_SUPERUSER_URL=postgres://.../postgres
psql_pg() {
  if [ -n "${PG_SUPERUSER_URL:-}" ]; then
    psql "$PG_SUPERUSER_URL" -v ON_ERROR_STOP=1 -qtA "$@"
  else
    sudo -u postgres env OWNER_PASSWORD="$OWNER_PASSWORD" APP_USER_PASSWORD="$APP_USER_PASSWORD" psql -v ON_ERROR_STOP=1 -qtA "$@"
  fi
}

psql_pg <<SQL
\getenv owner_pw OWNER_PASSWORD
\getenv app_pw APP_USER_PASSWORD
select format('create role %I login password %L nosuperuser nocreaterole nocreatedb nobypassrls', '$OWNER_ROLE', :'owner_pw')
  where not exists (select 1 from pg_roles where rolname = '$OWNER_ROLE') \gexec
-- app_user: tanpa hak istimewa. Nama ini dipakai oleh db/migrations/001_domain.sql.
select format('create role app_user login password %L nosuperuser nocreaterole nocreatedb nobypassrls', :'app_pw')
  where not exists (select 1 from pg_roles where rolname = 'app_user') \gexec
select format('create database %I owner %I', '$DB_NAME', '$OWNER_ROLE')
  where not exists (select 1 from pg_database where datname = '$DB_NAME') \gexec
revoke connect on database "$DB_NAME" from public;
grant connect on database "$DB_NAME" to app_user;
SQL

echo "Selesai. Pastikan Postgres hanya listen di localhost:"
psql_pg -c "show listen_addresses"
echo "Berikutnya: migrasi dengan role $OWNER_ROLE (lihat deploy/README.md)."
