-- Universal beneficiary directory and provider-route registry.
-- All records are server-managed. This migration does not activate a payout provider.
create extension if not exists pgcrypto;

create table if not exists public.orbit_transfer_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  provider_code text not null check (provider_code ~ '^[a-z][a-z0-9_]{1,40}$'),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  destination_country char(2) not null check (destination_country ~ '^[A-Z]{2}$'),
  destination_currency char(3) not null check (destination_currency ~ '^[A-Z]{3}$'),
  payout_method text not null check (payout_method in ('mobile_wallet','bank_account','cash_pickup','partner_wallet')),
  beneficiary_token text not null check (char_length(beneficiary_token) between 8 and 256),
  display_name text check (display_name is null or char_length(display_name) <= 120),
  masked_destination text check (masked_destination is null or char_length(masked_destination) <= 80),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','failed','expired','review_required')),
  status text not null default 'active' check (status in ('active','disabled','deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,provider_code,environment,beneficiary_token)
);
create index if not exists orbit_beneficiaries_owner on public.orbit_transfer_beneficiaries(owner_id,created_at desc);
alter table public.orbit_transfer_beneficiaries enable row level security;
drop policy if exists "Owners read their transfer beneficiaries" on public.orbit_transfer_beneficiaries;
create policy "Owners read their transfer beneficiaries" on public.orbit_transfer_beneficiaries
  for select to authenticated using (owner_id = auth.uid());
revoke all on public.orbit_transfer_beneficiaries from anon,authenticated;
grant select on public.orbit_transfer_beneficiaries to authenticated;

create table if not exists public.orbit_payout_provider_routes (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null check (provider_code ~ '^[a-z][a-z0-9_]{1,40}$'),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  source_country char(2) not null check (source_country ~ '^[A-Z]{2}$'),
  destination_country char(2) not null check (destination_country ~ '^[A-Z]{2}$'),
  source_currency char(3) not null check (source_currency ~ '^[A-Z]{3}$'),
  destination_currency char(3) not null check (destination_currency ~ '^[A-Z]{3}$'),
  payout_method text not null check (payout_method in ('mobile_wallet','bank_account','cash_pickup','partner_wallet')),
  route_status text not null default 'disabled' check (route_status in ('disabled','sandbox','enabled','suspended')),
  contract_status text not null default 'missing' check (contract_status in ('missing','under_review','executed','terminated')),
  regulatory_status text not null default 'not_approved' check (regulatory_status in ('not_approved','pending','approved','suspended')),
  compliance_status text not null default 'not_approved' check (compliance_status in ('not_approved','pending','approved','suspended')),
  settlement_status text not null default 'unverified' check (settlement_status in ('unverified','testing','verified','suspended')),
  security_status text not null default 'not_reviewed' check (security_status in ('not_reviewed','in_review','passed','failed')),
  min_amount_minor bigint check (min_amount_minor is null or min_amount_minor > 0),
  max_amount_minor bigint check (max_amount_minor is null or max_amount_minor > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_code,environment,source_country,destination_country,source_currency,destination_currency,payout_method),
  check (max_amount_minor is null or min_amount_minor is null or max_amount_minor >= min_amount_minor)
);
alter table public.orbit_payout_provider_routes enable row level security;
revoke all on public.orbit_payout_provider_routes from anon,authenticated;
comment on table public.orbit_transfer_beneficiaries is 'Server-managed references to verified provider-side beneficiaries; never raw account credentials.';
comment on table public.orbit_payout_provider_routes is 'Server-only route allowlist. Production requires executed contract, regulatory/compliance approval, verified settlement and passed security review.';

alter table public.orbit_external_transfer_orders
  add column if not exists beneficiary_id uuid references public.orbit_transfer_beneficiaries(id) on delete restrict;
create index if not exists orbit_external_transfer_beneficiary on public.orbit_external_transfer_orders(beneficiary_id,created_at desc);
