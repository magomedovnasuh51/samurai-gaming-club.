-- Expo push tokens for trusted admin devices.
-- Run once in Supabase SQL Editor after supabase-schema.sql.

create table if not exists public.admin_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null unique,
  device_os text not null check (device_os in ('ios','android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_push_tokens_user_idx on public.admin_push_tokens(user_id);
alter table public.admin_push_tokens enable row level security;

drop policy if exists "admins manage own push tokens" on public.admin_push_tokens;
create policy "admins manage own push tokens" on public.admin_push_tokens
for all to authenticated
using (auth.uid() = user_id and exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
))
with check (auth.uid() = user_id and exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));
