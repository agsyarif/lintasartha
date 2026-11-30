# SPEC: Lintas Artha (28 Nov 2026)

Nama boleh diganti. Jangan menanam nama di skema database.

## 0. Asumsi yang dipakai (cek sebelum mulai)
| # | Asumsi | Kalau berubah |
|---|---|---|
| A1 | Pemakaian pribadi; data tetap multi-user | Pendaftaran dan aspek hukum dirancang ulang |
| A2 | Hosting di VPS sendiri: Node (`output: 'standalone'`) di belakang reverse proxy HTTPS, Postgres di VPS (atau terpisah). Backup dan patching jadi tanggung jawab sendiri | Ubah M6 |
| A3 | Format angka Inggris: `Rp16,820,000`, `16.02M`, `300K` | Ubah `formatMoney()` dan tesnya |
| A4 | Kolom "Free to use" di mockup diganti **"Personal"** | Label saja |
| A5 | `pocket_group` dan `kind` dipilih saat membuat kantong, tidak bisa diubah | Perlu migrasi riwayat |

## 1. Masalah dan tujuan
Uang tersebar di BCA, Bank Jago, Bibit, Stockbit, Nanovest. Pengguna ingin tahu: total, tempatnya, alokasinya, dan capaian target, tanpa mencatat pengeluaran harian.

Ukuran berhasil: check-in bulanan selesai dalam 5-7 menit.

## 2. Konsep
| Istilah | Arti |
|---|---|
| Goal | Tujuan uang (Emergency fund, Arisan, ...). Bisa tersebar di beberapa platform |
| Pocket | Satu tempat uang: platform + nama |
| pocket_group | `personal` atau `business` |
| kind | `daily` (dipakai kebutuhan), `cash` (simpanan), `investment` (nilainya naik turun) |
| Check-in | Satu sesi mengisi saldo: `opening` (kantong baru), `full` (semua kantong aktif), `quick` (sebagian) |
| Movement | `from` kosong = pemasukan; `to` kosong = uang keluar; keduanya terisi = transfer |
| Estimate | Saldo terakhir + masuk - keluar dengan `occurred_at` > `taken_at` saldo itu |

## 3. Aturan hitung (`src/domain/`)
- **Total** = jumlah estimate semua kantong aktif. Jangan menjumlah saldo terakhir saja: setelah quick update, hasilnya salah.
- **Verified** = tanggal full check-in terakhir. Jika sesudahnya ada movement atau quick update, tandai total sebagai "Estimated".
- **Perubahan total** di Home: jika tidak ada aktivitas sesudah full check-in terakhir, bandingkan dengan full check-in sebelumnya; jika ada, bandingkan dengan full check-in terakhir.
- **Kolom Home**, diperiksa berurutan: group business = Business; goal `is_committed` = Committed; sisanya = Personal.
- **Periode ringkasan** = (full check-in sebelumnya, full check-in ini].
- `cash` di rumus berarti kind `daily` dan `cash`.
  - Terpakai pribadi = cash awal + pemasukan pribadi + dari usaha - ke usaha - setoran investasi + penarikan - cash akhir
  - Terpakai usaha = awal + pemasukan usaha + dari pribadi - ke pribadi - akhir
  - Untung/rugi investasi = akhir - awal - setoran + penarikan
- **Kantong baru di tengah periode:** saldo `opening`-nya menjadi saldo awal dan masuk baris "Newly tracked".
- Identitas wajib: total awal + newly tracked + pemasukan - terpakai pribadi - terpakai usaha + untung/rugi = total akhir.
- **Runway** = saldo grup usaha / jumlah `monthly_limit` kantong usaha. Capaian = runway / `target_months`.
- **Target nominal** = jumlah estimate kantong pada goal / `target_amount`. "Reached" jika >= 100%.
- **Sisihan per bulan** = ceil(max(0, target - saldo) / sisa bulan ke `due_date`, minimal 1).
- **Top-up** = max(0, `monthly_limit` - estimate kantong tujuan). Jika 0, item tidak dibuat.
- **Freelance:** ke SaaS = min(pemasukan, max(0, target_months x limit - saldo SaaS)); sisanya bayar diri sendiri.
- **Periode alokasi** = bulan dari tanggal gajian terakhir <= hari ini.
- **Gajian berikutnya** = tanggal gajian pertama yang > hari ini.
- **Daily budget** = floor(max(0, estimate kantong `daily` - alokasi belum dicentang dari daily ke non-daily) / hari sampai gajian berikutnya).
- **Tren** = total full check-in, satu titik per bulan (yang terakhir), maksimal 6.

