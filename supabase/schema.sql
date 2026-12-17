-- WarungCatat Database Schema (Supabase PostgreSQL)
-- Jalankan di Supabase SQL Editor atau via Supabase MCP apply_migration

create extension if not exists "pgcrypto";

-- 1. Tabel Warung (Profil Toko & Paket Langganan)
create table if not exists public.warungs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_name text not null,
  phone text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  pro_until timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Tabel Produk & HPP Terbaru
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  warung_id uuid not null references public.warungs(id) on delete cascade,
  name text not null,
  category text not null default 'Sembako',
  buy_price integer not null check (buy_price >= 0),
  sell_price integer not null check (sell_price >= 0),
  stock integer not null default 0,
  min_stock integer not null default 5,
  unit text not null default 'pcs',
  updated_at timestamptz not null default now()
);

-- 3. Tabel Barang Masuk / Cek Sales (Solusi Selisih Pesanan & Update HPP)
create table if not exists public.stock_logs (
  id uuid primary key default gen_random_uuid(),
  warung_id uuid not null references public.warungs(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  source_type text not null default 'sales' check (source_type in ('sales', 'pasar')),
  source_name text not null,
  qty_ordered integer not null check (qty_ordered >= 0),
  qty_received integer not null check (qty_received >= 0),
  buy_price integer not null check (buy_price >= 0),
  note text,
  created_at timestamptz not null default now()
);

-- 4. Tabel Pelanggan Kasbon
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  warung_id uuid not null references public.warungs(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- 5. Tabel Transaksi (Tunai & Kasbon)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  warung_id uuid not null references public.warungs(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  payment_type text not null check (payment_type in ('tunai', 'kasbon')),
  total_amount integer not null check (total_amount >= 0),
  total_hpp integer not null check (total_hpp >= 0),
  paid_amount integer not null default 0 check (paid_amount >= 0),
  status text not null default 'lunas' check (status in ('lunas', 'belum_lunas', 'cicil')),
  due_date date,
  note text,
  created_at timestamptz not null default now()
);

-- 6. Detail Item Transaksi (Menyimpan snapshot HPP saat transaksi terjadi)
create table if not exists public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  qty integer not null check (qty > 0),
  sell_price integer not null check (sell_price >= 0),
  buy_price integer not null check (buy_price >= 0)
);

-- 7. Riwayat Cicilan / Pelunasan Kasbon
create table if not exists public.kasbon_payments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  amount integer not null check (amount > 0),
  note text,
  created_at timestamptz not null default now()
);

-- Index untuk performa query cepat di HP
create index if not exists idx_products_warung on public.products(warung_id);
create index if not exists idx_transactions_warung_date on public.transactions(warung_id, created_at desc);
create index if not exists idx_transactions_status on public.transactions(warung_id, status, due_date);
create index if not exists idx_stock_logs_warung on public.stock_logs(warung_id, created_at desc);

-- RLS Policies untuk Prototype / Uji Coba Lapangan (Akses cepat tanpa login kompleks)
alter table public.warungs enable row level security;
alter table public.products enable row level security;
alter table public.stock_logs enable row level security;
alter table public.customers enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;
alter table public.kasbon_payments enable row level security;

create policy "Prototype public access warungs" on public.warungs for all using (true) with check (true);
create policy "Prototype public access products" on public.products for all using (true) with check (true);
create policy "Prototype public access stock_logs" on public.stock_logs for all using (true) with check (true);
create policy "Prototype public access customers" on public.customers for all using (true) with check (true);
create policy "Prototype public access transactions" on public.transactions for all using (true) with check (true);
create policy "Prototype public access transaction_items" on public.transaction_items for all using (true) with check (true);
create policy "Prototype public access kasbon_payments" on public.kasbon_payments for all using (true) with check (true);
