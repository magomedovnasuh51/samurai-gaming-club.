-- SAMURAI GAMING CLUB: food catalogue and customer orders.
-- Run once in Supabase SQL Editor after supabase-schema.sql.

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  price_rub integer not null check (price_rub >= 0),
  category text not null default 'Еда',
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.food_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'new'
    check (status in ('new','accepted','preparing','ready','completed','cancelled')),
  total_rub integer not null default 0 check (total_rub >= 0),
  customer_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.food_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.food_orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  unit_price_rub integer not null check (unit_price_rub >= 0),
  quantity integer not null check (quantity between 1 and 20),
  line_total_rub integer not null check (line_total_rub >= 0)
);

create index if not exists food_orders_user_idx on public.food_orders(user_id, created_at desc);
create index if not exists food_orders_status_idx on public.food_orders(status, created_at);
create index if not exists food_order_items_order_idx on public.food_order_items(order_id);

insert into public.menu_items (slug, name, price_rub, category, sort_order) values
('rolls','Роллы',350,'Еда',10),
('burger','Бургер',250,'Еда',20),
('hot-dog-hot','Хот дог ХОТ',250,'Еда',30),
('sandwich','Сендвич',200,'Еда',40),
('hot-dog','Хот дог',200,'Еда',50),
('twister','Твистер',220,'Еда',60),
('bun','Булка',120,'Еда',70),
('sausage','Сосиска',70,'Еда',80),
('roll-dog','Рол дог',150,'Еда',90),
('homemade-dog','Дог домашний',200,'Еда',100),
('homemade-sandwich','Сэндвич домашний',170,'Еда',110),
('pie','Пирожок',80,'Еда',120),
('homemade-hot-dog','Хот дог домашний',170,'Еда',130)
on conflict (slug) do update set
  name = excluded.name,
  price_rub = excluded.price_rub,
  category = excluded.category,
  sort_order = excluded.sort_order;

alter table public.menu_items enable row level security;
alter table public.food_orders enable row level security;
alter table public.food_order_items enable row level security;

drop policy if exists "menu visible to everyone" on public.menu_items;
create policy "menu visible to everyone" on public.menu_items
for select using (is_available = true or exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

drop policy if exists "customers read own food orders" on public.food_orders;
create policy "customers read own food orders" on public.food_orders
for select to authenticated using (
  auth.uid() = user_id or exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
);

drop policy if exists "customers read own food order items" on public.food_order_items;
create policy "customers read own food order items" on public.food_order_items
for select to authenticated using (
  exists (
    select 1 from public.food_orders o
    where o.id = order_id and (
      o.user_id = auth.uid() or exists (
        select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
      )
    )
  )
);

create or replace function public.place_food_order(items jsonb, customer_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_order_id uuid;
  item jsonb;
  selected_item public.menu_items%rowtype;
  qty integer;
  total integer := 0;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'cart is empty';
  end if;
  if jsonb_array_length(items) > 30 then raise exception 'too many different items'; end if;

  insert into public.food_orders(user_id, customer_note, total_rub)
  values (auth.uid(), nullif(trim(customer_note), ''), 0)
  returning id into new_order_id;

  for item in select value from jsonb_array_elements(items)
  loop
    qty := (item->>'quantity')::integer;
    if qty < 1 or qty > 20 then raise exception 'invalid quantity'; end if;

    select * into selected_item
    from public.menu_items
    where id = (item->>'menu_item_id')::uuid and is_available = true;

    if not found then raise exception 'menu item is unavailable'; end if;

    total := total + selected_item.price_rub * qty;

    insert into public.food_order_items(
      order_id, menu_item_id, item_name, unit_price_rub, quantity, line_total_rub
    ) values (
      new_order_id, selected_item.id, selected_item.name,
      selected_item.price_rub, qty, selected_item.price_rub * qty
    );
  end loop;

  update public.food_orders set total_rub = total where id = new_order_id;
  return new_order_id;
end;
$$;

create or replace function public.admin_update_food_order(order_id uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'admin access required';
  end if;
  if new_status not in ('accepted','preparing','ready','completed','cancelled') then
    raise exception 'invalid order status';
  end if;
  update public.food_orders
  set status = new_status, updated_at = now()
  where id = order_id and status not in ('completed','cancelled');
  if not found then raise exception 'order not found or already closed'; end if;
end;
$$;

revoke all on function public.place_food_order(jsonb,text) from public;
grant execute on function public.place_food_order(jsonb,text) to authenticated;
revoke all on function public.admin_update_food_order(uuid,text) from public;
grant execute on function public.admin_update_food_order(uuid,text) to authenticated;
