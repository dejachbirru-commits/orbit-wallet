-- ORBIT immutable internal monetary constitution and one-time owner allocation.
-- Internal ORB units only. This does not represent ETB cash, external reserves,
-- third-party acceptance, or a redemption promise.

begin;

-- Fix the internal denomination ceiling at exactly 3 trillion ORB.
alter table public.orbit_currency_registry
  drop constraint if exists orbit_currency_registry_max_supply_units_check;
alter table public.orbit_currency_registry
  drop constraint if exists orbit_currency_registry_circulating_supply_units_check;

-- Normalize the existing ORB registry row before adding the stricter checks.
-- Adding the max-supply check first would reject a legacy row still capped at 1T.
update public.orbit_currency_registry
   set max_supply_units = 3000000000000,
       issuance_enabled = false,
       framework_status = 'active',
       updated_at = now()
 where currency_code = 'ORB';

alter table public.orbit_currency_registry
  add constraint orbit_currency_registry_max_supply_units_check
    check (max_supply_units = 3000000000000),
  add constraint orbit_currency_registry_circulating_supply_units_check
    check (circulating_supply_units >= 0 and circulating_supply_units <= max_supply_units);

-- The constitution is a singleton. Its row can be read by its owner but cannot
-- be updated or deleted through normal application/database roles.
create table if not exists public.orbit_internal_monetary_lock (
  lock_key text primary key check (lock_key = 'ORBIT_GLOBAL_MONETARY_LOCK'),
  owner_id uuid not null references auth.users(id) on delete restrict,
  currency_code text not null check (currency_code = 'ORB'),
  fixed_total_supply_units numeric(30,0) not null check (fixed_total_supply_units = 3000000000000),
  fixed_personal_allocation_units numeric(30,0) not null check (fixed_personal_allocation_units = 3000000000000),
  internal_reference_currency text not null check (internal_reference_currency = 'ETB'),
  internal_reference_rate numeric(24,2) not null check (internal_reference_rate = 795),
  personal_wallet_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  treasury_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  issued_supply_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  topup_or_opening_journal_id uuid not null references public.orbit_journal_entries(id) on delete restrict,
  personal_allocation_journal_id uuid not null unique references public.orbit_journal_entries(id) on delete restrict,
  locked_at timestamptz not null default now()
);

alter table public.orbit_internal_monetary_lock enable row level security;
revoke all on public.orbit_internal_monetary_lock from public, anon, authenticated;
grant select on public.orbit_internal_monetary_lock to authenticated;
drop policy if exists "Owner reads ORBIT monetary lock" on public.orbit_internal_monetary_lock;
create policy "Owner reads ORBIT monetary lock"
  on public.orbit_internal_monetary_lock for select to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.orbit_reject_monetary_lock_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  raise exception 'ORBIT monetary constitution is permanently locked. Ordinary updates and deletion are prohibited.';
end;
$$;
revoke all on function public.orbit_reject_monetary_lock_mutation() from public, anon, authenticated;
drop trigger if exists orbit_internal_monetary_lock_immutable on public.orbit_internal_monetary_lock;
create trigger orbit_internal_monetary_lock_immutable
before update or delete on public.orbit_internal_monetary_lock
for each row execute function public.orbit_reject_monetary_lock_mutation();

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
as $$
declare
  v_owner uuid := auth.uid();
  v_lock public.orbit_internal_monetary_lock%rowtype;
  v_old public.orbit_treasury_issuances%rowtype;
  v_treasury uuid;
  v_supply uuid;
  v_wallet uuid;
  v_opening_journal uuid;
  v_allocation_journal uuid;
  v_reference text;
  v_topup bigint := 200000000000000;
  v_total bigint := 300000000000000;
