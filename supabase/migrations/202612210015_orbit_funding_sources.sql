-- Provider-linked funding source directory.
-- Stores only provider-vault tokens and masked display metadata, never credentials.
create table if not exists public.orbit_funding_sources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  provider_code text not null check (provider_code ~ '^[a-z][a-z0-9_]{1,40}$'),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  source_country char(2) not null check (source_country ~ '^[A-Z]{2}$'),
  source_currency char(3) not null check (source_currency ~ '^[A-Z]{3}$'),
  account_type text not null check (account_type in ('wallet','mobile_money','checking','savings','current')),
  account_class text not null check (account_class in ('personal','business','merchant','organization')),
  owner_name text check (owner_name is null or char_length(owner_name) <= 120),
  institution_name text check (institution_name is null or char_length(institution_name) <= 120),
  address_label text check (address_label is null or char_length(address_label) <= 240),
  masked_identifier text check (masked_identifier is null or char_length(masked_identifier) <= 80),
  provider_account_token text not null check (char_length(provider_account_token) between 8 and 256),
  connection_status text not null default 'pending'
    check (connection_status in ('pending','connected','verification_required','expired','revoked','failed')),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','failed','expired','review_required')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,provider_code,environment,provider_account_token)
);
create index if not exists orbit_funding_sources_owner_created
  on public.orbit_funding_sources(owner_id,created_at desc);
alter table public.orbit_funding_sources enable row level security;
drop policy if exists "Owners read their funding sources" on public.orbit_funding_sources;
create policy "Owners read their funding sources"
  on public.orbit_funding_sources for select to authenticated using (owner_id = auth.uid());
revoke all on public.orbit_funding_sources from anon,authenticated;
grant select on public.orbit_funding_sources to authenticated;

alter table public.orbit_external_transfer_orders
  add column if not exists funding_source_id uuid references public.orbit_funding_sources(id) on delete restrict;
create index if not exists orbit_external_transfer_funding_source
  on public.orbit_external_transfer_orders(funding_source_id,created_at desc);

comment on table public.orbit_funding_sources is
  'Server-managed provider-linked funding accounts. Provider token and masked display metadata only; not a stored-value balance or proof of funds.';
comment on column public.orbit_funding_sources.provider_account_token is
  'Opaque provider vault token. Never store passwords, PINs, seed phrases, full card data or raw bank credentials.';