### formatMoney
- full: `Rp16,820,000`; negatif `− Rp30,000`
- short: >= 1,000,000 maksimal 2 desimal + `M` (`16.02M`, `1.1M`); >= 1,000 maksimal 1 desimal + `K` (`70.7K`, `300K`)
- Persen dibulatkan ke bilangan bulat terdekat.

## 4. Aturan yang dijaga app
1. Saat mencatat movement dan salah satu kantong punya saldo berumur < 24 jam, tanya "Already included in the balance you entered?". Jika ya, `occurred_at` = `taken_at` paling awal di antara saldo baru tersebut.
2. Movement tidak boleh bertanggal <= saldo `opening` kantong yang terlibat.
3. Kantong baru selalu dibuat bersama check-in `opening`, dalam satu transaksi.
4. Arsip hanya jika estimate 0. Kantong arsip tidak bisa menerima movement.
5. Item alokasi yang tercentang tidak bisa diubah. Batal centang menghapus movement-nya, dengan pesan bahwa uang asli tidak berpindah.
6. Step 2 terkunci sampai semua item step 1 tercentang. Step 1 tidak bisa dibatalkan selama ada item step 2 tercentang.
7. Peringatan (tidak memblokir) jika terpakai < 0 ("income not recorded?") atau untung investasi > 10% nilai awal ("deposit not recorded?"). Angka 10% adalah nilai awal yang boleh disetel.
8. Simpan check-in lewat fungsi SQL `save_checkin`. Edit check-in lama hanya mengubah saldo.

Database sudah menjaga: isolasi user, satu centang per item, usaha <-> investasi ditolak, pemasukan/uang keluar di kantong investasi ditolak, full check-in lengkap.

## 5. Halaman
Mobile-first (lebar acuan 390px). Desktop: kolom tengah, tanpa layout khusus. Referensi tampilan: `design/mockup/`.

| Route | Mockup | Fase | Isi dan catatan |
|---|---|---|---|
| `/login` | tidak ada | 1 | Tombol Google. Email di luar allowlist mendapat pesan ditolak |
| `/` | Main | 1 | Total, perubahan, donut (By goal / By account) + legenda, 3 kolom, Target progress (satu kartu), tren, tombol Check-in. Fase 2: Record transfer, Daily budget. Kosong: ajakan membuat kantong pertama (goal wajib ada) |
| `/accounts` | Tempat | 1 | Per platform: porsi, total, daftar kantong (semua bisa diklik), Add account |
| `/pockets/new`, `/pockets/[id]` | Kantong (sebagian) | 1 | Platform, nama, goal, group*, kind*, limit bulanan, saldo awal*, arsip. (*hanya saat membuat). Goal bisa dibuat langsung dari form ini. Target dan jatuh tempo mengedit goal; tampilkan sisihan per bulan |
| `/goals` | tidak ada | 1 | Tambah/ubah goal: nama, warna, target nominal ATAU bulan, jatuh tempo, committed |
| `/check-in` | CheckIn | 1 | Saldo tiap kantong terisi estimate, status Matches/Changed, total di atas. Fase 2: bagian arus uang (otomatis, read-only) + "Add a missing transfer" |
| `/check-in/[id]` | Ringkasan | 1 | Fase 1: total, selisih, perubahan per kantong. Fase 2: asal perubahan (identitas di bagian 3) dan Actual vs plan per goal. Check-in pertama: total saja |
| `/settings` | tidak ada | 1 | Export JSON, logout. Fase 2: tanggal gajian, zona waktu |
| `/transfer` | Pindah | 2 | Dari/Ke termasuk "Outside" (pemasukan dengan sumber, atau uang keluar). Jenis transfer otomatis. Jika cocok item alokasi: belum dicentang -> "Yes, tick the item" (nominal item ikut berubah) atau "No, save separately"; sudah dicentang -> konfirmasi transfer tambahan |
| `/quick-update` | Update | 2 | Saldo semua kantong daily, daily budget langsung terhitung, simpan sebagai check-in `quick` |
| `/allocation` | Alokasi | 2 | Lihat bagian 6 |

