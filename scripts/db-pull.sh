#!/usr/bin/env bash
# Menghasilkan src/server/db/schema.ts (tipe TypeScript) dari database yang sudah dimigrasi.
# SQL di db/migrations/ tetap sumber kebenaran. Jangan pernah `drizzle-kit push`.
# Pakai: DATABASE_URL_ADMIN=... pnpm db:pull   (setelah pnpm db:migrate)
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${DATABASE_URL_ADMIN:-}" ] && [ -f .env ]; then
  DATABASE_URL_ADMIN="$(grep -E '^DATABASE_URL_ADMIN=' .env | head -n1 | cut -d= -f2-)"
  export DATABASE_URL_ADMIN
fi
: "${DATABASE_URL_ADMIN:?DATABASE_URL_ADMIN belum diisi}"
out=".drizzle-pull"
rm -rf "./${out:?}"
pnpm exec drizzle-kit pull
{
  echo "// DIHASILKAN oleh \`pnpm db:pull\` (drizzle-kit pull) dari db/migrations/. Jangan diedit tangan."
  echo "// Uang: bigint mode number (rupiah utuh). Timestamp: string ISO dari pg."
  cat "$out/schema.ts"
} > src/server/db/schema.ts
rm -rf "./${out:?}"
echo "ditulis: src/server/db/schema.ts"
