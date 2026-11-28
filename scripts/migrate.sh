#!/usr/bin/env bash
# Menjalankan db/migrations/*.sql berurutan memakai DATABASE_URL_ADMIN (role pemilik).
# Mencatat file yang sudah jalan di public.schema_migrations (nama + sha256).
# - File yang sudah tercatat dilewati.
# - File yang berubah sesudah tercatat: berhenti dengan error (buat migrasi baru).
# Tiap file mengatur transaksinya sendiri (begin/commit di dalam file).
set -euo pipefail
cd "$(dirname "$0")/.."
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"

if [ -z "${DATABASE_URL_ADMIN:-}" ] && [ -f .env ]; then
  DATABASE_URL_ADMIN="$(grep -E '^DATABASE_URL_ADMIN=' .env | head -n1 | cut -d= -f2-)"
fi
: "${DATABASE_URL_ADMIN:?DATABASE_URL_ADMIN belum diisi (env atau .env)}"
dir="${MIGRATIONS_DIR:-db/migrations}"

psql_admin() { psql "$DATABASE_URL_ADMIN" -v ON_ERROR_STOP=1 -qtA "$@"; }

psql_admin -c 'create table if not exists public.schema_migrations (
  filename   text primary key,
  checksum   text not null,
  applied_at timestamptz not null default now()
)'

applied=0
for file in "$dir"/*.sql; do
  name="$(basename "$file")"
  sum="$(sha256sum "$file" | cut -d' ' -f1)"
  recorded="$(psql_admin -v n="$name" <<< "select checksum from public.schema_migrations where filename = :'n'")"
  if [ -n "$recorded" ]; then
    if [ "$recorded" != "$sum" ]; then
      echo "ERROR: $name berubah sesudah dijalankan. Buat file migrasi baru, jangan ubah yang lama." >&2
      exit 1
    fi
    echo "skip   $name"
    continue
  fi
  echo "apply  $name"
  psql_admin -f "$file" > /dev/null
  psql_admin -v n="$name" -v c="$sum" <<< "insert into public.schema_migrations (filename, checksum) values (:'n', :'c')"
  applied=$((applied + 1))
done
echo "selesai: $applied migrasi dijalankan"
