-- ORBIT full-supply reserve gate.
-- A 3T ORB policy ceiling at ETB 795 per ORB requires ETB 2.385 quadrillion
-- in currently valid, independently verified reserves before any owner allocation.
-- This migration does not create reserves, mark evidence verified, or mint ORB.

begin;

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
  v_supply_cap numeric(30,0);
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

  select max_supply_units
    into v_supply_cap
    from public.orbit_currency_registry
   where currency_code = 'ORB'
   for update;

  if not found then raise exception 'ORB currency registry is missing'; end if;

  -- Reserve the entire fixed supply, not merely current circulating units.
  v_required := v_supply_cap * 795;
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

-- Final hard stop: the immutable owner allocation cannot be recorded unless
-- live, valid, independently verified reserve evidence covers all 3T ORB.
create or replace function public.orbit_require_full_verified_backing()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_verified numeric(30,2);
  v_required numeric(30,2);
begin
  if new.currency_code <> 'ORB'
     or new.fixed_total_supply_units <> 3000000000000
     or new.fixed_personal_allocation_units <> 3000000000000 then
    raise exception 'ORBIT monetary constitution does not match its fixed 3 trillion ORB policy.';
  end if;

  v_required := new.fixed_total_supply_units * new.internal_reference_rate;

  select coalesce(sum(verified_amount_etb),0)
    into v_verified
    from public.orbit_etb_reserve_verifications
   where verification_status = 'verified'
     and verified_at <= now()
     and valid_until > now();

  if v_verified < v_required then
    raise exception 'ORB allocation blocked: verified ETB reserves are %, but full backing requires % ETB at ETB 795 per ORB.',
      v_verified, v_required;
  end if;

  return new;
end;
$$;

revoke all on function public.orbit_require_full_verified_backing() from public, anon, authenticated;
drop trigger if exists orbit_require_full_verified_backing_before_lock on public.orbit_internal_monetary_lock;
create trigger orbit_require_full_verified_backing_before_lock
before insert on public.orbit_internal_monetary_lock
for each row execute function public.orbit_require_full_verified_backing();

revoke all on function public.orbit_refresh_etb_backing_status() from public, anon, authenticated;
grant execute on function public.orbit_refresh_etb_backing_status() to service_role;

comment on function public.orbit_require_full_verified_backing() is
  'Blocks the 3T ORB owner allocation unless currently valid, independently verified ETB reserves cover the full fixed supply at ETB 795 per ORB.';
comment on function public.orbit_refresh_etb_backing_status() is
  'Calculates backing against the full ORB maximum supply, not merely circulating units. Never enables issuance.';

commit;
