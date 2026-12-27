-- The legacy one-shot bootstrap would create a second, stale 3T issuance
-- alongside the already-recorded 6T ORB liabilities. Fail closed until a
-- dedicated 6T reconciliation-based lock workflow is implemented.
create or replace function public.orbit_lock_internal_monetary_system()
returns table(
  lock_key text,
  personal_wallet_account_id uuid,
  personal_allocation_journal_id uuid,
  total_supply_units numeric,
  personal_allocation_units numeric,
  internal_reference_rate numeric,
  locked_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  raise exception
    'Legacy ORBIT monetary bootstrap is disabled: the 6T ORB ledger already exists. A reconciliation-based lock workflow is required; no additional issuance or wallet allocation was created.';
end;
$function$;
