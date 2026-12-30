-- ORBIT Universal Commerce: tenant-isolated seller catalog foundation.
create table if not exists public.orbit_commerce_merchants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  storefront_url text check (storefront_url is null or storefront_url ~ '^https://'),
  status text not null default 'pending_review' check (status in ('pending_review','approved','rejected','suspended')),
  api_access_status text not null default 'not_connected' check (api_access_status in ('not_connected','authorization_pending','authorized','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, display_name)
);
create index if not exists orbit_commerce_merchants_owner_idx on public.orbit_commerce_merchants(owner_id);

create table if not exists public.orbit_commerce_products (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.orbit_commerce_merchants(id) on delete cascade,
  external_product_id text,
  name text not null check (char_length(name) between 1 and 180),
  description text not null default '',
  currency_code text not null default 'ETB' check (currency_code in ('ETB','USD','EUR','GBP','KES','TON','USDT')),
  price_minor bigint check (price_minor is null or price_minor >= 0),
  stock_quantity bigint check (stock_quantity is null or stock_quantity >= 0),
  product_url text,
  source text not null default 'seller_csv' check (source in ('seller_csv','authorized_api','manual')),
  visibility text not null default 'draft' check (visibility in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(merchant_id, external_product_id),
  check (product_url is null or product_url ~ '^https://')
);
create index if not exists orbit_commerce_products_merchant_idx on public.orbit_commerce_products(merchant_id, created_at desc);
create index if not exists orbit_commerce_products_public_idx on public.orbit_commerce_products(visibility, created_at desc);

alter table public.orbit_commerce_merchants enable row level security;
alter table public.orbit_commerce_products enable row level security;

drop policy if exists orbit_commerce_merchants_owner_select on public.orbit_commerce_merchants;
create policy orbit_commerce_merchants_owner_select on public.orbit_commerce_merchants for select to authenticated using (owner_id = auth.uid());
drop policy if exists orbit_commerce_merchants_owner_insert on public.orbit_commerce_merchants;
create policy orbit_commerce_merchants_owner_insert on public.orbit_commerce_merchants for insert to authenticated with check (owner_id = auth.uid() and status = 'pending_review' and api_access_status = 'not_connected');
drop policy if exists orbit_commerce_products_owner_select on public.orbit_commerce_products;
create policy orbit_commerce_products_owner_select on public.orbit_commerce_products for select to authenticated using (
  exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.owner_id = auth.uid())
  or (visibility = 'published' and exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.status = 'approved'))
);
drop policy if exists orbit_commerce_products_public_select on public.orbit_commerce_products;
create policy orbit_commerce_products_public_select on public.orbit_commerce_products for select to anon using (
  visibility = 'published' and exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.status = 'approved')
);
drop policy if exists orbit_commerce_products_owner_insert on public.orbit_commerce_products;
create policy orbit_commerce_products_owner_insert on public.orbit_commerce_products for insert to authenticated with check (
  visibility = 'draft' and exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.owner_id = auth.uid())
);
drop policy if exists orbit_commerce_products_owner_update on public.orbit_commerce_products;
create policy orbit_commerce_products_owner_update on public.orbit_commerce_products for update to authenticated using (
  exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.owner_id = auth.uid())
) with check (
  exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.owner_id = auth.uid())
);
drop policy if exists orbit_commerce_products_owner_delete on public.orbit_commerce_products;
create policy orbit_commerce_products_owner_delete on public.orbit_commerce_products for delete to authenticated using (
  exists (select 1 from public.orbit_commerce_merchants m where m.id = merchant_id and m.owner_id = auth.uid())
);

revoke all on public.orbit_commerce_merchants from anon, authenticated;
revoke all on public.orbit_commerce_products from anon, authenticated;
grant select, insert on public.orbit_commerce_merchants to authenticated;
grant select, insert, update, delete on public.orbit_commerce_products to authenticated;
grant select on public.orbit_commerce_products to anon;