Navigasi bawah (pill, efek kaca): Home, Allocation (fase 2), Check-in, Accounts. Settings dari header Home.

## 6. Alokasi (fase 2)
**Salary**
1. Konfirmasi gaji: nominal -> movement pemasukan `salary` ke kantong daily pilihan.
2. Jika periode belum punya item: "Create from template". Item top-up dihitung saat itu.
3. Step 1 (mengisi kantong transit) lalu step 2 (membagi). Centang = membuat movement.
4. Edit: tambah, ubah, hapus; berlaku "This month only" atau "Also template".
5. Tampilkan: moved / planned, sisa untuk kebutuhan, peringatan jika total step 2 > step 1 atau top-up > limit.

**Freelance** (tidak disimpan sebagai item alokasi)
1. Catat pemasukan `freelance` ke Freelance Pocket.
2. Saran sampai tiga transfer, masing-masing dicentang sendiri:
   a. Freelance -> SaaS (cadangan)
   b. Freelance -> Main (bayar diri sendiri)
   c. Main -> Bibit Emergency Fund (opsional)
3. Mockup menulis Freelance langsung ke Emergency Fund. Itu **salah**: usaha ke investasi ditolak database. Ikuti urutan di atas.

## 7. Desain
- Plus Jakarta Sans (`next/font`), angka `tabular-nums`
- Latar `#F5F6F8`; kartu `#FFFFFF`, border `#E7E9EE`, radius 26; teks `#111827`; sekunder `#4F5866`
- Biru `#0A5FC2`, tua `#0A4A99`, tint `#E3EFFD`; tombol utama gradient `135deg, #1273DE, #0A4FA8`
- Teal `#1FA893` (teks `#0B6A5D`, tint `#E3F4F1`); amber `#E8981A` (teks `#7A4A00`, tint `#FFF1D6`)
- **Tanpa ungu.** Tanpa dark mode. Tanpa simulator.
- Efek kaca hanya di kartu utama dan navigasi, dua orb biru tipis
- Animasi progress bar, donut, angka total, garis tren; matikan saat `prefers-reduced-motion`
- Target sentuh >= 44px, kontras teks >= 4.5:1

## 8. Arsitektur
```
src/app/(auth)/login
src/app/(app)/...
src/app/api/auth/[...all]/route.ts
src/app/api/export/route.ts
src/proxy.ts                 redirect saja
src/server/auth.ts
src/server/db/               client.ts, with-user.ts, role-guard.ts
src/server/queries/          baca
src/server/actions/          Server Actions
src/domain/                  rumus + test
db/migrations/               000_auth.sql (kamu buat), 001_domain.sql (sudah ada)
```
```ts
export async function withUser<T>(fn: (tx: Tx) => Promise<T>) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) throw new Error('Unauthorized')
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${session.user.id}, true)`)
    return fn(tx)
  })
}
```
- Better Auth: `advanced.database.generateId: "uuid"`, hanya Google, tolak email di luar `ALLOWED_EMAILS` lewat database hook sebelum user dibuat. Tabelnya `user`, `session`, `account`, `verification` (tanpa RLS).
- Role guard: app menolak melayani jika role aktif superuser, rolbypassrls, atau memiliki tabel domain.
- Env: `DATABASE_URL`, `DATABASE_URL_ADMIN`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS`.
- Migrasi dijalankan berurutan dengan `psql` dan `DATABASE_URL_ADMIN`; buat script yang mencatat file yang sudah jalan.

## 9. Milestone
Satu milestone per giliran.

