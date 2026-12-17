# WarungCatat — Prototype MVP (Checkpoint 3)

Sistem informasi pencatatan transaksi cepat, kasbon pelanggan, cek barang masuk (sales/pasar), dan rekap untung harian berbasis HPP untuk **Pemilik Warung Kelontong**.

## Struktur Direktori
- `index.html` — Antarmuka Mobile-First (nyaman untuk satu tangan)
- `css/styles.css` — Design tokens & komponen UI
- `js/config.js` — Konfigurasi Supabase & Midtrans Sandbox Client Key
- `js/supabase-client.js` — Layer database Supabase (dengan fallback preview lokal)
- `js/app.js` — Logika 5 alur utama (Masuk, Kasir, Kasbon + Tagih WA, Stok & Cek Sales, Rekap HPP & Upgrade Pro)
- `supabase/schema.sql` — Struktur tabel PostgreSQL di Supabase
- `supabase/seed.sql` — Data contoh warung kelontong untuk testing
- `supabase/functions/create-midtrans-snap/index.ts` — Edge Function untuk Midtrans Snap Sandbox

## Panduan Testing ke 3 Narasumber (Sesuai Metrik Slide 7)
1. **Narasumber 2 (Jam Ramai):** Buka tab **Kasir**, cari barang, tap **+ Pilih**, klik **TUNAI** → target **≤ 10 detik**.
2. **Narasumber 2 & 3 (Kasbon):** Pilih barang, klik **KASBON**, pilih pelanggan + jatuh tempo → target **< 20 detik**. Buka tab **Kasbon** untuk temukan yang jatuh tempo/terlambat → target **< 1 menit**. Coba tombol **Tagih via WA**.
3. **Narasumber 3 (Barang Masuk Sales):** Buka tab **Stok & Sales** → **+ Cek Barang Masuk**, isi pesanan vs datang berbeda (misal pesan 12, datang 10) → selisih langsung muncul dan tercatat.
4. **Narasumber 1 (Rekap Untung & HPP):** Ubah harga modal saat barang masuk, lalu catat transaksi baru dan cek tab **Rekap & Pro** → laba bersih otomatis mengikuti HPP terbaru.
5. **Validasi Harga (Semua Narasumber):** Tunjukkan kartu **Paket Pro Rp 15.000/bulan** (~Rp 500/hari) dan tanyakan kesediaan berlangganan.
