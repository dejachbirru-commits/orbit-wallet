-- Owner-scoped account metadata and status controls.
-- Account ownership, currency, and accounting classification remain immutable.
create or replace function public.orbit_guard_account_identity()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'ORBIT account ownership is immutable.';
  end if;
  if new.currency_code is distinct from old.currency_code then
    raise exception 'ORBIT account currency is immutable; create a new account for another currency.';
  end if;
  if new.account_type is distinct from old.account_type
     or new.account_class is distinct from old.account_class
     or new.normal_balance is distinct from old.normal_balance then
    raise exception 'ORBIT account financial classification is immutable; create a new account instead.';
  end if;
  if old.status = 'closed' and new.status <> 'closed' then
    raise exception 'Closed ORBIT accounts cannot be reactivated.';
  end if;
  if new.status not in ('active', 'frozen', 'closed') then
    raise exception 'Invalid ORBIT account status.';
  end if;
  return new;
end;
$function$;

drop policy if exists "Owners can update their ORBIT accounts" on public.orbit_accounts;
create policy "Owners can update their ORBIT accounts"
on public.orbit_accounts
for update
to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
