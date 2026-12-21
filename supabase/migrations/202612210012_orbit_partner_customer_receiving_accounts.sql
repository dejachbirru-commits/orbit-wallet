-- Customer receiving accounts issued and controlled by licensed partner institutions.
-- ORBIT stores opaque partner references and display-safe metadata only; it does not
-- create deposit accounts, issue e-money, or custody customer funds.
create extension if not exists pgcrypto;

create table if not exists public.orbit_partner_customer_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  partner_code text not null check (partner_code in ('bank_partner','telebirr','mpesa','licensed_issuer','other')),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  partner_customer_token text not null check (char_length(partner_customer_token) between 8 and 256),
  onboarding_status text not null default 'not_started' check (onboarding_status in ('not_started','pending','action_required','approved','rejected','suspended','closed')),
  kyc_status text not null default 'not_started' check (kyc_status in ('not_started','pending','verified','rejected','expired','review_required')),
  product_status text not null default 'pending_partner_approval' check (product_status in ('pending_partner_approval','active','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,partner_code,environment),
  unique(partner_code,partner_customer_token)
);

create table if not exists public.orbit_partner_receiving_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  partner_profile_id uuid not null references public.orbit_partner_customer_profiles(id) on delete restrict,
  partner_code text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  partner_account_token text not null check (char_length(partner_account_token) between 8 and 256),
  account_kind text not null check (account_kind in ('bank_account','mobile_money_wallet','partner_stored_value_account','collection_alias')),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  masked_identifier text check (masked_identifier is null or char_length(masked_identifier) <= 80),
  display_name text check (display_name is null or char_length(display_name) <= 100),
  receiving_status text not null default 'pending_partner_approval' check (receiving_status in ('pending_partner_approval','active','restricted','suspended','closed')),
  capabilities text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(partner_code,partner_account_token),
  check (capabilities <@ array['local_bank_transfer','local_mobile_money','inward_remittance','card_collection','cash_agent']::text[]),
  foreign key(owner_id,partner_code,environment) references public.orbit_partner_customer_profiles(owner_id,partner_code,environment) on delete restrict
);

create index if not exists orbit_partner_profiles_owner on public.orbit_partner_customer_profiles(owner_id,created_at desc);
create index if not exists orbit_partner_receiving_owner on public.orbit_partner_receiving_accounts(owner_id,created_at desc);
alter table public.orbit_partner_customer_profiles enable row level security;
alter table public.orbit_partner_receiving_accounts enable row level security;
drop policy if exists "Owners read their partner customer profiles" on public.orbit_partner_customer_profiles;
create policy "Owners read their partner customer profiles" on public.orbit_partner_customer_profiles for select to authenticated using (owner_id = auth.uid());
drop policy if exists "Owners read their partner receiving accounts" on public.orbit_partner_receiving_accounts;
create policy "Owners read their partner receiving accounts" on public.orbit_partner_receiving_accounts for select to authenticated using (owner_id = auth.uid());
revoke all on public.orbit_partner_customer_profiles from anon,authenticated;
revoke all on public.orbit_partner_receiving_accounts from anon,authenticated;
grant select on public.orbit_partner_customer_profiles to authenticated;
grant select on public.orbit_partner_receiving_accounts to authenticated;
comment on table public.orbit_partner_customer_profiles is 'Opaque partner-issued customer profile; partner owns onboarding, KYC decision and regulated account relationship.';
comment on table public.orbit_partner_receiving_accounts is 'Opaque references to partner-issued accounts/aliases. Never store raw account numbers, card data, PINs, credentials or customer identity documents.';
