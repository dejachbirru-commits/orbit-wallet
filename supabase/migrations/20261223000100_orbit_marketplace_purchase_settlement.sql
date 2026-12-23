-- Atomically settle an accepted ORB marketplace purchase.
-- The buyer must own the request and both sides must have active ORB accounts.
create or replace function public.orbit_complete_marketplace_purchase(p_workflow_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_buyer uuid := auth.uid();
  v_workflow public.orbit_internal_workflows%rowtype;
  v_buyer_account uuid;
  v_seller_account uuid;
  v_entry_id uuid;
  v_reference text;
begin
  if v_buyer is null then
    raise exception 'Authentication is required.';
  end if;
  if p_workflow_id is null then
    raise exception 'A marketplace purchase request is required.';
  end if;

  select * into v_workflow
  from public.orbit_internal_workflows
  where id = p_workflow_id
  for update;

  if not found or v_workflow.owner_id <> v_buyer
     or v_workflow.workflow_type <> 'spend_request'
     or coalesce(v_workflow.terms->>'request_kind','') <> 'marketplace_purchase'
     or v_workflow.currency_code <> 'ORB'
     or v_workflow.amount_minor is null or v_workflow.amount_minor <= 0
     or v_workflow.counterparty_id is null
  then
    raise exception 'This is not a valid ORB marketplace purchase request owned by you.';
  end if;

  v_reference := 'purchase:' || v_workflow.id::text;

  if v_workflow.status = 'completed' then
    select id into v_entry_id
    from public.orbit_journal_entries
    where owner_id = v_buyer
      and reference = 'ORB-XFER:' || v_reference
      and status = 'posted';
    if v_entry_id is null then
      raise exception 'Purchase is marked completed but its ledger transfer was not found. Contact ORBIT support.';
    end if;
    return v_entry_id;
  end if;

  if v_workflow.status <> 'accepted' then
    raise exception 'The seller must accept the purchase request before payment.';
  end if;

  select id into v_buyer_account
  from public.orbit_accounts
  where owner_id = v_buyer and currency_code = 'ORB' and status = 'active'
  order by created_at
  limit 1
  for update;

  if v_buyer_account is null then
    raise exception 'Create an active ORB wallet before paying.';
  end if;

  select id into v_seller_account
  from public.orbit_accounts
  where owner_id = v_workflow.counterparty_id
    and currency_code = 'ORB' and status = 'active'
  order by created_at
  limit 1
  for update;

  if v_seller_account is null then
    raise exception 'The seller must create an active ORB wallet before payment.';
  end if;

  v_entry_id := public.orbit_transfer_orb(
    v_buyer_account,
    v_seller_account,
    v_workflow.amount_minor,
    v_reference,
    'Marketplace purchase: ' || left(v_workflow.title, 400)
  );

  update public.orbit_internal_workflows
  set status = 'completed', updated_at = now()
  where id = v_workflow.id
    and owner_id = v_buyer
    and status = 'accepted';

  if not found then
    raise exception 'Purchase status changed before settlement. No payment was completed.';
  end if;

  return v_entry_id;
end;
$function$;

revoke all on function public.orbit_complete_marketplace_purchase(uuid) from public, anon;
grant execute on function public.orbit_complete_marketplace_purchase(uuid) to authenticated;
