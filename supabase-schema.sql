-- SAMURAI GAMING CLUB v0.2
-- Run in Supabase SQL Editor on a fresh project.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, phone) values (new.id, new.phone)
  on conflict (id) do update set phone = excluded.phone;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert or update of phone on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.pcs (
  id bigint generated always as identity primary key,
  display_name text unique not null,
  zone text not null,
  status text not null default 'available' check (status in ('available','reserved','occupied','maintenance')),
  created_at timestamptz not null default now()
);

-- If upgrading the first starter schema, expand its status constraint.
alter table public.pcs drop constraint if exists pcs_status_check;
alter table public.pcs add constraint pcs_status_check check (status in ('available','reserved','occupied','maintenance'));

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pc_id bigint references public.pcs(id),
  pc_display_name text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','arrived','cancelled','completed','expired')),
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  hold_expires_at timestamptz,
  arrived_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists bookings_user_idx on public.bookings(user_id, created_at desc);
create index if not exists bookings_status_idx on public.bookings(status, created_at);
-- Prevent two active reservations for the same PC. Pending requests also reserve the slot.
create unique index if not exists one_active_booking_per_pc
on public.bookings(pc_display_name)
where status in ('pending','confirmed','arrived');

insert into public.pcs (display_name, zone)
select 'STANDARD ' || lpad(n::text, 2, '0'), 'STANDARD' from generate_series(1,12) n
on conflict (display_name) do nothing;
insert into public.pcs (display_name, zone)
select 'VIP ' || lpad(n::text, 2, '0'), 'VIP' from generate_series(1,16) n
on conflict (display_name) do nothing;
insert into public.pcs (display_name, zone)
select 'BOOTCAMP ' || lpad(n::text, 2, '0'), 'BOOTCAMP' from generate_series(1,5) n
on conflict (display_name) do nothing;
insert into public.pcs (display_name, zone) values
('DUO 01-A','DUO'),('DUO 01-B','DUO'),('DUO 02-A','DUO'),('DUO 02-B','DUO')
on conflict (display_name) do nothing;

alter table public.profiles enable row level security;
alter table public.pcs enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "pcs readable by everyone" on public.pcs;
create policy "pcs readable by everyone" on public.pcs for select using (true);
drop policy if exists "users read own bookings" on public.bookings;
create policy "users read own bookings" on public.bookings for select to authenticated
using (auth.uid() = user_id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
drop policy if exists "users create own bookings" on public.bookings;
create policy "users create own bookings" on public.bookings for insert to authenticated
with check (auth.uid() = user_id and status = 'pending');

create or replace function public.admin_confirm_booking(booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b public.bookings%rowtype;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'admin access required';
  end if;
  select * into b from public.bookings where id = booking_id for update;
  if not found or b.status <> 'pending' then raise exception 'booking is not pending'; end if;
  update public.bookings set status = 'confirmed', confirmed_at = now(), hold_expires_at = now() + interval '15 minutes' where id = booking_id;
end;
$$;

create or replace function public.mark_booking_arrived(booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.bookings set status = 'arrived', arrived_at = now()
  where id = booking_id and user_id = auth.uid() and status = 'confirmed' and hold_expires_at > now();
  if not found then raise exception 'booking not active or 15-minute hold expired'; end if;
end;
$$;

create or replace function public.expire_confirmed_bookings()
returns integer language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update public.bookings set status = 'expired'
  where status = 'confirmed' and hold_expires_at <= now();
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create or replace function public.sync_pc_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('pending','confirmed','arrived') then
    update public.pcs set status = case when new.status = 'arrived' then 'occupied' else 'reserved' end
    where display_name = new.pc_display_name and status <> 'maintenance';
  elsif new.status in ('cancelled','completed','expired') then
    update public.pcs set status = 'available'
    where display_name = new.pc_display_name and status in ('reserved','occupied');
  end if;
  return new;
end;
$$;
drop trigger if exists booking_sync_pc_status on public.bookings;
create trigger booking_sync_pc_status after insert or update of status on public.bookings
for each row execute procedure public.sync_pc_status();

revoke all on function public.admin_confirm_booking(uuid) from public;
grant execute on function public.admin_confirm_booking(uuid) to authenticated;
revoke all on function public.mark_booking_arrived(uuid) from public;
grant execute on function public.mark_booking_arrived(uuid) to authenticated;
revoke all on function public.expire_confirmed_bookings() from public;

-- IMPORTANT BEFORE PUBLIC LAUNCH:
-- 1) Schedule expire_confirmed_bookings() every minute using Supabase Cron / pg_cron.
-- 2) Assign admin role manually to a trusted profile after that person signs in:
--    update public.profiles set role='admin' where phone='+7...';
-- 3) Configure SMS provider, push notifications, privacy policy and store metadata.
-- 4) Add Edge Functions for admin notifications and any privileged operations.
