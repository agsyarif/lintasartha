# Deploy Lintas Artha ke VPS

Panduan ini mengasumsikan **satu VPS Ubuntu 24.04 LTS**: Node (systemd) di belakang Caddy (TLS otomatis), Postgres di VPS yang sama dan hanya listen di localhost. Kalau pilihanmu beda (Docker, Postgres terpisah, OS lain), prinsipnya tetap sama; bagian yang perlu diubah ditandai.

> **Status verifikasi** (jujur): bagian yang sudah dijalankan dan lolos di lingkungan uji: build rilis, `deploy.sh` (tanpa git/systemd), `setup-db.sh`, migrasi sebagai role pemilik, menjalankan `node server.js` dari folder rilis, header keamanan, role guard saat start, export, `backup.sh`, dan `restore-test.sh`. **Belum pernah dijalankan di VPS sungguhan**: instalasi paket (Node/Caddy/Postgres via apt), unit systemd, Caddy + sertifikat TLS, firewall, login Google di domain asli, dan timer backup. Anggap langkah-langkah itu belum teruji sampai kamu menjalankannya dan mencentang daftar di bagian 9.

## Gambaran

```
Internet -> Caddy :443 (TLS) -> Node 127.0.0.1:3000 (user: lintas, role DB: app_user) -> Postgres 127.0.0.1:5432
```

| Hal | Aturannya |
|---|---|
| Role DB app | `app_user` (`DATABASE_URL`), tanpa superuser/BYPASSRLS, bukan pemilik tabel |
| Role DB pemilik | `lintas_owner` (`DATABASE_URL_ADMIN`), hanya untuk migrasi dan backup |
| File env app | `/etc/lintasartha/app.env`, **tanpa** `DATABASE_URL_ADMIN` |
| File env migrasi/backup | `/etc/lintasartha/migrate.env` dan `backup.env`, tidak dibaca proses app |
| Port terbuka dari luar | 22, 80, 443 saja |

## 1. Persiapan VPS

1. Buat VPS Ubuntu 24.04 (disarankan RAM >= 2 GB; `next build` bisa gagal di 1 GB tanpa swap. Alternatif: build di komputermu lalu kirim folder `release/`).
2. Arahkan DNS domain (A/AAAA) ke IP VPS.
3. Login sebagai root sekali, lalu amankan:
   ```bash
   adduser deploy && usermod -aG sudo deploy        # user biasa
   mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh
   # /etc/ssh/sshd_config: PermitRootLogin no, PasswordAuthentication no. Lalu: systemctl reload ssh
   ufw default deny incoming && ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable
   apt update && apt install -y unattended-upgrades && dpkg-reconfigure -plow unattended-upgrades
   ```
   Uji login SSH dengan user `deploy` di terminal lain **sebelum** menutup sesi root.

## 2. Paket

```bash
sudo apt install -y postgresql postgresql-contrib git curl age rsync   # Ubuntu 24.04: Postgres 16
# Node.js 22 LTS (NodeSource). Cek petunjuk terbaru di https://github.com/nodesource/distributions
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo corepack enable && sudo corepack prepare pnpm@latest --activate
# Caddy: ikuti https://caddyserver.com/docs/install#debian-ubuntu-raspbian
```

## 3. User dan folder

```bash
sudo useradd --system --home /opt/lintasartha --shell /usr/sbin/nologin lintas
sudo useradd --system --no-create-home --shell /usr/sbin/nologin lintasbackup
sudo mkdir -p /opt/lintasartha/releases /etc/lintasartha /var/backups/lintas
sudo chown lintasbackup:lintasbackup /var/backups/lintas && sudo chmod 700 /var/backups/lintas
sudo git clone https://github.com/agsyarif/lintasartha /opt/lintasartha/src   # repo privat: pakai deploy key
```

## 4. Postgres

Pastikan hanya localhost (`/etc/postgresql/16/main/postgresql.conf` -> `listen_addresses = 'localhost'`, itu bawaan Ubuntu). Lalu buat role dan database. Password dibuat acak dan **dicatat di password manager**:

```bash
export OWNER_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"
export APP_USER_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"
echo "owner: $OWNER_PASSWORD"; echo "app_user: $APP_USER_PASSWORD"      # catat, lalu bersihkan layar
sudo -E bash /opt/lintasartha/src/deploy/setup-db.sh
```

