# Sistem Informasi Rekomendasi Jenis Pakan Ikan Lele

Starter project menggunakan HTML, CSS, JavaScript, Supabase PostgreSQL, dan Vercel.

## Struktur
- `login.html`: halaman login admin.
- `dashboard.html`: dashboard awal.
- `data-ikan.html`, `data-pakan.html`, `kriteria.html`, `aturan.html`, `rekomendasi.html`, `laporan.html`: kerangka halaman modul.
- `assets/js/supabase-client.js`: konfigurasi koneksi Supabase.
- `supabase/schema.sql`: SQL untuk membuat tabel, relasi, seed awal, trigger, dan RLS.

## Langkah 1. Siapkan Supabase
1. Buat project di Supabase.
2. Buka SQL Editor.
3. Jalankan seluruh isi `supabase/schema.sql` pada project baru.
4. Buka Authentication > Users dan buat akun admin.
5. Salin UUID akun tersebut.
6. Di SQL Editor jalankan:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = 'GANTI_DENGAN_UUID_USER';
```

Trigger akan membuat profil dengan role `pending`. Perintah di atas memberikan role admin secara manual. Jangan mengaktifkan pendaftaran publik untuk aplikasi admin-only.

## Langkah 2. Hubungkan website ke Supabase
1. Buka Project Settings > API.
2. Salin Project URL.
3. Salin Publishable key (atau anon key pada project lama).
4. Isi kedua nilai tersebut di `assets/js/supabase-client.js`.

Publishable/anon key memang digunakan di browser. Keamanan harus bergantung pada RLS dan policy. Jangan pernah memasukkan `service_role` atau secret key ke file frontend.

## Langkah 3. Jalankan lokal
1. Buka folder project di Visual Studio Code.
2. Pasang ekstensi Live Server.
3. Klik kanan `login.html`, pilih Open with Live Server.
4. Login menggunakan akun admin yang sudah dibuat.

Jangan membuka file HTML langsung dengan skema `file://`, karena modul JavaScript dan permintaan jaringan dapat bermasalah.

## Langkah 4. Deploy ke Vercel
1. Simpan project ke repository GitHub.
2. Masuk ke Vercel dan impor repository.
3. Pilih framework preset `Other`.
4. Untuk starter HTML statis ini, tidak perlu build command. Pastikan root directory mengarah ke folder yang berisi `index.html`.
5. Deploy.

Karena ini website statis, URL dan publishable key Supabase di file frontend akan terlihat oleh pengunjung. Itu normal untuk publishable key, selama RLS dan policy benar.

## Catatan database dan AI
- Kategori awal Starter, Grower, dan Finisher hanya data awal.
- Kriteria awal: panjang rata-rata, bobot rata-rata, dan fase pemeliharaan.
- SQL belum memasukkan rentang ukuran ikan atau aturan rekomendasi. Nilai tersebut harus ditetapkan dari sumber teknis yang dapat dipertanggungjawabkan.
- Aturan baru dibuat nonaktif dan berstatus `belum_divalidasi`. Setelah sumbernya diperiksa, ubah status menjadi `tervalidasi` dan aktifkan.
- Mesin Forward Chaining akan membaca fakta input dan aturan aktif-tervalidasi. Jika aturan tidak cocok, aplikasi harus menyatakan rekomendasi tidak tersedia. Jika aturan berbeda menghasilkan kategori berbeda, aplikasi harus menandai konflik.

## Catatan implementasi
File halaman selain login dan dashboard masih berupa kerangka. Modul CRUD, mesin Forward Chaining, dan laporan akan dibuat bertahap setelah koneksi Supabase berhasil diuji.
