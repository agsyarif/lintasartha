#!/usr/bin/env bash
# Backup database terenkripsi: pg_dump (format custom) -> age -> file .dump.age
#
# Wajib:  DATABASE_URL_ADMIN        role pemilik (bukan app_user)
#         BACKUP_AGE_RECIPIENT      kunci PUBLIK age ("age1..."). Kunci privatnya disimpan DI LUAR VPS.
# Opsional: BACKUP_DIR (default ./backups)   BACKUP_KEEP (default 14, jumlah file lokal yang disimpan)
#           BACKUP_UPLOAD_CMD       perintah shell; dijalankan dengan path file sebagai $1
#                                   mis. 'rclone copyto "$1" remote:lintas/$(basename "$1")'
#           BACKUP_PING_URL         dipanggil (curl) hanya jika backup + upload sukses
# Backup berisi data keuangan: file dibuat 600 dan terenkripsi. Tanpa kunci privat tidak bisa dibuka.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

if [ -z "${DATABASE_URL_ADMIN:-}" ] && [ -f .env ]; then
  DATABASE_URL_ADMIN="$(grep -E '^DATABASE_URL_ADMIN=' .env | head -n1 | cut -d= -f2-)"
fi
: "${DATABASE_URL_ADMIN:?DATABASE_URL_ADMIN belum diisi}"
if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
  echo "BACKUP_AGE_RECIPIENT belum diisi. Buat kunci di komputer kamu (BUKAN di VPS):" >&2
  echo "  age-keygen -o lintas-backup-key.txt   # simpan file ini offline; salin baris 'public key' ke VPS" >&2
  exit 1
fi
case "$BACKUP_AGE_RECIPIENT" in age1*) ;; *) echo "BACKUP_AGE_RECIPIENT harus kunci publik age (age1...)" >&2; exit 1 ;; esac

dir="${BACKUP_DIR:-backups}"
keep="${BACKUP_KEEP:-14}"
mkdir -p "$dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
final="$dir/lintas-$stamp.dump.age"
tmp="$final.partial"
trap 'rm -f "$tmp"' EXIT

# --no-owner: bisa dipulihkan oleh role mana pun; GRANT dan RLS tetap ikut.
pg_dump --format=custom --no-owner "$DATABASE_URL_ADMIN" | age -r "$BACKUP_AGE_RECIPIENT" -o "$tmp"
[ -s "$tmp" ] || { echo "Backup kosong, dibatalkan" >&2; exit 1; }
mv "$tmp" "$final"
( cd "$dir" && sha256sum "$(basename "$final")" > "$(basename "$final").sha256" )
echo "backup: $final ($(wc -c < "$final") bytes)"

if [ -n "${BACKUP_UPLOAD_CMD:-}" ]; then
  bash -c "$BACKUP_UPLOAD_CMD" _ "$final"
  echo "upload: selesai"
else
  echo "PERINGATAN: BACKUP_UPLOAD_CMD kosong. Backup hanya ada di server ini dan hilang bersama VPS." >&2
fi

# Retensi: simpan `keep` file terbaru saja (hanya file lintas-*.dump.age di BACKUP_DIR).
ls -1t "$dir"/lintas-*.dump.age 2> /dev/null | tail -n +"$((keep + 1))" | while read -r old; do
  rm -f -- "$old" "$old.sha256"
done

if [ -n "${BACKUP_PING_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$BACKUP_PING_URL" > /dev/null || true; fi
