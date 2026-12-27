create or replace function public.orbit_prevent_linked_chain_event_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.orbit_reserve_assets a
    where a.chain_deposit_event_id = old.id
  ) and (
    new.network is distinct from old.network
    or new.asset_code is distinct from old.asset_code
    or new.jetton_master is distinct from old.jetton_master
    or new.treasury_address is distinct from old.treasury_address
    or new.amount_atomic is distinct from old.amount_atomic
    or new.transaction_hash is distinct from old.transaction_hash
    or new.transaction_lt is distinct from old.transaction_lt
    or new.chain_success is distinct from old.chain_success
  ) then
    raise exception 'Chain deposit identity is immutable after reserve admission';
  end if;
  return new;
end;
$$;

drop trigger if exists orbit_prevent_linked_chain_event_identity_change_trg
  on public.orbit_ton_deposit_events;
create trigger orbit_prevent_linked_chain_event_identity_change_trg
before update on public.orbit_ton_deposit_events
for each row execute function public.orbit_prevent_linked_chain_event_identity_change();

revoke all on public.orbit_reserve_assets from anon, authenticated;
revoke all on public.orbit_chain_reserve_admission_v from anon, authenticated;
