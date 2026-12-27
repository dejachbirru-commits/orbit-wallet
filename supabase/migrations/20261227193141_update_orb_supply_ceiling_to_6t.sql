-- ORBIT monetary registry: align the registered supply ceiling with the
-- founder-confirmed 6T ORB issued-liability target. Existing journal history
-- and wallet balances are intentionally untouched.
begin;

alter table public.orbit_currency_registry
  drop constraint if exists orbit_currency_registry_max_supply_units_check;

update public.orbit_currency_registry
set max_supply_units = 6000000000000::numeric,
    circulating_supply_units = 6000000000000::numeric,
    reserve_target_amount = 4770000000000000::numeric,
    updated_at = now()
where currency_code = 'ORB';

alter table public.orbit_currency_registry
  add constraint orbit_currency_registry_max_supply_units_check
  check (max_supply_units = 6000000000000::numeric);

commit;
