#!/usr/bin/env bash
# Menghasilkan folder `release/` yang siap dijalankan: `node release/server.js`
# (Next standalone + aset statis + public). Tidak butuh node_modules di server.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${RELEASE_DIR:-release}"

# RELEASE_DIR boleh path absolut (dipakai deploy.sh) atau relatif terhadap root repo.
case "$OUT" in /*) ;; *) OUT="./$OUT" ;; esac

pnpm build
rm -rf -- "${OUT:?}"
mkdir -p "$OUT"
cp -r .next/standalone/. "$OUT/"
mkdir -p "$OUT/.next"
cp -r .next/static "$OUT/.next/static"
[ -d public ] && cp -r public "$OUT/public"
echo "release siap di $OUT (jalankan: HOSTNAME=127.0.0.1 PORT=3000 node $OUT/server.js)"
