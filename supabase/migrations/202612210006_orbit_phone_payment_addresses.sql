-- ORBIT phone-number payment aliases. Aliases are private and never directly discoverable.
-- Provider-bound destinations are opaque references only; never store bank PINs or provider secrets here.
create table if not exists public.orbit_phone_payment_aliases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  phone_e164 text not null check (phone_e164 like '+251%' and length(phone_e164) = 13 and substring(phone_e164,5,1) in ('7','9') and phone_e164 !~ '[^0-9+]'),
  provider text not null check (provider in ('telebirr','cbe','dashen','boa','awash','mpesa','other')),
  provider_subject_ref text,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','suspended','revoked')),
  consented_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, phone_e164, provider)
);
create index if not exists orbit_phone_alias_lookup_idx
  on public.orbit_phone_payment_aliases(phone_e164, provider)
  where verification_status = 'verified';
alter table public.orbit_phone_payment_aliases enable row level security;
drop policy if exists "Owners can read their phone payment aliases" on public.orbit_phone_payment_aliases;
create policy "Owners can read their phone payment aliases"
  on public.orbit_phone_payment_aliases for select to authenticated
  using (owner_id = auth.uid());
revoke all on public.orbit_phone_payment_aliases from anon, authenticated;
grant select on public.orbit_phone_payment_aliases to authenticated;

create table if not exists public.orbit_phone_payment_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  alias_id uuid references public.orbit_phone_payment_aliases(id) on delete restrict,
  provider text not null check (provider in ('telebirr','cbe','dashen','boa','awash','mpesa','other')),
  direction text not null check (direction in ('inbound','outbound')),
  amount_etb numeric(18,2) not null check (amount_etb > 0),
  currency_code text not null default 'ETB' check (currency_code = 'ETB'),
  status text not null default 'created' check (status in ('created','pending_provider','verified','failed','reversed')),
  provider_reference text,
  idempotency_key text not null unique,
  beneficiary_name_verified boolean not null default false,
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists orbit_phone_payment_events_owner_idx
  on public.orbit_phone_payment_events(owner_id, created_at desc);
alter table public.orbit_phone_payment_events enable row level security;
drop policy if exists "Owners can read their phone payment events" on public.orbit_phone_payment_events;
create policy "Owners can read their phone payment events"
  on public.orbit_phone_payment_events for select to authenticated
  using (owner_id = auth.uid());
revoke all on public.orbit_phone_payment_events from anon, authenticated;
grant select on public.orbit_phone_payment_events to authenticated;
