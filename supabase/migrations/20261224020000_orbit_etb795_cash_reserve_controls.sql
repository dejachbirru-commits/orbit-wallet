-- ORBIT cash-backing policy: intended unit backing is ETB 795 per ORB.
-- This migration records policy and server-only reserve verification controls.
-- It does NOT assert that any reserves exist, verify a bank balance, or issue ORB.
-- All reserve evidence and approvals must be checked outside ORBIT by independent parties.

begin;

alter table public.orbit_currency_registry
  add column if not exists unit_backing_currency text not null default 'ETB'
    check (unit_backing_currency = 'ETB'),
  add column if not exists unit_backing_amount numeric(24,2) not null default 795
    check (unit_backing_amount = 795),
  add column if not exists backing_policy_status text not null default 'proposed'
    check (backing_policy_status in ('proposed','verification_pending','verified','suspended'));

alter table public.orbit_currency_registry
  drop constraint if exists orbit_currency_registry_reserve_target_currency_check;
alter table public.orbit_currency_registry
  add constraint orbit_currency_registry_reserve_target_currency_check check (reserve_target_currency = 'ETB');
alter table public.orbit_currency_registry
  drop constraint if exists orbit_orb_reserve_not_overstated;

update public.orbit_currency_registry
   set unit_backing_currency = 'ETB',
       unit_backing_amount = 795,
       backing_policy_status = 'proposed',
       issuance_enabled = false,
       reserve_status = case when verified_reserve_amount > 0 then 'under_review' else 'unfunded' end,
       updated_at = now()
 where currency_code = 'ORB';

create table if not exists public.orbit_etb_reserve_verifications (
  id uuid primary key default gen_random_uuid(),
  reserve_source text not null check (length(trim(reserve_source)) between 2 and 200),
  custodian_name text not null check (length(trim(custodian_name)) between 2 and 200),
  asset_type text not null check (asset_type in ('bank_deposit','cash_equivalent','government_security')),
  currency_code text not null check (currency_code = 'ETB'),
  verified_amount_etb numeric(30,2) not null check (verified_amount_etb > 0),
  evidence_reference text not null check (length(trim(evidence_reference)) between 5 and 1000),
  independent_verifier text not null check (length(trim(independent_verifier)) between 2 and 200),
  verification_report_reference text not null check (length(trim(verification_report_reference)) between 5 and 1000),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','expired','suspended')),
  verified_at timestamptz,
  valid_until timestamptz,
  created_at timestamptz not null default now(),
  constraint verified_reserve_has_evidence check (
    verification_status <> 'verified'
    or (verified_at is not null and valid_until is not null
        and valid_until > verified_at
        and length(trim(independent_verifier)) >= 2
        and length(trim(verification_report_reference)) >= 5)
  )
);

create index if not exists orbit_etb_reserve_verifications_active_idx
  on public.orbit_etb_reserve_verifications(verification_status, valid_until);

alter table public.orbit_etb_reserve_verifications enable row level security;
revoke all on public.orbit_etb_reserve_verifications from public, anon, authenticated;
grant all on public.orbit_etb_reserve_verifications to service_role;

-- Server-only calculation. Only currently valid, independently verified ETB reserves count.
create or replace function public.orbit_refresh_etb_backing_status()
returns table(
  verified_reserves_etb numeric,
  required_reserves_etb numeric,
  reserve_coverage numeric,
  policy_status text,
  issuance_enabled boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_verified numeric(30,2);
  v_circulating numeric(30,0);
  v_required numeric(30,2);
  v_coverage numeric(20,8);
  v_status text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role'
     and current_user <> 'postgres' then
    raise exception 'Only the reserve-control service can refresh backing status';
  end if;

  select coalesce(sum(verified_amount_etb),0)
    into v_verified
    from public.orbit_etb_reserve_verifications
   where verification_status = 'verified'
     and verified_at <= now()
     and valid_until > now();

  select circulating_supply_units
    into v_circulating
    from public.orbit_currency_registry
   where currency_code = 'ORB'
   for update;

  if not found then raise exception 'ORB currency registry is missing'; end if;

  v_required := v_circulating * 795;
  v_coverage := case when v_required = 0 then 1 else v_verified / v_required end;
  v_status := case
    when v_verified = 0 then 'unfunded'
    when v_verified < v_required then 'partially_funded'
    else 'fully_funded'
  end;

  update public.orbit_currency_registry
     set verified_reserve_amount = v_verified,
         reserve_target_currency = 'ETB',
         reserve_target_amount = v_required,
         reserve_status = v_status,
         backing_policy_status = case when v_status = 'fully_funded' then 'verified' else 'verification_pending' end,
         issuance_enabled = false,
         updated_at = now()
   where currency_code = 'ORB';

  return query select v_verified, v_required, v_coverage, v_status, false;
end;
$$;

revoke all on function public.orbit_refresh_etb_backing_status() from public, anon, authenticated;
grant execute on function public.orbit_refresh_etb_backing_status() to service_role;

comment on column public.orbit_currency_registry.unit_backing_amount is
  'Proposed redemption/backing policy: ETB 795 per ORB. This is not a market price or proof of reserves.';
comment on table public.orbit_etb_reserve_verifications is
  'Server-only evidence register. Amounts count only while marked verified by an independent verifier and within validity period. Evidence references must resolve to authentic custody statements and audit reports.';
comment on function public.orbit_refresh_etb_backing_status() is
  'Recalculates valid ETB reserves against circulating ORB at ETB 795 per ORB. Always leaves issuance disabled; separate legal approvals and an issuance execution design are required.';

commit;
