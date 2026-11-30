#!/usr/bin/env bash
# Rilis di VPS: tarik kode, build, backup, migrasi, ganti rilis aktif, restart, cek kesehatan.
# Jalankan sebagai root (atau user dengan sudo) dari /opt/lintasartha/src:  sudo bash deploy/deploy.sh
# Rollback: arahkan symlink `current` ke rilis lama lalu `systemctl restart lintasartha`.
#
# Env opsional (untuk uji di luar VPS): APP_ROOT (default /opt/lintasartha), MIGRATE_ENV (default
# /etc/lintasartha/migrate.env), BACKUP_ENV, SKIP_GIT=1, SKIP_RESTART=1, SKIP_BACKUP=1, HEALTH_URL.
set -euo pipefail
cd "$(dirname "$0")/.."

APP_ROOT="${APP_ROOT:-/opt/lintasartha}"
MIGRATE_ENV="${MIGRATE_ENV:-/etc/lintasartha/migrate.env}"
BACKUP_ENV="${BACKUP_ENV:-/etc/lintasartha/backup.env}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/login}"
KEEP_RELEASES=3

[ -z "${SKIP_GIT:-}" ] && git pull --ff-only
pnpm install --frozen-lockfile

release="$APP_ROOT/releases/$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE_DIR="$release.build" bash scripts/build-release.sh
mkdir -p "$APP_ROOT/releases"
mv "$release.build" "$release"

# Kredensial role pemilik hanya dibaca di sini (migrasi + backup), tidak pernah masuk env proses app.
set -a
# shellcheck disable=SC1090
. "$MIGRATE_ENV"
# shellcheck disable=SC1090
[ -f "$BACKUP_ENV" ] && . "$BACKUP_ENV"
set +a

if [ -z "${SKIP_BACKUP:-}" ] && [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  bash scripts/backup.sh
elif [ -z "${SKIP_BACKUP:-}" ]; then
  echo "PERINGATAN: backup sebelum migrasi dilewati (BACKUP_AGE_RECIPIENT kosong)." >&2
fi
bash scripts/migrate.sh

ln -sfn "$release" "$APP_ROOT/current.new"
mv -T "$APP_ROOT/current.new" "$APP_ROOT/current"
chown -R root:root "$release"

if [ -z "${SKIP_RESTART:-}" ]; then
  systemctl restart lintasartha
  for i in $(seq 1 20); do
    if curl -fsS -o /dev/null "$HEALTH_URL"; then echo "sehat: $HEALTH_URL"; break; fi
    [ "$i" = 20 ] && { echo "GAGAL: app tidak sehat. Cek: journalctl -u lintasartha -n 50" >&2; exit 1; }
    sleep 1
  done
fi

ls -1dt "$APP_ROOT"/releases/*/ 2> /dev/null | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do rm -rf -- "${old:?}"; done
echo "rilis aktif: $release"
