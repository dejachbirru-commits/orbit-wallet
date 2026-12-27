-- Align the immutable monetary-lock guard with the founder-confirmed 6T total.
-- The 3T personal allocation remains unchanged; the total-supply check becomes 6T.
begin;

alter table public.orbit_internal_monetary_lock
  drop constraint if exists orbit_internal_monetary_lock_fixed_total_supply_units_check;

alter table public.orbit_internal_monetary_lock
  add constraint orbit_internal_monetary_lock_fixed_total_supply_units_check
  check (fixed_total_supply_units = 6000000000000::numeric);

create or replace function public.orbit_require_full_verified_backing()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_verified numeric(30,2);
  v_required numeric(30,2);
begin
  if new.currency_code <> 'ORB'
     or new.fixed_total_supply_units <> 6000000000000
     or new.fixed_personal_allocation_units <> 3000000000000 then
    raise exception 'ORBIT monetary constitution requires 6 trillion ORB total supply and 3 trillion ORB personal allocation.';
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
$function$;

commit;