Skrip ini membuat `lintas_owner` dan `app_user` (tanpa hak istimewa), database `lintas` milik `lintas_owner`, dan mencabut `connect` untuk publik. Aman dijalankan ulang.

## 5. File env

```bash
cd /opt/lintasartha/src/deploy
sudo install -m 640 -o root -g lintas app.env.example /etc/lintasartha/app.env
sudo install -m 600 -o root -g root  migrate.env.example /etc/lintasartha/migrate.env
sudo install -m 640 -o root -g lintasbackup backup.env.example /etc/lintasartha/backup.env
sudo nano /etc/lintasartha/app.env      # isi password, domain, secret, Google, ALLOWED_EMAILS
sudo nano /etc/lintasartha/migrate.env  # password lintas_owner
sudo nano /etc/lintasartha/backup.env   # lihat bagian 7
```

`BETTER_AUTH_SECRET`: `openssl rand -base64 32`. `BETTER_AUTH_URL` harus `https://domainmu` (cookie jadi `Secure` otomatis). Jangan pernah memasukkan `DATABASE_URL_ADMIN` ke `app.env`.

**Google OAuth** (console.cloud.google.com -> APIs & Services -> Credentials -> OAuth client, tipe Web): Authorized redirect URI = `https://domainmu/api/auth/callback/google`. Selama consent screen berstatus "Testing", tambahkan emailmu sebagai test user.

## 6. Service, Caddy, deploy pertama

```bash
sudo cp /opt/lintasartha/src/deploy/lintasartha.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable lintasartha
sudo cp /opt/lintasartha/src/deploy/Caddyfile /etc/caddy/Caddyfile      # ganti lintas.example.com
sudo systemctl reload caddy
cd /opt/lintasartha/src && sudo bash deploy/deploy.sh
```

`deploy.sh` melakukan: `git pull`, `pnpm install --frozen-lockfile`, build rilis ke `/opt/lintasartha/releases/<waktu>`, **backup sebelum migrasi** (bila `backup.env` sudah diisi), `scripts/migrate.sh` (role pemilik), mengganti symlink `current`, restart, dan cek kesehatan. Hanya 3 rilis terakhir disimpan.

Update berikutnya: `cd /opt/lintasartha/src && sudo bash deploy/deploy.sh`.
Rollback: `sudo ln -sfn /opt/lintasartha/releases/<rilis-lama> /opt/lintasartha/current && sudo systemctl restart lintasartha`. Catatan: migrasi **tidak** ikut mundur. Karena itu migrasi harus kompatibel mundur satu rilis, dan backup sebelum migrasi adalah jaring pengaman.

## 7. Backup terenkripsi (wajib, bukan opsional)

Di Neon ada restore bawaan; di VPS tidak. Kalau disk rusak atau VPS hilang tanpa backup di luar mesin ini, **semua data keuangan hilang**.

Cara kerja: `pg_dump` -> dienkripsi dengan **kunci publik** `age` -> file `.dump.age`. VPS hanya menyimpan kunci publik, jadi pencuri VPS atau backup tidak bisa membukanya.

1. **Di komputermu (bukan VPS):** `age-keygen -o lintas-backup-key.txt`. Simpan file itu di password manager dan satu salinan offline. **Kalau kunci ini hilang, semua backup tidak bisa dibuka.** Salin baris `Public key: age1...`.
2. Isi `/etc/lintasartha/backup.env`: `BACKUP_AGE_RECIPIENT=age1...`, password `lintas_owner`, dan **`BACKUP_UPLOAD_CMD`** ke tempat di luar VPS (contoh rclone/scp ada di berkas). Tanpa upload, backup ikut hilang bersama VPS; skrip memberi peringatan.
3. Pasang unit lalu coba sekali: `sudo cp deploy/lintas-backup.service deploy/lintas-backup.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl start lintas-backup`, lalu `journalctl -u lintas-backup -n 20 --no-pager` harus menampilkan `backup: ...` dan `upload: selesai`.
4. Aktifkan jadwal harian: `sudo systemctl enable --now lintas-backup.timer`. Cek: `systemctl list-timers lintas-backup.timer`.

### Uji pulih (kriteria selesai M6: "restore pernah dicoba")

Lakukan **sebelum** kamu mengandalkan app ini, lalu ulangi sebulan sekali (mis. setiap habis check-in bulanan). Paling aman di komputermu, bukan di VPS:

