-- ORBIT Chapa payout execution ledger.
-- Provider success is recorded separately; it never marks a wallet redemption settled.
create table if not exists public.orbit_payout_execution_attempts (
  id uuid primary key default gen_random_uuid(),
  redemption_request_id uuid not null unique references public.orbit_redemption_requests(id),
  provider_code text not null check (provider_code = 'chapa'),
  idempotency_key text not null unique,
  merchant_reference varchar(20) not null unique,
  provider_reference text,
  amount_minor bigint not null check (amount_minor >= 100),
  currency_code text not null check (currency_code = 'ETB'),
  status text not null check (status in ('created','submitted','pending','provider_success','failed','reversed','blocked','auth_needed','otp_needed')),
  provider_message text,
  request_payload jsonb not null default '{}'::jsonb,
  response_payload jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orbit_payout_attempts_status_recent_idx
  on public.orbit_payout_execution_attempts(status, updated_at desc);
alter table public.orbit_payout_execution_attempts enable row level security;
revoke all on public.orbit_payout_execution_attempts from public, anon, authenticated;
