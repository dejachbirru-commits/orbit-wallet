-- Server-verified Chapa payment orders. This records merchant checkout payments only;
-- it does NOT credit customer wallet balances or represent stored-value deposits.
create table if not exists public.orbit_payment_orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  provider text not null default 'chapa' check (provider = 'chapa'),
  tx_ref text not null unique,
  amount_etb numeric(18,2) not null check (amount_etb > 0),
  currency_code text not null default 'ETB' check (currency_code = 'ETB'),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  provider_reference text,
  checkout_url text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orbit_payment_orders_owner_idx
  on public.orbit_payment_orders(owner_id, created_at desc);
alter table public.orbit_payment_orders enable row level security;
drop policy if exists "Owners can read their payment orders" on public.orbit_payment_orders;
create policy "Owners can read their payment orders"
  on public.orbit_payment_orders for select to authenticated
  using (owner_id = auth.uid());
revoke insert, update, delete on public.orbit_payment_orders from anon, authenticated;
grant select on public.orbit_payment_orders to authenticated;
