#!/usr/bin/env bash
# Uji migrasi + skema domain di database sekali pakai.
# Memakai Docker (docker-compose.yml) bila daemon-nya jalan. Kalau tidak, memakai
# cluster Postgres sementara dari binary lokal (initdb). Butuh `psql` di host.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v psql > /dev/null || { echo "psql tidak ditemukan" >&2; exit 1; }

cleanup() { :; }
trap 'cleanup' EXIT

if docker info > /dev/null 2>&1; then
  echo "mode: docker compose"
  docker compose up -d --wait db
  ADMIN_BASE="postgres://owner:owner_dev@127.0.0.1:5432"
else
  bin="$(ls -d /usr/lib/postgresql/*/bin 2> /dev/null | sort -V | tail -n1 || true)"
  [ -n "$bin" ] || { echo "Docker tidak jalan dan binary Postgres lokal tidak ada" >&2; exit 1; }
  echo "mode: cluster sementara ($bin)"
  port="${DB_TEST_PORT:-54329}"
  tmp="$(mktemp -d)"
  chmod 755 "$tmp"
  as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
  [ "$(id -u)" = 0 ] && chown postgres "$tmp"
  as_pg "$bin/initdb" -D "$tmp/data" -U owner -A trust > /dev/null
  as_pg "$bin/pg_ctl" -D "$tmp/data" -o "-p $port -k $tmp -c listen_addresses=127.0.0.1" -l "$tmp/log" -w start > /dev/null
  cleanup() { as_pg "$bin/pg_ctl" -D "$tmp/data" -m immediate stop > /dev/null 2>&1 || true; rm -rf "${tmp:?}"; }
  psql "postgres://owner@127.0.0.1:$port/postgres" -v ON_ERROR_STOP=1 -qtA -f db/init/00_app_user.sql > /dev/null
  psql "postgres://owner@127.0.0.1:$port/postgres" -v ON_ERROR_STOP=1 -qtA -c 'create database lintas' > /dev/null
  ADMIN_BASE="postgres://owner@127.0.0.1:$port"
fi

admin() { psql "$ADMIN_BASE/$1" -v ON_ERROR_STOP=1 -qtA "${@:2}"; }
admin lintas -c 'drop database if exists lintas_test' -c 'create database lintas_test'

export DATABASE_URL_ADMIN="$ADMIN_BASE/lintas_test"
echo "--- migrasi ke database kosong"
bash scripts/migrate.sh
echo "--- migrasi diulang (harus tidak menjalankan apa-apa)"
bash scripts/migrate.sh | tee /dev/stderr | grep -q 'selesai: 0 migrasi' || { echo "migrasi tidak idempoten" >&2; exit 1; }
echo "--- tes skema"
out="$(psql "$DATABASE_URL_ADMIN" -v ON_ERROR_STOP=1 -qtA -f db/tests/test.sql)"
echo "$out"
if grep -q '^FAIL' <<< "$out"; then echo "ADA TES GAGAL" >&2; exit 1; fi
echo "jumlah PASS: $(grep -c '^PASS' <<< "$out")"
echo "--- tes integrasi (Better Auth, withUser, role guard)"
app_base="${ADMIN_BASE#*://}"; scheme="${ADMIN_BASE%%://*}"; hostport="${app_base#*@}"
DATABASE_URL="$scheme://app_user:app_user_dev@$hostport/lintas_test" \
BETTER_AUTH_SECRET="$(head -c 32 /dev/urandom | base64 | tr -d '\n=+/' | head -c 40)aaaa" \
BETTER_AUTH_URL="http://localhost:3000" \
GOOGLE_CLIENT_ID="test-client-id" GOOGLE_CLIENT_SECRET="test-client-secret" \
ALLOWED_EMAILS="a@example.test,b@example.test,allowed@example.test,unverified@example.test" \
  pnpm test:integration
admin lintas -c 'drop database lintas_test'
echo "OK: semua cek skema lolos"
