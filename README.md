# SIMPRES Sulsel

SIMPRES adalah aplikasi WebGIS untuk memantau progres preservasi ruas jalan dan rehabilitasi saluran irigasi
di Provinsi Sulawesi Selatan. Aplikasi ini dikembangkan oleh SuperMap Indonesia untuk Bappelitbangda Provinsi Sulawesi Selatan.

Pengawas lapangan mengisi realisasi fisik setiap bulan, termasuk foto dokumentasi, dari ponsel. Pimpinan dan
pemantau melihat hasilnya di peta, tabel, dan dashboard. Admin mengelola akun, rencana fisik per bulan, dan
geometri garis ruas.

Cara memakai aplikasi untuk setiap peran dijelaskan di [docs/panduan-pengguna.md](docs/panduan-pengguna.md).

## Komponen

| Bagian | Isi |
|---|---|
| `api/` | Server Node.js 24 + Express 5: login, data progres, foto, dan proxy terbatas ke SuperMap iServer |
| `web/` | Tampilan React 19 + Vite 8, peta dengan SuperMap iClient for MapLibre GL, Tailwind CSS 4, ECharts 6 |
| `api/db/` | Migrasi skema PostgreSQL dan skrip pengisian data awal |
| `api/data/contoh/` | Data contoh fiktif untuk mencoba aplikasi tanpa iServer |
| `scripts/` | Skrip bantu untuk menyiapkan data contoh dan konversi data |

Data asli klien tidak disertakan di repositori ini.

## Kebutuhan

- Node.js 24 LTS (minimal 22.12)
- PostgreSQL 14 atau lebih baru
- SuperMap iServer 12, bila geometri dibaca dari layanan iServer. Untuk mencoba saja, data contoh di `api/data/contoh/` sudah cukup.

## Instalasi

Contoh perintah di bawah memakai PowerShell di Windows. Di Linux atau macOS perintahnya sama, kecuali `copy` diganti `cp`.

### 1. Siapkan database

Jalankan di psql atau pgAdmin sebagai pengguna `postgres`:

```sql
CREATE USER simpres WITH PASSWORD 'ganti-password';
CREATE DATABASE simpres OWNER simpres;
```

### 2. Isi konfigurasi

```powershell
cd api
copy .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Buka `api/.env`, lalu isi paling tidak:

- `SESSION_SECRET` dengan hasil perintah `node -e` di atas
- `DATABASE_URL` sesuai database pada langkah 1
- `ISERVER_URL`, `ISERVER_USER`, dan `ISERVER_PASSWORD` untuk akun iServer khusus aplikasi
- `SEED_ADMIN_PASSWORD` sebagai password awal akun `admin` untuk admin Bappelitbangda (minimal 10 karakter)
- `SEED_ADMIN_SM_PASSWORD` sebagai password awal akun `admin_sm` untuk administrator sistem dari SuperMap Indonesia (minimal 10 karakter, opsional)

Bila belum ada iServer, ubah `GEO_SOURCE=file` agar garis ruas dibaca dari data contoh. `ISERVER_URL`,
`ISERVER_USER`, dan `ISERVER_PASSWORD` tetap perlu diisi dengan nilai apa saja.

Berkas `.env` berisi rahasia. Simpan hanya di server atau komputer sendiri dan jangan dibagikan.

### 3. Pasang dependensi

```powershell
cd api
npm install
cd ..\web
npm install
```

### 4. Buat tabel dan akun admin

```powershell
cd api
npm run db:migrate
npm run db:seed:admin      # akun admin, dan admin_sm bila SEED_ADMIN_SM_PASSWORD diisi
npm run db:seed:contoh     # opsional: paket dan ruas contoh
npm run db:seed:pengguna   # opsional: akun demo pemantau dan pengawas, memakai SEED_DEMO_PASSWORD
```

### 5. Jalankan

Buka dua terminal:

```powershell
# Terminal 1
cd api
npm run dev

# Terminal 2
cd web
npm run dev
```

Setelah itu buka http://localhost:5173 dan masuk dengan akun `admin` serta password dari `SEED_ADMIN_PASSWORD`.

Untuk mencoba dari ponsel di jaringan Wi-Fi yang sama, jalankan `npm run dev -- --host` di folder `web`
lalu buka alamat Network yang tampil di terminal.

## Pengujian

```powershell
cd api
npm test
cd ..\web
npm test
```

Test API memerlukan database kosong bernama `simpres_test`. Alamatnya diatur lewat variabel `TEST_DATABASE_URL`,
misalnya:

```powershell
$env:TEST_DATABASE_URL = "postgres://simpres:ganti-password@localhost:5432/simpres_test"
```

## Mode produksi

```powershell
cd web
npm run build
cd ..\api
npm start
```

Atur `NODE_ENV=production` di `api/.env`. Dalam mode ini API juga menyajikan hasil build web, sehingga cukup satu
port (bawaan 5070). Mode produksi harus berjalan di belakang HTTPS karena cookie login memakai atribut Secure.

## Keamanan

- Semua rahasia (password database, akun iServer, kunci sesi) hanya disimpan di `api/.env`.
- Browser tidak pernah menerima token iServer. Permintaan peta lewat `/iserver` diteruskan oleh API hanya untuk
  pengguna yang sudah login dan hanya ke alamat layanan yang diizinkan. Alamat admin, manager, dan security iServer selalu ditolak.
- Akun iServer untuk aplikasi sebaiknya hanya diberi hak yang dibutuhkan: membaca layanan peta dan data, ditambah
  hak menulis WFS bila fitur edit geometri dipakai.

## Masalah yang sering muncul

| Gejala | Penyebab dan solusi |
|---|---|
| `Konfigurasi .env tidak valid` | Ada isian `api/.env` yang kosong atau salah format. Pesan error menyebutkan variabelnya. |
| `Tidak bisa terhubung ke PostgreSQL` | PostgreSQL belum berjalan atau `DATABASE_URL` salah. |
| Halaman `localhost:5070` tidak ditemukan | Dalam mode pengembangan, web dibuka di port 5173, bukan 5070. |
| API berhenti setelah pesan "berjalan di localhost:5070" | Port 5070 sedang dipakai proses lain. Hentikan proses tersebut, lalu jalankan ulang. |
| Peta dasar abu-abu | Komputer tidak bisa mengakses `tile.openstreetmap.org`. |
| `/iserver/...` membalas 502 | `ISERVER_URL` salah, iServer tidak aktif, atau akun iServer salah. |
| `/iserver/...` membalas 403 | Alamat layanan tidak termasuk daftar yang diizinkan. |
| `SASL: client password must be a string` saat `npm test` | `TEST_DATABASE_URL` belum diatur di terminal tersebut. |

## Pengembang

SuperMap Indonesia, untuk Bappelitbangda Provinsi Sulawesi Selatan.
