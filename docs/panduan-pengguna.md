# Panduan Pengguna SIMPRES Sulsel

Panduan ini menjelaskan cara memakai SIMPRES sesuai peran masing-masing. Aplikasi dapat dibuka dari komputer
maupun ponsel melalui peramban (Chrome, Edge, Firefox, atau Safari).

## Peran pengguna

| Peran | Yang dapat dilakukan |
|---|---|
| Pemantau | Melihat peta, tabel, dan dashboard. Tidak mengisi data. |
| Pengawas | Mengisi realisasi fisik bulanan untuk ruas jalan atau saluran irigasi pada paket yang ditugaskan. |
| Admin | Semua akses pemantau, ditambah mengelola akun, penugasan paket, rencana fisik, geometri garis, dan koreksi realisasi. |

Ada dua akun admin bawaan dengan hak yang sama: `admin` dipegang Bappelitbangda, dan `admin_sm` dipegang
SuperMap Indonesia sebagai administrator sistem.

Akun dibuat oleh admin. Bila lupa password, silakan hubungi admin untuk mengatur ulang.

## Masuk dan keluar

1. Buka alamat SIMPRES yang diberikan admin.
2. Isi username dan password, lalu tekan **Masuk**.
3. Centang **Ingat saya** hanya pada perangkat pribadi.

Pengawas langsung diarahkan ke halaman **Ruas saya**. Peran lain diarahkan ke **Peta Preservasi**.

Untuk keluar, buka menu **Akun** di ponsel atau tombol keluar di bagian bawah menu samping, lalu konfirmasi.
Sebaiknya selalu keluar bila memakai perangkat bersama.

## Istilah yang dipakai

- **Ruas** dipakai untuk jalan, **saluran** untuk irigasi. Keduanya dikelompokkan dalam **paket** pekerjaan.
- **Rencana** adalah target progres fisik kumulatif (%) sampai bulan tertentu, ditetapkan oleh admin.
- **Realisasi** adalah progres fisik kumulatif (%) yang sudah dicapai, diisi oleh pengawas.
- **Deviasi** adalah selisih realisasi dikurangi rencana. Angka negatif berarti pekerjaan tertinggal dari rencana.
- **Status** menunjukkan tahap pekerjaan: Belum mulai, Dalam pengerjaan, atau Selesai.
- **Titik perkiraan** adalah lokasi ruas atau saluran yang belum memiliki garis di peta.

Di sebagian besar halaman tersedia pilihan jenis **Jalan & irigasi**, **Preservasi jalan**, atau
**Rehabilitasi irigasi** untuk menyaring data yang ditampilkan.

## Peta Preservasi

Halaman ini menampilkan seluruh ruas jalan dan saluran irigasi dengan warna sesuai status.

- Klik garis atau titik untuk membuka detail: paket, kontraktor, rencana, realisasi, deviasi, riwayat isian, dan foto.
- Daftar paket di panel kiri dapat dibuka untuk melihat ruas atau saluran di dalamnya.
- Legenda di pojok peta dipakai untuk menyembunyikan atau menampilkan garis jalan, garis irigasi, dan titik perkiraan
  secara terpisah.
- Penyaring kabupaten/kota, status, dan bulan tersedia di bagian atas.

Di ponsel, ringkasan ruas tampil sebagai kartu di bawah peta. Geser kartu ke samping untuk berpindah ruas,
lalu ketuk kartu untuk membuka detailnya.

## Tabel Ruas dan Saluran

Tabel memuat semua ruas dan saluran beserta jenis preservasi, paket, rencana, realisasi, deviasi, status, dan foto terakhir.

- Klik judul kolom untuk mengurutkan. Klik sekali lagi untuk membalik urutan.
- Jumlah baris per halaman dapat dipilih (10, 25, 50, atau 100).
- Klik foto kecil untuk melihatnya dalam ukuran besar.
- Tombol **Unduh CSV** menyimpan isi tabel sesuai penyaring yang aktif. Berkas ini dapat dibuka di Excel.

## Dashboard

Dashboard merangkum progres bulan yang dipilih:

- jumlah ruas dan saluran menurut status,
- kurva rencana dibandingkan realisasi dari bulan ke bulan,
- daftar ruas dan saluran yang tertinggal dari rencana, diurutkan dari deviasi terbesar.

Klik nama ruas pada daftar tersebut untuk membuka lokasinya di peta.

## Mengisi realisasi (pengawas)