**Fase 1: total, tempat, target, tren**
| M | Isi | Selesai jika |
|---|---|---|
| M0 | Scaffold, Postgres via `docker-compose.yml`, `.env.example`, `000_auth.sql`, script migrasi | `scripts/db-test.sh` lolos; migrasi 000 dan 001 jalan di database kosong |
| M1 | Login, allowlist, `withUser`, role guard | Email asing ditolak; tes integrasi: user B tidak bisa membaca atau mengubah data user A lewat app; app menolak URL role pemilik |
| M2 | `src/domain/` + `formatMoney` | Semua kasus di bagian 10 lolos |
| M3 | Goals, pockets, Accounts, seed dev | Membuat kantong sekaligus saldo opening; arsip ditolak jika saldo != 0 |
| M4 | Check-in + ringkasan fase 1 | Full check-in tidak lengkap ditolak; edit saldo mengubah ringkasan |
| M5 | Home | Dengan data fixture, angka sama dengan bagian 10 |
| M6 | Export JSON (`/api/export`), settings, deploy ke VPS (TLS, service manager, firewall, Postgres hanya localhost), panduan backup `pg_dump` terenkripsi disimpan di luar VPS | Berjalan di VPS dengan role `app_user` (tanpa `DATABASE_URL_ADMIN` di env proses app); restore backup pernah dicoba |

**Urutan:** M0 sampai M9 berurutan, satu milestone per giliran, tanpa gerbang waktu. Setelah M6 (deploy), perubahan skema fase 2 dibuat sebagai migrasi baru (`002_...`), bukan mengubah `001_domain.sql`.

**Fase 2: arus uang dan alokasi**
| M | Isi | Selesai jika |
|---|---|---|
| M7 | Movements, `/transfer`, `/quick-update` | Aturan 1, 2, 4 punya tes; tidak ada hitung dobel |
| M8 | Alokasi salary dan freelance | Aturan 5, 6 punya tes; template vs bulan ini benar |
| M9 | Ringkasan lengkap, daily budget, arus di check-in, peringatan | Identitas ringkasan lolos untuk fixture |

## 10. Kasus uji wajib
Fixture arus bulanan: `tests/fixtures/november.json` (saldo awal rekaan).

Fungsi kecil:
| Kasus | Hasil |
|---|---|
| top-up limit 500,000, saldo 100,000 / 500,000 / 700,000 | 400,000 / 0 / 0 |
| freelance 2,000,000; 3 bulan; limit 500,000; SaaS 500,000 | SaaS 1,000,000; pribadi 1,000,000 |
| daily: 2,050,000, pending 0, hari ini 2026-11-26, gajian 25 | 29 hari; 70,689 |
| daily: 4,400,000, pending 2,300,000, hari ini 2026-11-25 | 30 hari; 70,000 |
| periode: 2026-11-25 / 2026-12-10 / 2026-12-25 | 2026-11 / 2026-11 / 2026-12 |
| sisihan: target 600,000, saldo 300,000, 3 bulan | 100,000 |
| runway: usaha 500,000, limit 500,000, target 3 | 1 bulan; 33% |
| format short: 16820000, 1100000, 70689, 300000 | 16.82M, 1.1M, 70.7K, 300K |

Home dari saldo akhir fixture (goal Emergency 12,000,000, Arisan 600,000, Business 3 bulan):
- Total 16,820,000; Personal 16,020,000; Committed 300,000; Business 500,000
- By goal: Emergency 6,030,000 (36%), Investments 4,180,000 (25%), Savings 3,760,000 (22%), Daily 2,050,000 (12%), Business 500,000 (3%), Arisan 300,000 (2%)
- By account: Bibit 8,590,000 (51%), Bank Jago 3,400,000 (20%), Stockbit 3,050,000 (18%), Nanovest 1,130,000 (7%), BCA 650,000 (4%)
- Target: Emergency 50%, Arisan 50%, Runway 33%; "0 of 3 reached"

Angka contoh di mockup hanya acuan tampilan. Jika berbeda dengan SPEC atau fixture, SPEC yang benar.

## 11. Di luar cakupan
Sinkron bank, harga real-time, catat pengeluaran harian, AI parsing, impor mutasi, invoice, Pluang, multi mata uang, billing, pendaftaran umum, berbagi data antar user, 2FA, notifikasi, PWA offline, dark mode, migrasi data dari app lama.
