-- Regulated external payout order foundation.
-- This schema records partner-backed transfer lifecycle data only. It does not
-- hold funds, create deposits, or activate any provider. Provider writes must
-- originate from trusted Supabase Edge Functions using service-role credentials.
create extension if not exists pgcrypto;

create table if not exists public.orbit_external_transfer_orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  provider_code text not null check (provider_code in ('thunes','telebirr','mpesa','afropay','other')),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  source_country char(2) not null check (source_country ~ '^[A-Z]{2}$'),
  destination_country char(2) not null check (destination_country ~ '^[A-Z]{2}$'),
  source_currency char(3) not null check (source_currency ~ '^[A-Z]{3}$'),
  destination_currency char(3) not null check (destination_currency ~ '^[A-Z]{3}$'),
  payout_method text not null check (payout_method in ('bank_account','mobile_wallet','cash_pickup')),
  source_amount_minor bigint not null check (source_amount_minor > 0),
  destination_amount_minor bigint check (destination_amount_minor is null or destination_amount_minor > 0),
  fee_amount_minor bigint check (fee_amount_minor is null or fee_amount_minor >= 0),
  fx_rate numeric(30,12) check (fx_rate is null or fx_rate > 0),
  beneficiary_token text check (beneficiary_token is null or char_length(beneficiary_token) <= 256),
  provider_quote_id text,
  provider_transaction_id text,
  provider_reference text,
  status text not null default 'awaiting_provider'
    check (status in ('awaiting_provider','quoted','awaiting_funding','submitted','processing','paid','failed','cancelled','reversed','needs_review')),
  failure_code text,
  failure_message text check (failure_message is null or char_length(failure_message) <= 1000),
  submitted_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, idempotency_key),
  unique(provider_code, provider_transaction_id)
);

create index if not exists orbit_external_transfer_owner_created
  on public.orbit_external_transfer_orders(owner_id, created_at desc);
create index if not exists orbit_external_transfer_provider_status
  on public.orbit_external_transfer_orders(provider_code, status, updated_at);

alter table public.orbit_external_transfer_orders enable row level security;
drop policy if exists "Owners read their external transfer orders" on public.orbit_external_transfer_orders;
create policy "Owners read their external transfer orders"
  on public.orbit_external_transfer_orders for select to authenticated
  using (owner_id = auth.uid());

-- Browser clients cannot create, edit, or settle payout orders. Only trusted
-- server-side functions using the service role may write these records.
revoke all on public.orbit_external_transfer_orders from anon, authenticated;
grant select on public.orbit_external_transfer_orders to authenticated;

create table if not exists public.orbit_external_transfer_events (
  id bigint generated always as identity primary key,
  transfer_id uuid not null references public.orbit_external_transfer_orders(id) on delete restrict,
  provider_code text not null,
  event_key text not null check (char_length(event_key) between 8 and 200),
  event_type text not null check (char_length(event_type) between 1 and 100),
  provider_status text,
  normalized_status text not null
    check (normalized_status in ('awaiting_provider','quoted','awaiting_funding','submitted','processing','paid','failed','cancelled','reversed','needs_review')),
  payload_digest text,
  received_at timestamptz not null default now(),
  unique(provider_code, event_key)
);

create index if not exists orbit_external_transfer_events_transfer
  on public.orbit_external_transfer_events(transfer_id, received_at);
alter table public.orbit_external_transfer_events enable row level security;
revoke all on public.orbit_external_transfer_events from anon, authenticated;

-- Append-only audit trail: no browser reads or writes; trusted backend only.
comment on table public.orbit_external_transfer_orders is
  'Partner payout lifecycle metadata. Not a customer deposit, bank balance, or proof of settlement.';
comment on column public.orbit_external_transfer_orders.beneficiary_token is
  'Opaque reference to a provider-side beneficiary vault; never store raw bank or mobile-money credentials here.';
comment on table public.orbit_external_transfer_events is
  'Deduplicated provider event journal. Provider callback authenticity must be verified before insertion.';
