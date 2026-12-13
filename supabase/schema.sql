-- Jalankan skrip ini di Supabase SQL Editor (Dashboard Supabase -> SQL Editor -> New query)

-- 1. Tabel penyimpanan state Portal Warga (kas, divisi, berita, agenda, usulan, hero, identitas web, notifikasi)
create table if not exists public.rt_app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2. Tabel akun Pengurus & Superadmin (terpisah dari data publik)
create table if not exists public.rt_auth_users (
  id text primary key,
  username text not null unique,
  password_hash text not null,
  role text not null check (role in ('pengurus', 'superadmin')),
  display_name text not null,
  position text not null,
  active boolean not null default true,
  permissions jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

alter table public.rt_auth_users
  add column if not exists permissions jsonb;

-- 2b. Tabel token perangkat untuk Firebase Cloud Messaging (FCM Web & Android)
create table if not exists public.fcm_tokens (
  token text primary key,
  platform text not null default 'web' check (platform in ('web', 'android', 'ios')),
  user_agent text,
  updated_at timestamptz not null default now()
);

-- 2c. Tabel arsip surat resmi & aset TTD/stempel privat (TIDAK boleh diakses publik)
create table if not exists public.rt_letters_store (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. Aktifkan Row Level Security (RLS)
alter table public.rt_app_state enable row level security;
alter table public.rt_auth_users enable row level security;
alter table public.fcm_tokens enable row level security;
alter table public.rt_letters_store enable row level security;

-- rt_app_state boleh dibaca oleh client (anon) untuk fitur Supabase Realtime;
-- semua proses tulis tetap melewati Backend API (/api/*) memakai SUPABASE_SERVICE_ROLE_KEY.
drop policy if exists "Public read rt_app_state" on public.rt_app_state;
create policy "Public read rt_app_state"
  on public.rt_app_state
  for select
  to anon, authenticated
  using (true);

-- Catatan: rt_auth_users, fcm_tokens, dan rt_letters_store sengaja TIDAK diberi policy untuk anon/authenticated
-- sehingga hanya backend dengan SUPABASE_SERVICE_ROLE_KEY yang bisa membaca/mengelola akun, token push, NIK/KK warga, serta file TTD/stempel.

-- 3b. Berikan hak akses tabel secara eksplisit (wajib pada proyek Supabase baru)
grant usage on schema public to anon, authenticated, service_role;
grant select on table public.rt_app_state to anon, authenticated;
grant all privileges on table public.rt_app_state to service_role;
grant all privileges on table public.rt_auth_users to service_role;
grant all privileges on table public.fcm_tokens to service_role;
grant all privileges on table public.rt_letters_store to service_role;

-- 4. Aktifkan Supabase Realtime pada tabel rt_app_state
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rt_app_state'
  ) then
    alter publication supabase_realtime add table public.rt_app_state;
  end if;
end $$;

