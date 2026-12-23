-- ORBIT official internal opening supply: 1,000,000,000,000 ORB.
-- This is an internal ledger issuance, not fiat reserves, external cash, or a redemption guarantee.
-- The caller must explicitly execute the RPC while authenticated after applying this migration.
create table if not exists public.orbit_treasury_issuances (
  id uuid primary key default gen_random_uuid(),
  issuance_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete restrict,
  currency_code text not null check (currency_code = 'ORB'),
  amount_minor bigint not null check (amount_minor = 100000000000000),
  treasury_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  issued_supply_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  journal_entry_id uuid not null unique references public.orbit_journal_entries(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.orbit_treasury_issuances enable row level security;
drop policy if exists "Owners can read their ORBIT treasury issuance" on public.orbit_treasury_issuances;
create policy "Owners can read their ORBIT treasury issuance"
  on public.orbit_treasury_issuances for select to authenticated using (owner_id = auth.uid());
revoke all on public.orbit_treasury_issuances from anon, authenticated;
grant select on public.orbit_treasury_issuances to authenticated;

create or replace function public.orbit_initialize_opening_supply()
returns table(issuance_id uuid, journal_id uuid, treasury_account_id uuid, issued_supply_account_id uuid, amount_minor bigint, reference text)
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_owner uuid := auth.uid();
  v_treasury uuid;
  v_supply uuid;
  v_entry uuid;
  v_issuance uuid;
  v_reference text := 'ORBIT-OPENING-SUPPLY-1T-ORB';
  v_amount bigint := 100000000000000;
begin
  if v_owner is null then raise exception 'Sign in to ORBIT before initializing its opening supply.'; end if;

  -- Serialize concurrent activation attempts across all signed-in users.
  perform pg_advisory_xact_lock(73190420261223);

  if exists (select 1 from public.orbit_treasury_issuances) then
    raise exception 'ORBIT opening supply has already been initialized. No additional issuance is permitted by this operation.';
  end if;

  insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,metadata)
  values(v_owner,'ORBIT General Treasury','treasury','ORB','active',
    jsonb_build_object('purpose','opening_supply_reserve','spendable_by_wallet',false,'unit','internal_ORB'))
  returning id into v_treasury;

  insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,metadata)
  values(v_owner,'ORBIT Issued Supply','treasury','ORB','active',
    jsonb_build_object('purpose','issued_supply_control','spendable_by_wallet',false,'unit','internal_ORB'))
  returning id into v_supply;

  insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status,posted_at)
  values(v_owner,v_reference,'Official opening internal ORB supply: 1 trillion ORB. Internal ledger unit only; not fiat reserves or external settlement.','ORB','posted',now())
  returning id into v_entry;

  insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo)
  values
    (v_entry,v_treasury,v_amount,0,'Opening ORB treasury reserve control'),
    (v_entry,v_supply,0,v_amount,'Corresponding ORB issued-supply control');

  insert into public.orbit_treasury_issuances(issuance_code,owner_id,currency_code,amount_minor,treasury_account_id,issued_supply_account_id,journal_entry_id)
  values(v_reference,v_owner,'ORB',v_amount,v_treasury,v_supply,v_entry)
  returning id into v_issuance;

  return query select v_issuance,v_entry,v_treasury,v_supply,v_amount,v_reference;
end;
$$;
revoke all on function public.orbit_initialize_opening_supply() from public, anon;
grant execute on function public.orbit_initialize_opening_supply() to authenticated;
comment on function public.orbit_initialize_opening_supply() is
'One-time balanced opening ledger entry for 1 trillion internal ORB units. Does not create fiat reserves, redeemable value, or personal wallet funds.';
