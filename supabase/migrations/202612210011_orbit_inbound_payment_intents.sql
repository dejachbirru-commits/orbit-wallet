-- Server-managed inbound payment intents and verified provider event journal.
-- This is a receiving orchestration schema, not stored value or proof of funds.
create extension if not exists pgcrypto;
create table if not exists public.orbit_inbound_payment_intents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  provider_code text not null check (provider_code in ('chapa','afropay','telebirr','mpesa','bank_transfer','thunes','other')),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  source_type text not null check (source_type in ('card','bank_transfer','mobile_money','digital_wallet','international_remittance','cash_agent','other')),
  source_country char(2) check (source_country is null or source_country ~ '^[A-Z]{2}$'),
  destination_country char(2) not null check (destination_country ~ '^[A-Z]{2}$'),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor > 0),
  fee_minor bigint check (fee_minor is null or fee_minor >= 0),
  provider_intent_id text,
  provider_transaction_id text,
  provider_reference text,
  status text not null default 'created' check (status in ('created','awaiting_payment','processing','succeeded','failed','cancelled','reversed','needs_review')),
  received_at timestamptz,
  failure_code text,
  failure_message text check (failure_message is null or char_length(failure_message) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,idempotency_key),
  unique(provider_code,provider_transaction_id)
);
create index if not exists orbit_inbound_intents_owner_created on public.orbit_inbound_payment_intents(owner_id,created_at desc);
create index if not exists orbit_inbound_intents_provider_status on public.orbit_inbound_payment_intents(provider_code,status,updated_at);
alter table public.orbit_inbound_payment_intents enable row level security;
drop policy if exists "Owners read their inbound payment intents" on public.orbit_inbound_payment_intents;
create policy "Owners read their inbound payment intents" on public.orbit_inbound_payment_intents for select to authenticated using (owner_id = auth.uid());
revoke all on public.orbit_inbound_payment_intents from anon,authenticated;
grant select on public.orbit_inbound_payment_intents to authenticated;

create table if not exists public.orbit_inbound_payment_events (
  id bigint generated always as identity primary key,
  intent_id uuid not null references public.orbit_inbound_payment_intents(id) on delete restrict,
  provider_code text not null,
  event_key text not null check (char_length(event_key) between 8 and 200),
  event_type text not null check (char_length(event_type) between 1 and 100),
  provider_status text,
  normalized_status text not null check (normalized_status in ('created','awaiting_payment','processing','succeeded','failed','cancelled','reversed','needs_review')),
  payload_digest text,
  received_at timestamptz not null default now(),
  unique(provider_code,event_key)
);
create index if not exists orbit_inbound_events_intent on public.orbit_inbound_payment_events(intent_id,received_at);
alter table public.orbit_inbound_payment_events enable row level security;
revoke all on public.orbit_inbound_payment_events from anon,authenticated;
comment on table public.orbit_inbound_payment_intents is 'Inbound collection intent lifecycle. Only verified provider callbacks can mark funds received; never a customer balance by itself.';
comment on table public.orbit_inbound_payment_events is 'Deduplicated provider event journal; signature/authenticity verification is mandatory before insertion.';
