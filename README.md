# Starter Lintas Artha

Isi: `CLAUDE.md` (aturan kerja), `docs/SPEC.md` (spesifikasi), `db/` (skema + tes), `design/mockup/` (referensi tampilan), `tests/fixtures/` (angka acuan).

Prasyarat: Node.js LTS, pnpm, klien `psql`, Docker (atau binary Postgres lokal sebagai cadangan untuk tes DB), Google OAuth client (untuk M1).

## Mulai
1. Ekstrak ke folder kosong, `git init`.
2. Baca bagian 0 (asumsi) di `docs/SPEC.md`.
3. Buka Claude Code di folder itu, kirim:

> Baca CLAUDE.md dan docs/SPEC.md. Jangan menulis kode dulu. Sebutkan hal yang ambigu, bertentangan, atau berisiko, lalu usulkan rencana M0.

4. Setelah rencana disetujui: `Kerjakan M0 saja.`
5. Tiap milestone: periksa sendiri hasilnya, commit, baru lanjut.

## Catatan
- `scripts/db-test.sh` memakai Docker bila daemon jalan, kalau tidak memakai cluster Postgres sementara dari binary lokal.
- `design/mockup/*.dc.html` adalah sumber mockup untuk dibaca (layout dan style), bukan untuk dijalankan. Versi interaktif ada di artifact claude.ai.

## Login Google (M1)
1. Salin `.env.example` ke `.env`, isi `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `ALLOWED_EMAILS`.
2. Di Google Cloud Console (OAuth client, tipe Web), isi Authorized redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google` (dev: `http://localhost:3000/api/auth/callback/google`).
3. `docker compose up -d db`, `pnpm db:migrate`, lalu `pnpm dev`.
4. App menolak start jika `DATABASE_URL` memakai role superuser, BYPASSRLS, atau pemilik tabel.

## Data dev (M3)
- `pnpm db:pull` menghasilkan `src/server/db/schema.ts` dari database yang sudah dimigrasi (butuh `DATABASE_URL_ADMIN`). Jangan `drizzle-kit push`.
- `pnpm db:seed -- email@kamu.com [--with-flows]` mengisi akun dengan data **rekaan** dari `tests/fixtures/november.json` (login Google sekali dulu agar user ada). `--with-flows` menambah quick update, 9 movement, dan rencana alokasi November. Hanya untuk dev; menolak menimpa data.

## Deploy ke VPS (M6)
Panduan lengkap, termasuk backup terenkripsi dan uji pulih: [`deploy/README.md`](deploy/README.md). Ringkasnya:
- `pnpm release` membuat folder `release/` (Next standalone) yang dijalankan dengan `node release/server.js`.
- `deploy/deploy.sh` = tarik kode, build, backup, migrasi, ganti rilis, restart, cek kesehatan.
- `scripts/backup.sh` dan `scripts/restore-test.sh`: backup `pg_dump` terenkripsi (age) dan uji pulih.
- Settings (`/settings`) berisi unduh data JSON (`/api/export`) dan sign out.