1. Buka **Ruas saya**. Halaman ini hanya menampilkan paket yang ditugaskan kepada Anda.
2. Pilih ruas atau saluran, lalu tekan **Isi realisasi**.
3. Periksa angka **Rencana bulan ini** dan **Realisasi bulan lalu** sebagai acuan.
4. Isi realisasi kumulatif sampai bulan ini dalam persen, misalnya `70,3`.
5. Bila perlu, tambahkan catatan singkat, misalnya jenis pekerjaan yang sedang berjalan.
6. Tambahkan foto dokumentasi dari kamera atau galeri, paling banyak 5 foto. Foto diperkecil otomatis sebelum dikirim.
7. Tekan **Simpan**.

Isian yang belum terkirim disimpan sementara di perangkat. Bila sinyal terputus atau sesi berakhir, angka dan
catatan tidak hilang dan dapat dikirim ulang setelah masuk kembali. Foto perlu dipilih ulang dalam keadaan tersebut.

Bila rencana bulan itu belum ditetapkan, halaman akan menampilkan keterangan **Rencana belum ditetapkan admin**.
Realisasi tetap dapat diisi.

Isian pada bulan yang sama dapat diperbaiki dengan membuka kembali ruas tersebut. Nilai, catatan, dan foto
sebelumnya akan dimuat, sehingga foto lama dapat dihapus atau ditambah.

## Riwayat isian (admin)

Halaman ini memperlihatkan semua isian dari pengawas. Penyaring yang tersedia:

- kata kunci (nama atau kode ruas),
- jenis preservasi,
- bulan,
- pengisi, dapat dipilih satu, beberapa, atau semua.

Tekan **Hapus filter** untuk kembali ke tampilan awal. Tab status mengelompokkan ruas pada bulan tersebut menjadi
**Belum diisi**, **Terkirim**, dan **Diedit** (sudah dikoreksi setelah dikirim; isian lama tetap tersimpan di riwayat).

Admin juga dapat mengoreksi realisasi dari halaman isian. Setiap koreksi wajib disertai **Alasan koreksi**,
misalnya hasil opname ulang, dan tercatat di riwayat.

## Geometri garis (admin)

Halaman ini dipakai untuk melengkapi garis ruas jalan atau saluran irigasi yang masih berupa titik perkiraan.

1. Pilih **Garis yang diedit**: Ruas jalan atau Saluran irigasi.
2. Pilih tab **Tanpa garis**, **Bergaris**, atau **Semua**, kemudian pilih ruas.
3. Gambar garis langsung di peta, atau unggah berkas SHP (dalam zip) maupun GeoPackage.
4. Periksa hasilnya, lalu tekan **Simpan garis**.

Garis yang sudah tersimpan dapat dihapus kembali, sehingga ruas kembali ditampilkan sebagai titik perkiraan.
Tombol **Lengkapi atribut** mengisi kode ruas yang kosong berdasarkan titik perkiraan terdekat.

Garis juga dapat diedit dari QGIS (WFS-T) atau iDesktopX. Petunjuknya tersedia di bagian
**Cara edit di QGIS / iDesktopX** pada halaman ini.

## Pengaturan (admin)

### Kelola akun

- Tambah akun baru, pilih peran, OPD, dan paket yang diawasi (khusus pengawas).
- Ubah nama, username, peran, atau penugasan paket.
- Atur ulang password pengguna.
- Hapus akun yang tidak dipakai lagi. Isian dari akun tersebut tetap tersimpan.

### Rencana

Rencana fisik bulanan diatur dalam empat langkah:

1. **Pilih paket**: semua paket atau beberapa paket tertentu.
2. **Pilih cara**: edit langsung di layar, atau unduh templat CSV, isi di Excel, lalu unggah kembali.
3. **Ubah nilai**: pada edit langsung, paket ditampilkan satu per satu. Gunakan pemilih paket untuk berpindah.
4. **Periksa dan simpan**: aplikasi menampilkan nilai yang akan berubah dan baris yang bermasalah. Isi alasan
   perubahan bila diperlukan, misalnya `Adendum 1`, lalu tekan **Yakin, simpan**.

Tidak ada perubahan yang tersimpan sebelum tombol **Yakin, simpan** ditekan. Setiap penyimpanan tercatat di
bagian riwayat di bawahnya.

Templat CSV memakai pemisah titik koma dan koma desimal agar langsung terbaca oleh Excel berbahasa Indonesia.

### Tentang aplikasi

Berisi informasi pengembang dan versi komponen yang dipakai.

## Bantuan

Bila menemukan kendala, silakan sampaikan kepada admin SIMPRES dengan menyertakan nama halaman, langkah yang
dilakukan, dan tangkapan layar pesan yang muncul.
