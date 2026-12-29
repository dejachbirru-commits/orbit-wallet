alter table public.orbit_payment_orders
  add column if not exists settlement_journal_entry_id uuid references public.orbit_journal_entries(id),
  add column if not exists settled_at timestamptz;

create unique index if not exists orbit_payment_orders_settlement_journal_uidx
  on public.orbit_payment_orders(settlement_journal_entry_id)
  where settlement_journal_entry_id is not null;

create or replace function public.orbit_settle_chapa_deposit(
  p_tx_ref text,
  p_provider_reference text,
  p_verified_amount_etb numeric
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.orbit_payment_orders%rowtype;
  v_wallet public.orbit_accounts%rowtype;
  v_clearing public.orbit_accounts%rowtype;
  v_entry_id uuid;
  v_minor bigint;
  v_existing public.orbit_journal_entries%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service settlement authorization required.' using errcode = '42501';
  end if;
  if p_tx_ref is null or p_tx_ref !~ '^ORBIT-[0-9a-f-]{36}$' then raise exception 'Invalid ORBIT payment reference.'; end if;
  if p_provider_reference is null or length(trim(p_provider_reference)) < 1 then raise exception 'Verified provider reference is required.'; end if;
  if p_verified_amount_etb is null or p_verified_amount_etb <= 0 or round(p_verified_amount_etb,2) <> p_verified_amount_etb then
    raise exception 'Verified ETB amount must be positive and have at most two decimals.';
  end if;

  select * into v_order from public.orbit_payment_orders
  where tx_ref=p_tx_ref and provider='chapa' for update;
  if not found then raise exception 'Chapa payment order not found.'; end if;
  if v_order.currency_code <> 'ETB' or round(v_order.amount_etb,2) <> round(p_verified_amount_etb,2) then
    raise exception 'Provider amount or currency does not match the ORBIT payment order.';
  end if;
  if v_order.status='paid' and v_order.settlement_journal_entry_id is not null then
    return jsonb_build_object('status','already_settled','tx_ref',p_tx_ref,'journal_entry_id',v_order.settlement_journal_entry_id,'wallet_credited',true,'idempotent',true);
  end if;
  if v_order.status <> 'pending' then raise exception 'Only pending Chapa payment orders can be settled.'; end if;

  v_minor := round(v_order.amount_etb*100)::bigint;
  if v_minor <= 0 then raise exception 'Invalid payment amount.'; end if;

  select * into v_wallet from public.orbit_accounts
  where owner_id=v_order.owner_id and currency_code='ETB' and status='active'
    and account_type='personal' and account_class='liability' and normal_balance='credit'
  order by created_at,id limit 1 for update;
  if not found then raise exception 'No active personal ETB wallet account is available for this payment owner.'; end if;

  select * into v_clearing from public.orbit_accounts
  where owner_id=v_order.owner_id and currency_code='ETB' and account_code='CHAPA-RECEIVABLE'
  limit 1 for update;
  if not found then
    insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,account_code,metadata)
    values(v_order.owner_id,'Chapa settlement receivable','bank','ETB','active','asset','debit','CHAPA-RECEIVABLE',
      jsonb_build_object('system_account',true,'provider','chapa','purpose','verified incoming payment receivable'))
    returning * into v_clearing;
  end if;
  if v_clearing.account_class <> 'asset' or v_clearing.normal_balance <> 'debit'
     or v_clearing.currency_code <> 'ETB' or v_clearing.status <> 'active' then
    raise exception 'Chapa receivable account configuration is invalid.';
  end if;

  select * into v_existing from public.orbit_journal_entries
  where owner_id=v_order.owner_id and reference='CHAPA-DEP:'||p_tx_ref;
  if found then raise exception 'A journal entry already exists for this payment reference without a settlement link.'; end if;

  insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status)
  values(v_order.owner_id,'CHAPA-DEP:'||p_tx_ref,'Verified Chapa ETB wallet deposit '||p_tx_ref,'ETB','draft')
  returning id into v_entry_id;
  insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo)
  values(v_entry_id,v_clearing.id,v_minor,0,'Verified Chapa funds receivable'),
        (v_entry_id,v_wallet.id,0,v_minor,'ETB wallet deposit');
  update public.orbit_journal_entries set status='posted',posted_at=now()
  where id=v_entry_id and status='draft';
  if not found then raise exception 'Could not post the Chapa deposit journal.'; end if;

  update public.orbit_payment_orders set status='paid',provider_reference=left(p_provider_reference,120),
    verified_at=coalesce(verified_at,now()),settlement_journal_entry_id=v_entry_id,settled_at=now(),updated_at=now()
  where id=v_order.id and status='pending';
  if not found then raise exception 'Payment order changed during settlement.'; end if;

  return jsonb_build_object('status','settled','tx_ref',p_tx_ref,'journal_entry_id',v_entry_id,
    'wallet_account_id',v_wallet.id,'amount_etb',v_order.amount_etb,'currency','ETB','wallet_credited',true,'idempotent',false);
end;
$$;

revoke all on function public.orbit_settle_chapa_deposit(text,text,numeric) from public,anon,authenticated;
grant execute on function public.orbit_settle_chapa_deposit(text,text,numeric) to service_role;
