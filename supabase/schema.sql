-- =====================================================================
-- Skema database Pemburu Barang Murah (FB Marketplace + Grup FB)
-- Jalankan di Supabase: Dashboard > SQL Editor > New query > Run
-- Aman dijalankan ulang: tabel/kolom yang sudah ada tidak diubah.
-- =====================================================================

-- 1. Filter pencarian (diatur dari halaman "Filter" di web)
create table if not exists public.filters (
  id                      bigint generated always as identity primary key,
  keyword                 text    not null,
  lokasi                  text    not null default 'jakarta', -- slug/ID lokasi dari URL Marketplace
  radius_km               int,
  harga_min               bigint,
  harga_max               bigint,
  blacklist               text[]  not null default '{}',      -- mis. {minus,dp,dicari,rusak}
  wajib_keyword_di_judul  boolean not null default true,      -- semua kata keyword harus ada
  aktif                   boolean not null default true,
  created_at              timestamptz not null default now()
);
alter table public.filters add column if not exists cari_marketplace boolean not null default true;
alter table public.filters add column if not exists cari_grup        boolean not null default true;
alter table public.filters add column if not exists grup_tanpa_harga boolean not null default false; -- tampilkan postingan grup yang harganya tidak terbaca

-- 2. Barang yang ditemukan.
--    id = ID iklan Marketplace, atau "g_<id postingan>" untuk postingan grup. Tidak mungkin dobel.
create table if not exists public.items (
  id            text primary key,
  filter_id     bigint references public.filters(id) on delete set null,
  keyword       text,
  judul         text not null,
  harga         bigint,
  lokasi        text,
  foto_url      text,
  url           text not null,
  ditemukan_at  timestamptz not null default now(),
  dilihat       boolean not null default false,
  favorit       boolean not null default false
);
alter table public.items add column if not exists sumber    text not null default 'marketplace'; -- marketplace | grup
alter table public.items add column if not exists grup_nama text;
alter table public.items add column if not exists teks      text; -- isi postingan grup
create index if not exists items_ditemukan_idx on public.items (ditemukan_at desc);
create index if not exists items_favorit_idx  on public.items (favorit) where favorit;

-- 3. Grup FB yang dipantau. Diisi otomatis dari grup yang diikuti akun, atau ditambah manual.
create table if not exists public.grup (
  id                 text primary key,          -- ID angka atau nama pendek dari link grup
  nama               text,
  url                text not null,
  aktif              boolean not null default true,
  asal               text not null default 'manual', -- manual | sinkron
  terakhir_dicek_at  timestamptz,
  ditambahkan_at     timestamptz not null default now()
);

-- 4. Pengaturan kecil (mis. waktu sinkron daftar grup terakhir)
create table if not exists public.pengaturan (
  kunci     text primary key,
  nilai     text,
  diubah_at timestamptz not null default now()
);

-- 5. Riwayat jalannya scraper (untuk status di dashboard)
create table if not exists public.runs (
  id           bigint generated always as identity primary key,
  mulai_at     timestamptz not null default now(),
  selesai_at   timestamptz,
  status       text not null default 'berjalan',  -- berjalan | ok | sesi_invalid | error
  jumlah_baru  int  not null default 0,
  pesan        text,
  sumber       text                                -- github-actions | vps
);
create index if not exists runs_mulai_idx on public.runs (mulai_at desc);

-- 6. Keamanan: aktifkan RLS TANPA policy.
--    Anon key tidak bisa membaca/menulis apa pun.
--    Hanya server (web & worker) yang memakai service_role key yang bisa akses.
alter table public.filters    enable row level security;
alter table public.items      enable row level security;
alter table public.grup       enable row level security;
alter table public.pengaturan enable row level security;
alter table public.runs       enable row level security;

-- 7. (Opsional) Bersihkan riwayat lama. Jalankan manual sesekali:
--    delete from public.runs  where mulai_at < now() - interval '14 days';
--    delete from public.items where not favorit and ditemukan_at < now() - interval '60 days';
