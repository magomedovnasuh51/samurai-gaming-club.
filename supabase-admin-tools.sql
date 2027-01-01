-- Administrative booking controls for SAMURAI GAMING CLUB.
-- Run once in Supabase SQL Editor after the base schema.

create or replace function public.admin_update_booking_status(booking_id uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'admin access required';
  end if;
  if new_status not in ('cancelled','completed') then
    raise exception 'invalid booking status';
  end if;
  update public.bookings
  set status = new_status
  where id = booking_id and status in ('pending','confirmed','arrived');
  if not found then raise exception 'booking not found or already closed'; end if;
end;
$$;

create or replace function public.admin_set_pc_status(pc_name text, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'admin access required';
  end if;
  if new_status not in ('available','maintenance') then
    raise exception 'invalid PC status';
  end if;
  if exists (
    select 1 from public.bookings
    where pc_display_name = pc_name and status in ('pending','confirmed','arrived')
  ) and new_status = 'maintenance' then
    raise exception 'PC has an active booking';
  end if;
  update public.pcs set status = new_status where display_name = pc_name;
  if not found then raise exception 'PC not found'; end if;
end;
$$;

revoke all on function public.admin_update_booking_status(uuid,text) from public;
grant execute on function public.admin_update_booking_status(uuid,text) to authenticated;
revoke all on function public.admin_set_pc_status(text,text) from public;
grant execute on function public.admin_set_pc_status(text,text) to authenticated;
