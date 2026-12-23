create or replace function public.orbit_settle_receive_request(p_workflow_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_payer uuid := auth.uid();
  v_request public.orbit_internal_workflows%rowtype;
  v_payer_account uuid;
  v_payee_account uuid;
  v_entry_id uuid;
  v_reference text;
begin
  if v_payer is null then raise exception 'Authentication is required.'; end if;
  if p_workflow_id is null then raise exception 'A payment request is required.'; end if;
  select * into v_request from public.orbit_internal_workflows where id = p_workflow_id for update;
  if not found or v_request.workflow_type <> 'receive_request'
     or v_request.currency_code <> 'ORB' or v_request.amount_minor is null
     or v_request.amount_minor <= 0 or v_request.owner_id = v_payer
     or v_request.counterparty_id <> v_payer then
    raise exception 'This is not a valid ORB payment request assigned to your account.';
  end if;
  v_reference := 'receive:' || v_request.id::text;
  if v_request.status = 'completed' then
    select id into v_entry_id from public.orbit_journal_entries
    where owner_id = v_payer and reference = 'ORB-XFER:' || v_reference and status = 'posted';
    if v_entry_id is null then raise exception 'Request is marked completed but its ledger settlement was not found. Contact ORBIT support.'; end if;
    return v_entry_id;
  end if;
  if v_request.status <> 'pending' then raise exception 'This payment request is no longer pending.'; end if;
  select id into v_payer_account from public.orbit_accounts
  where owner_id = v_payer and currency_code = 'ORB' and status = 'active'
  order by created_at limit 1 for update;
  if v_payer_account is null then raise exception 'Create an active ORB wallet before paying this request.'; end if;
  select id into v_payee_account from public.orbit_accounts
  where owner_id = v_request.owner_id and currency_code = 'ORB' and status = 'active'
  order by created_at limit 1 for update;
  if v_payee_account is null then raise exception 'The requesting member must create an active ORB wallet before receiving payment.'; end if;
  v_entry_id := public.orbit_transfer_orb(v_payer_account,v_payee_account,v_request.amount_minor,v_reference,'Payment request: ' || left(v_request.title,400));
  update public.orbit_internal_workflows set status='completed',updated_at=now()
  where id=v_request.id and counterparty_id=v_payer and status='pending';
  if not found then raise exception 'Payment request changed before settlement. No payment was completed.'; end if;
  return v_entry_id;
end;
$function$;
revoke all on function public.orbit_settle_receive_request(uuid) from public;
grant execute on function public.orbit_settle_receive_request(uuid) to authenticated;