-- ORBIT owner-controlled payout foundation.
-- This creates payout instructions only. It does NOT connect a provider,
-- debit a wallet, create funds, or mark a payout as settled.
-- Production execution must be performed by a trusted server-side adapter
-- after funding, beneficiary verification, limits, compliance and authorization.

create table if not exists public.orbit_payout_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 160),
  phone_e164 text not null check (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  network_code text not null check (network_code in ('ethio_telecom', 'safaricom_et')),
  country_code char(2) not null default 'ET' check (country_code = 'ET'),
  currency_code char(3) not null default 'ETB' check (currency_code = 'ETB'),
  ownership_status text not null default 'unverified'
    check (ownership_status in ('unverified', 'verification_pending', 'verified', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, network_code, phone_e164)
);

create table if not exists public.orbit_payout_instructions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  beneficiary_id uuid not null references public.orbit_payout_beneficiaries(id) on delete restrict,
  source_wallet_account_id uuid not null,
  amount_etb numeric(20,2) not null check (amount_etb > 0),
  currency_code char(3) not null default 'ETB' check (currency_code = 'ETB'),
  country_code char(2) not null default 'ET' check (country_code = 'ET'),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'queued', 'processing', 'submitted', 'settled', 'failed', 'reversed', 'cancelled')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_code text,
  provider_reference text,
  fee_etb numeric(20,2) check (fee_etb is null or fee_etb >= 0),
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (owner_id, idempotency_key),
  unique (provider_code, provider_reference)
);

create index if not exists orbit_payout_beneficiaries_owner_idx
  on public.orbit_payout_beneficiaries(owner_id, created_at desc);
create index if not exists orbit_payout_instructions_owner_idx
  on public.orbit_payout_instructions(owner_id, created_at desc);
create index if not exists orbit_payout_instructions_status_idx
  on public.orbit_payout_instructions(status, created_at);

create table if not exists public.orbit_payout_events (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.orbit_payout_instructions(id) on delete restrict,
  event_type text not null check (length(trim(event_type)) between 1 and 80),
  event_reference text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists orbit_payout_events_payout_idx
  on public.orbit_payout_events(payout_id, created_at);

alter table public.orbit_payout_beneficiaries enable row level security;
alter table public.orbit_payout_instructions enable row level security;
alter table public.orbit_payout_events enable row level security;

drop policy if exists "Owners read own payout beneficiaries" on public.orbit_payout_beneficiaries;
create policy "Owners read own payout beneficiaries"
  on public.orbit_payout_beneficiaries for select
  to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "Owners add unverified payout beneficiaries" on public.orbit_payout_beneficiaries;
create policy "Owners add unverified payout beneficiaries"
  on public.orbit_payout_beneficiaries for insert
  to authenticated with check (
    owner_id = (select auth.uid()) and ownership_status = 'unverified'
  );

drop policy if exists "Owners read own payout instructions" on public.orbit_payout_instructions;
create policy "Owners read own payout instructions"
  on public.orbit_payout_instructions for select
  to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "Owners submit pending payout instructions" on public.orbit_payout_instructions;
create policy "Owners submit pending payout instructions"
  on public.orbit_payout_instructions for insert
  to authenticated with check (
    owner_id = (select auth.uid()) and status = 'pending_review'
  );

drop policy if exists "Owners read events for own payouts" on public.orbit_payout_events;
create policy "Owners read events for own payouts"
  on public.orbit_payout_events for select
  to authenticated using (
    exists (
      select 1 from public.orbit_payout_instructions p
      where p.id = payout_id and p.owner_id = (select auth.uid())
    )
  );

-- No authenticated UPDATE/DELETE policies are intentionally provided.
-- Only trusted server-side service-role code may verify beneficiaries,
-- change payout state, append events, or record provider settlement.
