# Lintas Artha

App web pribadi untuk melihat total uang, tempat penyimpanannya, dan alokasi gaji. Diisi lewat check-in bulanan, bukan catat harian. App tidak pernah memindahkan uang asli.

Spesifikasi lengkap: `docs/SPEC.md`. Baca sebelum mengerjakan apa pun.

## Cara kerja
- Balas dalam Bahasa Indonesia. Istilah teknis boleh Inggris. Teks di UI memakai bahasa Inggris sederhana.
- Kerjakan **satu milestone** per giliran. Tulis rencana singkat dulu, lalu berhenti setelah milestone selesai dan laporkan: apa yang dibuat, hasil tes, apa yang belum diverifikasi.
- Jangan menambah fitur di luar SPEC. Kalau SPEC ambigu atau bertentangan, tanya dulu.
- Kalau ada risiko atau keputusan yang lemah, sampaikan sebelum mengerjakan.
- Versi library cepat berubah. Cek dokumentasi resmi terbaru sebelum memakai API Next.js, Better Auth, dan Drizzle (contoh: Next.js 16 memakai `proxy.ts`, bukan `middleware.ts`).

## Stack
Next.js (App Router, TypeScript strict, patch terbaru), Tailwind, Better Auth (Google), PostgreSQL 15+, Drizzle + `pg`, zod, Vitest. Package manager: pnpm. Hosting: VPS sendiri (bukan Vercel/Neon).

## Aturan keamanan (tidak boleh dilanggar)
1. App terhubung sebagai role `app_user` (`DATABASE_URL`). Role pemilik (`DATABASE_URL_ADMIN`) hanya untuk migrasi dan backup, tidak dipasang di runtime hosting.
2. Semua akses data domain lewat `withUser()`, yang menjalankan transaksi dengan `set_config('app.user_id', ..., true)`.
3. `user_id` tidak pernah diterima dari client dan tidak ditulis manual di insert.
4. Setiap Server Action dan Route Handler memeriksa session dan memvalidasi input dengan zod. `proxy.ts` bukan otorisasi.
5. Data keuangan tidak masuk cache bersama (`use cache`, static render).
6. Pendaftaran hanya untuk email di `ALLOWED_EMAILS`.
7. Secret tidak masuk repo. Tidak ada secret di variabel `NEXT_PUBLIC_*`.

## Aturan database
- SQL di `db/migrations/` adalah sumber kebenaran. Tipe TypeScript dari `drizzle-kit pull`. Jangan `drizzle-kit push`.
- `000_auth.sql` dan `001_domain.sql` boleh diubah hanya sebelum pernah dijalankan di production. Sesudahnya buat migrasi baru. `scripts/migrate.sh` menolak file yang berubah sesudah tercatat.
- `app_user` tidak punya `delete` di `checkins` dan `balances` (riwayat saldo).
- Tabel domain baru wajib: `user_id`, RLS, FK gabungan `(id, user_id)`, grant ke `app_user`, dan tes isolasi.
- Uang disimpan sebagai rupiah utuh (`bigint`). `pg` mengembalikan bigint dan `sum()` sebagai string: konversi eksplisit.

## Aturan kode
- Rumus ada di `src/domain/` sebagai fungsi murni tanpa akses DB atau waktu sistem (`today` jadi parameter).
- Format uang hanya lewat `formatMoney()`.
- Zona waktu dari `user_settings.timezone` (default Asia/Jakarta).
- Form klien yang memanggil Server Action memakai `ActionForm` (`src/app/(app)/form-ui.tsx`), bukan `<form action>`: React 19 mereset form setelah action selesai, sehingga checkbox/radio terkontrol tampil terpilih tapi tidak terkirim.

## Selesai berarti
`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm db:test` (`scripts/db-test.sh`), dan `pnpm build` lolos. Kriteria selesai milestone di SPEC terpenuhi. Jangan menyatakan selesai kalau ada tes yang dilewati.