begin
  if v_owner is null then
    raise exception 'Sign in to ORBIT before locking its internal monetary constitution.';
  end if;

  perform pg_advisory_xact_lock(73190420261224);

  select * into v_lock
    from public.orbit_internal_monetary_lock
   where lock_key = 'ORBIT_GLOBAL_MONETARY_LOCK'
   for update;

  if found then
    if v_lock.owner_id <> v_owner then
      raise exception 'ORBIT internal monetary constitution has already been locked by its designated owner.';
    end if;
    return query select v_lock.lock_key, v_lock.personal_wallet_account_id,
      v_lock.personal_allocation_journal_id, v_lock.fixed_total_supply_units,
      v_lock.fixed_personal_allocation_units, v_lock.internal_reference_rate, v_lock.locked_at;
    return;
  end if;

  -- Reuse the earlier 1T control issuance if it exists; otherwise establish
  -- the full 3T control-ledger opening entry in this transaction.
  select * into v_old
    from public.orbit_treasury_issuances
   order by created_at
   limit 1
   for update;

  if found then
    if v_old.owner_id <> v_owner or v_old.amount_minor <> 100000000000000 then
      raise exception 'Existing ORBIT opening supply belongs to a different owner or has an unexpected amount. No allocation was made.';
    end if;
    v_treasury := v_old.treasury_account_id;
    v_supply := v_old.issued_supply_account_id;

    insert into public.orbit_journal_entries(owner_id, reference, description, currency_code, status)
    values(v_owner, 'ORBIT-LOCKED-3T-TOPUP-2T',
      'Increase internal ORB control supply from 1T to the fixed 3T constitution. Internal units only.',
      'ORB', 'draft')
    returning id into v_opening_journal;

    perform public.orbit_post_journal_entry(v_opening_journal, jsonb_build_array(
      jsonb_build_object('account_id', v_treasury, 'debit_minor', v_topup, 'credit_minor', 0, 'memo', 'Additional internal ORB treasury control'),
      jsonb_build_object('account_id', v_supply, 'debit_minor', 0, 'credit_minor', v_topup, 'memo', 'Additional internal ORB issued-supply control')
    ));
  else
    insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,metadata)
    values(v_owner,'ORBIT General Treasury','treasury','ORB','active','asset','debit',
      jsonb_build_object('purpose','internal_monetary_treasury','unit','internal_ORB','spendable_by_wallet',false))
    returning id into v_treasury;

    insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,metadata)
    values(v_owner,'ORBIT Issued Supply Control','treasury','ORB','active','equity','credit',
      jsonb_build_object('purpose','internal_issued_supply_control','unit','internal_ORB','spendable_by_wallet',false))
    returning id into v_supply;

    insert into public.orbit_journal_entries(owner_id, reference, description, currency_code, status)
    values(v_owner, 'ORBIT-LOCKED-3T-OPENING',
      'Fixed 3 trillion internal ORB opening supply. Internal units only; no external cash or redemption claim.',
      'ORB', 'draft')
    returning id into v_opening_journal;

    perform public.orbit_post_journal_entry(v_opening_journal, jsonb_build_array(
      jsonb_build_object('account_id', v_treasury, 'debit_minor', v_total, 'credit_minor', 0, 'memo', 'Internal ORB treasury control opening'),
      jsonb_build_object('account_id', v_supply, 'debit_minor', 0, 'credit_minor', v_total, 'memo', 'Internal ORB issued-supply control opening')
    ));
  end if;

  insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,metadata)
  values(v_owner,'ORBIT Primary Wallet · Fixed Allocation','personal','ORB','active','liability','credit',
    jsonb_build_object('purpose','fixed_personal_internal_ORB_allocation',
      'monetary_lock_key','ORBIT_GLOBAL_MONETARY_LOCK','unit','internal_ORB',
      'allocation_units','3000000000000','spendable_within_orbit',true))
  returning id into v_wallet;

  insert into public.orbit_journal_entries(owner_id, reference, description, currency_code, status)
  values(v_owner, 'ORBIT-LOCKED-3T-PERSONAL-ALLOCATION',
    'One-time allocation of the fixed 3 trillion internal ORB supply to the designated ORBIT primary wallet.',
    'ORB', 'draft')
  returning id into v_allocation_journal;

  perform public.orbit_post_journal_entry(v_allocation_journal, jsonb_build_array(
    jsonb_build_object('account_id', v_supply, 'debit_minor', v_total, 'credit_minor', 0, 'memo', 'Allocate fixed internal ORB supply to owner wallet'),
    jsonb_build_object('account_id', v_wallet, 'debit_minor', 0, 'credit_minor', v_total, 'memo', 'Owner primary wallet fixed internal ORB allocation')
  ));

  -- Circulating supply changes only after the personal allocation journal is posted.
  update public.orbit_currency_registry
     set circulating_supply_units = 3000000000000,
         updated_at = now()
   where currency_code = 'ORB';

  insert into public.orbit_internal_monetary_lock(
    lock_key, owner_id, currency_code, fixed_total_supply_units,
    fixed_personal_allocation_units, internal_reference_currency, internal_reference_rate,
    personal_wallet_account_id, treasury_account_id, issued_supply_account_id,
    topup_or_opening_journal_id, personal_allocation_journal_id
  ) values (
    'ORBIT_GLOBAL_MONETARY_LOCK', v_owner, 'ORB', 3000000000000,
    3000000000000, 'ETB', 795, v_wallet, v_treasury, v_supply,
    v_opening_journal, v_allocation_journal
  ) returning * into v_lock;

  return query select v_lock.lock_key, v_lock.personal_wallet_account_id,
    v_lock.personal_allocation_journal_id, v_lock.fixed_total_supply_units,
    v_lock.fixed_personal_allocation_units, v_lock.internal_reference_rate, v_lock.locked_at;
end;
$$;

revoke all on function public.orbit_lock_internal_monetary_system() from public, anon;
grant execute on function public.orbit_lock_internal_monetary_system() to authenticated;

comment on table public.orbit_internal_monetary_lock is
  'Immutable ORBIT internal monetary constitution: fixed 3T ORB supply, fixed 3T owner allocation, and fixed ETB 795 internal reference denomination. This is not external cash or redemption value.';
comment on function public.orbit_lock_internal_monetary_system() is
  'Idempotently creates a balanced, one-time 3T internal ORB supply and personal wallet allocation, then permanently locks the constitution against ordinary application-role updates/deletes. Requires the owner session to satisfy the existing journal AAL2 security trigger.';

commit;
