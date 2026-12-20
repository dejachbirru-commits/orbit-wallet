-- Preserve the identity and denomination of an ORBIT account.
-- Account ownership and currency are immutable once the account is created;
-- status may still move between active, frozen and closed under owner RLS.
create or replace function public.orbit_guard_account_identity()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'ORBIT account ownership is immutable.';
  end if;
  if new.currency_code is distinct from old.currency_code then
    raise exception 'ORBIT account currency is immutable; create a new account for another currency.';
  end if;
  return new;
end;
$$;

drop trigger if exists orbit_accounts_identity_guard on public.orbit_accounts;
create trigger orbit_accounts_identity_guard
before update on public.orbit_accounts
for each row execute function public.orbit_guard_account_identity();

comment on function public.orbit_guard_account_identity() is
  'Prevents owner or currency mutation that would invalidate historical ORBIT ledger entries.';
