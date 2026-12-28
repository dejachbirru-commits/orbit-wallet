create table if not exists public.orbit_monetary_profile (
  profile_key text primary key check (profile_key = 'ORBIT_PRIMARY'),
  platform_name text not null check (platform_name = 'ORBIT'),
  denomination_code text not null check (denomination_code = 'ETB'),
  denomination_name text not null check (denomination_name = 'Ethiopian birr'),
  declared_valuation_amount numeric(30,2) not null check (declared_valuation_amount >= 0),
  declared_valuation_currency text not null check (declared_valuation_currency = 'ETB'),
  valuation_label text not null check (valuation_label = 'declared_unverified'),
  monetary_technology text not null,
  issuance_authority_status text not null check (issuance_authority_status in ('not_established','evidence_pending','verified')),
  legal_tender_status text not null check (legal_tender_status in ('not_claimed','evidence_pending','verified')),
  issuance_enabled boolean not null default false,
  reserve_status text not null check (reserve_status in ('unverified','partially_verified','verified')),
  spendable_balance_source text not null default 'verified_posted_etb_ledger_only',
  updated_at timestamptz not null default now()
);

alter table public.orbit_monetary_profile enable row level security;
revoke all on public.orbit_monetary_profile from anon, authenticated;
grant select on public.orbit_monetary_profile to authenticated;
drop policy if exists orbit_monetary_profile_authenticated_read on public.orbit_monetary_profile;
create policy orbit_monetary_profile_authenticated_read
  on public.orbit_monetary_profile
  for select to authenticated
  using (true);

insert into public.orbit_monetary_profile (
  profile_key, platform_name, denomination_code, denomination_name,
  declared_valuation_amount, declared_valuation_currency, valuation_label,
  monetary_technology, issuance_authority_status, legal_tender_status,
  issuance_enabled, reserve_status, spendable_balance_source
) values (
  'ORBIT_PRIMARY', 'ORBIT', 'ETB', 'Ethiopian birr',
  6000000000000.00, 'ETB', 'declared_unverified',
  'ORBIT-native monetary ledger, treasury controls, issuance workflow and audit trail',
  'not_established', 'not_claimed', false, 'unverified',
  'verified_posted_etb_ledger_only'
)
on conflict (profile_key) do update set
  platform_name = excluded.platform_name,
  denomination_code = excluded.denomination_code,
  denomination_name = excluded.denomination_name,
  declared_valuation_amount = excluded.declared_valuation_amount,
  declared_valuation_currency = excluded.declared_valuation_currency,
  valuation_label = excluded.valuation_label,
  monetary_technology = excluded.monetary_technology,
  issuance_authority_status = excluded.issuance_authority_status,
  legal_tender_status = excluded.legal_tender_status,
  issuance_enabled = false,
  reserve_status = excluded.reserve_status,
  spendable_balance_source = excluded.spendable_balance_source,
  updated_at = now();