```bash
scp deploy@vps:/var/backups/lintas/lintas-<waktu>.dump.age* .        # atau ambil dari tempat upload
# Di komputer dengan Postgres lokal (role yang boleh CREATE DATABASE) dan role app_user ada
# (db/init/00_app_user.sql membuatnya untuk dev):
export BACKUP_AGE_IDENTITY=/jalur/lintas-backup-key.txt
export RESTORE_TEST_URL=postgres://owner:...@localhost:5432/postgres
export RESTORE_TEST_APP_URL=postgres://app_user:...@localhost:5432/postgres   # opsional: uji RLS setelah pulih
bash scripts/restore-test.sh lintas-<waktu>.dump.age
```

Skrip memeriksa checksum, memulihkan ke database sementara, lalu memastikan: migrasi tercatat, 8 tabel domain ber-RLS, fungsi `save_checkin` ada, role `app_user` tanpa hak istimewa, jumlah baris, dan (dengan `RESTORE_TEST_APP_URL`) isolasi user setelah pulih. Database sementara dihapus. Keluaran `RESTORE TEST LOLOS` = backup bisa dipakai.

### Pemulihan setelah bencana (VPS baru)

1. Ulangi bagian 1-5 di VPS baru (`setup-db.sh` membuat role dan database kosong; **jangan** menjalankan migrasi dulu).
2. Pulihkan: `age -d -i lintas-backup-key.txt lintas-<waktu>.dump.age | pg_restore --no-owner --dbname=postgres://lintas_owner:...@127.0.0.1/lintas`
3. `sudo bash deploy/deploy.sh` (migrasi yang sudah tercatat dilewati; yang baru dijalankan), lalu cek bagian 8.

## 8. Verifikasi setelah deploy

```bash
curl -sI https://domainmu/login | head -1                         # HTTP/2 200
systemctl status lintasartha --no-pager | head -5                 # active (running)
journalctl -u lintasartha -n 30 --no-pager                        # tanpa "Role guard" error
ss -ltnp | grep -E ':(3000|5432)'                                 # keduanya 127.0.0.1, bukan 0.0.0.0
sudo ufw status                                                   # hanya 22, 80, 443
sudo tr '\0' '\n' < /proc/$(systemctl show -p MainPID --value lintasartha)/environ | grep -c ADMIN   # harus 0
sudo -u postgres psql -qtA -c "select rolsuper, rolbypassrls from pg_roles where rolname = 'app_user'"  # f|f
```

Lalu di browser: login dengan Google (email di `ALLOWED_EMAILS`), buat kantong, check-in, lihat Home. Coba login dengan email lain: harus ditolak. Di Settings, unduh data JSON.

## 9. Daftar centang M6 (centang sendiri)

- [ ] App berjalan di `https://domainmu` dengan `DATABASE_URL` = `app_user`
- [ ] `DATABASE_URL_ADMIN` tidak ada di environment proses app (perintah `grep -c ADMIN` di atas = 0)
- [ ] Postgres dan Node hanya di 127.0.0.1; firewall hanya 22/80/443
- [ ] Login Google berhasil; email asing ditolak
- [ ] `backup.sh` berjalan, file terunggah ke luar VPS, kunci privat age tersimpan di luar VPS (dua tempat)
- [ ] **`restore-test.sh` pernah lolos pada backup asli dari VPS**
- [ ] Timer backup aktif (`systemctl list-timers`)

## Risiko yang perlu kamu tahu

- **Satu VPS = satu titik gagal.** Tidak ada replikasi. Ketahanan data bergantung seluruhnya pada backup di luar VPS dan kunci age yang aman.
- **Kunci age hilang = backup tak bisa dibuka.** Simpan di dua tempat terpisah.
- **Tidak ada CSP.** Header dasar (nosniff, frame DENY, referrer, permissions, HSTS via Caddy) ada, tapi Content-Security-Policy belum dibuat karena Next memakai script inline; perlu nonce. Pekerjaan terpisah.
- **Patching jadi tugasmu.** `unattended-upgrades` mengurus paket OS; versi Node dan dependensi npm dipantau manual (`pnpm audit` berkala).
- **Build di VPS kecil** bisa kehabisan memori. Tambahkan swap atau build di komputer lain.
- **Migrasi tidak ikut rollback** (lihat bagian 6).
