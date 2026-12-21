-- ORBIT monetary framework: capped ORB supply and separately tracked USD targets.
-- This records policy targets only; it does not issue currency or represent assets as held.

create table if not exists public.orbit_currency_registry (
  currency_code text primary key check (currency_code = 'ORB'),
  currency_name text not null check (currency_name = 'ORBIT'),
  max_supply_units numeric(30,0) not null check (max_supply_units = 5000000000),
  circulating_supply_units numeric(30,0) not null default 0
    check (circulating_supply_units >= 0 and circulating_supply_units <= max_supply_units),
  target_valuation_currency text not null default 'USD' check (target_valuation_currency = 'USD'),
  target_valuation_amount numeric(24,2) not null check (target_valuation_amount = 5000000000),
  reserve_target_currency text not null default 'USD' check (reserve_target_currency = 'USD'),
  reserve_target_amount numeric(24,2) not null check (reserve_target_amount = 5000000000),
  verified_reserve_amount numeric(24,2) not null default 0 check (verified_reserve_amount >= 0),
  issuance_enabled boolean not null default false,
  valuation_status text not null default 'target_only' check (valuation_status in ('target_only','independently_valued')),
  reserve_status text not null default 'unfunded' check (reserve_status in ('unfunded','partially_funded','fully_funded','under_review')),
  framework_status text not null default 'planning' check (framework_status in ('planning','approved','active','suspended')),
  updated_at timestamptz not null default now(),
  constraint orbit_orb_reserve_not_overstated check (verified_reserve_amount <= reserve_target_amount or reserve_status = 'under_review')
);

insert into public.orbit_currency_registry (
  currency_code, currency_name, max_supply_units, circulating_supply_units,
  target_valuation_currency, target_valuation_amount,
  reserve_target_currency, reserve_target_amount,
  verified_reserve_amount, issuance_enabled, valuation_status, reserve_status, framework_status
) values (
  'ORB','ORBIT',5000000000,0,'USD',5000000000,'USD',5000000000,
  0,false,'target_only','unfunded','planning'
) on conflict (currency_code) do nothing;

create table if not exists public.orbit_reserve_assets (
  id uuid primary key default gen_random_uuid(),
  asset_type text not null check (asset_type in ('bank_deposit','cash_equivalent','government_security','other_approved_asset')),
  institution_name text not null,
  asset_currency char(3) not null,
  reported_amount numeric(24,2) not null check (reported_amount >= 0),
  usd_equivalent numeric(24,2) not null check (usd_equivalent >= 0),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  evidence_reference text,
  verified_at timestamptz,
  verified_by text,
  created_at timestamptz not null default now(),
  check ((verification_status <> 'verified') or (verified_at is not null and verified_by is not null and length(trim(coalesce(evidence_reference,''))) > 0))
);

alter table public.orbit_currency_registry enable row level security;
alter table public.orbit_reserve_assets enable row level security;

revoke all on public.orbit_currency_registry from anon, authenticated;
grant select on public.orbit_currency_registry to anon, authenticated;
grant all on public.orbit_currency_registry to service_role;
drop policy if exists "Public can read ORBIT monetary framework" on public.orbit_currency_registry;
create policy "Public can read ORBIT monetary framework"
  on public.orbit_currency_registry for select to anon, authenticated using (true);

revoke all on public.orbit_reserve_assets from anon, authenticated, public;
grant all on public.orbit_reserve_assets to service_role;

comment on table public.orbit_currency_registry is
  'Public ORBIT monetary policy registry. USD valuation and reserve figures are targets until independently verified; no automatic issuance.';
comment on column public.orbit_currency_registry.max_supply_units is
  'Hard policy cap for ORB units; not a claim that units have fiat value.';
comment on column public.orbit_currency_registry.target_valuation_amount is
  'Strategic USD valuation target only; not a live price, valuation, or redemption promise.';
comment on column public.orbit_currency_registry.reserve_target_amount is
  'Strategic USD reserve target only; verified_reserve_amount starts at zero.';
comment on table public.orbit_reserve_assets is
  'Server-only reserve evidence register. Only service_role can access; records require independent verification before being counted.';
