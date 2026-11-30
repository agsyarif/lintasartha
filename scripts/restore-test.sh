#!/usr/bin/env bash
# Uji pulih: dekripsi backup, pulihkan ke database sementara, lalu periksa isinya. Database sementara dihapus.
#
# Pakai:  BACKUP_AGE_IDENTITY=/jalur/lintas-backup-key.txt \
#         RESTORE_TEST_URL=postgres://owner:...@host:5432/postgres \
#         scripts/restore-test.sh backups/lintas-XXXX.dump.age [--compare]
# RESTORE_TEST_URL = role yang boleh CREATE DATABASE (pemilik atau superuser), ke database `postgres`.
# --compare: bandingkan jumlah baris dengan DATABASE_URL_ADMIN (cocok bila backup baru saja dibuat).
# Jalankan di komputer kamu atau di server; kunci privat TIDAK perlu ada di VPS produksi.
set -euo pipefail
cd "$(dirname "$0")/.."

file="${1:?Pakai: restore-test.sh <file.dump.age> [--compare]}"
compare="${2:-}"
: "${BACKUP_AGE_IDENTITY:?BACKUP_AGE_IDENTITY (file kunci privat age) belum diisi}"
: "${RESTORE_TEST_URL:?RESTORE_TEST_URL belum diisi}"
[ -f "$file" ] || { echo "File tidak ada: $file" >&2; exit 1; }

if [ -f "$file.sha256" ]; then
  ( cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256" > /dev/null ) || { echo "Checksum tidak cocok: file rusak" >&2; exit 1; }
  echo "checksum: cocok"
fi

name="lintas_restore_test_$(date -u +%s)_$$"
base="${RESTORE_TEST_URL%/*}"
q() { psql "$base/$1" -v ON_ERROR_STOP=1 -qtA "${@:2}"; }
cleanup() { psql "$RESTORE_TEST_URL" -qtA -c "drop database if exists \"$name\"" > /dev/null 2>&1 || true; }
trap cleanup EXIT

psql "$RESTORE_TEST_URL" -v ON_ERROR_STOP=1 -qtA -c "create database \"$name\""
age -d -i "$BACKUP_AGE_IDENTITY" "$file" | pg_restore --no-owner --exit-on-error --dbname="$base/$name"
echo "pulih: ke database sementara $name"

fail=0
check() { if [ "$2" = "$3" ]; then echo "OK    $1 = $3"; else echo "GAGAL $1: dapat '$2', harusnya '$3'"; fail=1; fi; }

tables="goals pockets checkins balances user_settings allocation_rules allocation_items movements"
files="$(ls db/migrations/*.sql | wc -l | tr -d ' ')"
check "migrasi tercatat" "$(q "$name" -c 'select count(*) from public.schema_migrations')" "$files"
rls="$(q "$name" -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relrowsecurity and c.relname = any(string_to_array('${tables// /,}', ','))")"
check "tabel domain ber-RLS" "$rls" "8"
check "fungsi save_checkin ada" "$(q "$name" -c "select count(*) from pg_proc where proname = 'save_checkin'")" "1"
check "role app_user ada" "$(q "$name" -c "select count(*) from pg_roles where rolname = 'app_user' and not rolsuper and not rolbypassrls")" "1"

for t in $tables; do
  n="$(q "$name" -c "select count(*) from public.$t")"
  if [ "$compare" = "--compare" ]; then
    check "baris $t" "$n" "$(psql "$DATABASE_URL_ADMIN" -qtA -c "select count(*) from public.$t")"
  else
    echo "info  baris $t = $n"
  fi
done

# Isolasi setelah pulih (butuh RESTORE_TEST_APP_URL = URL app_user ke server yang sama):
# tanpa konteks user tidak ada baris; dengan konteks satu user hanya barisnya sendiri.
if [ -n "${RESTORE_TEST_APP_URL:-}" ]; then
  app="${RESTORE_TEST_APP_URL%/*}/$name"
  check "app_user tanpa konteks melihat 0 kantong" "$(psql "$app" -qtA -c 'select count(*) from public.pockets')" "0"
  uid="$(q "$name" -c 'select user_id from public.pockets limit 1')"
  if [ -n "$uid" ]; then
    own="$(q "$name" -c "select count(*) from public.pockets where user_id = '$uid'")"
    ctx="$(psql "$app" -qtA -c "begin; select set_config('app.user_id', '$uid', true); select count(*) from public.pockets; commit;" | tail -n 1)"
    check "app_user dengan konteks melihat kantong user itu saja" "$ctx" "$own"
    other="$(psql "$app" -qtA -c "begin; select set_config('app.user_id', '00000000-0000-4000-8000-000000000000', true); select count(*) from public.pockets; commit;" | tail -n 1)"
    check "app_user dengan konteks user lain melihat 0" "$other" "0"
  fi
fi

[ "$fail" = 0 ] && echo "RESTORE TEST LOLOS" || { echo "RESTORE TEST GAGAL" >&2; exit 1; }
