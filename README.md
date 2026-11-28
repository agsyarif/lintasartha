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
