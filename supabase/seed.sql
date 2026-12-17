-- Seed Data Awal WarungCatat untuk Uji Coba & Demo
-- Jalankan setelah schema.sql

do $$
declare
  v_warung_id uuid;
  v_beras uuid;
  v_minyak uuid;
  v_indomie uuid;
  v_telur uuid;
  v_gula uuid;
  v_kopi uuid;
  v_teh uuid;
  v_gas uuid;
  v_bu_siti uuid;
  v_pak_budi uuid;
  v_mas_eko uuid;
  v_tx1 uuid;
  v_tx2 uuid;
  v_tx3 uuid;
begin
  -- Pastikan tidak menduplikasi seed jika sudah ada warung
  if exists (select 1 from public.warungs limit 1) then
    return;
  end if;

  insert into public.warungs (name, owner_name, phone, plan)
  values ('Warung Berkah Ibu Ani', 'Ibu Ani', '081234567890', 'free')
  returning id into v_warung_id;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Beras Ramos 5kg', 'Sembako', 66000, 72000, 8, 3, 'karung') returning id into v_beras;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'MinyakKita 1L', 'Sembako', 15500, 17500, 4, 5, 'pouch') returning id into v_minyak;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Indomie Goreng', 'Mie & Snack', 2700, 3500, 36, 10, 'bks') returning id into v_indomie;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Telur Ayam 1kg', 'Sembako', 26500, 29000, 6, 4, 'kg') returning id into v_telur;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Gula Pasir 1kg', 'Sembako', 16500, 18500, 12, 4, 'kg') returning id into v_gula;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Kopi Kapal Api Mix', 'Minuman', 1300, 2000, 24, 10, 'sachet') returning id into v_kopi;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Teh Pucuk Harum 350ml', 'Minuman', 2800, 4000, 3, 6, 'botol') returning id into v_teh;

  insert into public.products (warung_id, name, category, buy_price, sell_price, stock, min_stock, unit)
  values (v_warung_id, 'Gas LPG 3kg', 'Lainnya', 18500, 22000, 5, 3, 'tabung') returning id into v_gas;

  -- Pelanggan kasbon
  insert into public.customers (warung_id, name, phone)
  values (v_warung_id, 'Bu Siti (RT 03)', '6281234567801') returning id into v_bu_siti;

  insert into public.customers (warung_id, name, phone)
  values (v_warung_id, 'Pak Budi (Bengkel)', '6281234567802') returning id into v_pak_budi;

  insert into public.customers (warung_id, name, phone)
  values (v_warung_id, 'Mas Eko', '6281234567803') returning id into v_mas_eko;

  -- Kasbon lewat jatuh tempo (Overdue 2 hari)
  insert into public.transactions (warung_id, customer_id, payment_type, total_amount, total_hpp, paid_amount, status, due_date, note, created_at)
  values (v_warung_id, v_bu_siti, 'kasbon', 89500, 81500, 0, 'belum_lunas', current_date - interval '2 days', 'Beras 5kg + Minyak 1L', now() - interval '5 days')
  returning id into v_tx1;

  insert into public.transaction_items (transaction_id, product_id, product_name, qty, sell_price, buy_price)
  values
    (v_tx1, v_beras, 'Beras Ramos 5kg', 1, 72000, 66000),
    (v_tx1, v_minyak, 'MinyakKita 1L', 1, 17500, 15500);

  -- Kasbon jatuh tempo hari ini
  insert into public.transactions (warung_id, customer_id, payment_type, total_amount, total_hpp, paid_amount, status, due_date, note, created_at)
  values (v_warung_id, v_pak_budi, 'kasbon', 22000, 18500, 10000, 'cicil', current_date, 'Gas LPG 3kg (baru bayar 10rb)', now() - interval '3 days')
  returning id into v_tx2;

  insert into public.transaction_items (transaction_id, product_id, product_name, qty, sell_price, buy_price)
  values (v_tx2, v_gas, 'Gas LPG 3kg', 1, 22000, 18500);

  insert into public.kasbon_payments (transaction_id, amount, note)
  values (v_tx2, 10000, 'Cicilan awal');

  -- Transaksi tunai hari ini (agar rekap laba langsung terisi)
  insert into public.transactions (warung_id, customer_id, payment_type, total_amount, total_hpp, paid_amount, status, note, created_at)
  values (v_warung_id, null, 'tunai', 36000, 31900, 36000, 'lunas', 'Belanja pagi', now())
  returning id into v_tx3;

  insert into public.transaction_items (transaction_id, product_id, product_name, qty, sell_price, buy_price)
  values
    (v_tx3, v_telur, 'Telur Ayam 1kg', 1, 29000, 26500),
    (v_tx3, v_indomie, 'Indomie Goreng', 2, 3500, 2700);

  -- Contoh riwayat cek barang masuk dari sales (ada selisih pesanan)
  insert into public.stock_logs (warung_id, product_id, source_type, source_name, qty_ordered, qty_received, buy_price, note, created_at)
  values
    (v_warung_id, v_teh, 'sales', 'Sales Sosro/Mayora', 12, 10, 2800, 'Kurang 2 botol dari DO, dijanjikan minggu depan', now() - interval '1 day'),
    (v_warung_id, v_minyak, 'pasar', 'Pasar Pagi', 10, 10, 15500, 'Harga modal naik Rp 500 dari minggu lalu', now() - interval '2 days');
end $$;
