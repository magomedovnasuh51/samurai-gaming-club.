create extension if not exists pgcrypto;

create table if not exists public.account_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  used_at timestamptz
);

create index if not exists account_invites_expires_at_idx
  on public.account_invites (expires_at)
  where used_at is null;

alter table public.account_invites enable row level security;
revoke all on public.account_invites from anon, authenticated;
grant all on public.account_invites to service_role;
