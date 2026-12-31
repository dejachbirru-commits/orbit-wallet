-- Prevent one posted receipt from being reused to promote more than its credited amount.
-- The live migration was applied to project yreldfrbqpocgymszoif.
create or replace function public.orbit_promote_posted_to_spendable(
  p_owner_id uuid,
  p_account_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text,
  p_external_receipt_ref text,
  p_expected_version bigint default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_account public.orbit_accounts%rowtype;
  v_receipt public.orbit_journal_entries%rowtype;
  v_existing public.orbit_posted_spendable_promotions%rowtype;
  v_state public.orbit_wallet_bucket_state%rowtype;
  v_posted_minor numeric;
  v_promoted_minor numeric;
  v_receipt_credit_minor numeric;
  v_receipt_promoted_minor numeric;
  v_next_version bigint;
  v_promotion_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service_role_required' using errcode='42501';
  end if;
  if p_owner_id is null or p_account_id is null or p_amount_minor is null or p_amount_minor <= 0
     or p_idempotency_key is null or length(trim(p_idempotency_key)) < 16
     or length(p_idempotency_key) > 128
     or p_external_receipt_ref is null or length(trim(p_external_receipt_ref)) = 0 then
    raise exception 'invalid_promotion_request' using errcode='22023';
  end if;

  select * into v_account from public.orbit_accounts
    where id=p_account_id and owner_id=p_owner_id for update;
  if not found or v_account.status <> 'active' then
    raise exception 'active_owned_wallet_required' using errcode='42501';
  end if;

  select * into v_existing from public.orbit_posted_spendable_promotions
    where owner_id=p_owner_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.account_id=p_account_id and v_existing.amount_minor=p_amount_minor
       and v_existing.external_receipt_ref=p_external_receipt_ref
       and v_existing.currency_code=v_account.currency_code then
      return jsonb_build_object(
        'promoted',true,'idempotent',true,'promotion_id',v_existing.id,
        'account_id',p_account_id,'amount_minor',p_amount_minor,
        'currency',v_account.currency_code,'version',v_existing.account_version
      );
    end if;
    raise exception 'idempotency_key_conflict' using errcode='23505';
  end if;

  select * into v_receipt from public.orbit_journal_entries
    where owner_id=p_owner_id and reference=p_external_receipt_ref
      and currency_code=v_account.currency_code and status='posted'
    for share;
  if not found then
    raise exception 'posted_receipt_journal_not_found' using errcode='23514';
  end if;

  select coalesce(l.credit_minor,0) into v_receipt_credit_minor
    from public.orbit_ledger_lines l
   where l.entry_id=v_receipt.id and l.account_id=p_account_id
     and l.credit_minor > 0
   for share;
  if not found or v_receipt_credit_minor < p_amount_minor then
    raise exception 'receipt_does_not_have_sufficient_credit' using errcode='23514';
  end if;

  select coalesce(sum(amount_minor),0) into v_receipt_promoted_minor
    from public.orbit_posted_spendable_promotions
   where journal_entry_id=v_receipt.id and account_id=p_account_id;
  if v_receipt_credit_minor - v_receipt_promoted_minor < p_amount_minor then
    raise exception 'receipt_credit_already_promoted' using errcode='23514';
  end if;

  insert into public.orbit_wallet_bucket_state(account_id,owner_id,currency_code)
  values(p_account_id,p_owner_id,v_account.currency_code)
  on conflict(account_id) do nothing;

  select * into v_state from public.orbit_wallet_bucket_state
    where account_id=p_account_id for update;
  if v_state.owner_id <> p_owner_id or v_state.currency_code <> v_account.currency_code then
    raise exception 'bucket_state_owner_or_currency_mismatch' using errcode='23514';
  end if;
  if p_expected_version is not null and v_state.version <> p_expected_version then
    raise exception 'bucket_version_conflict' using errcode='40001';
  end if;

  select coalesce(sum(l.credit_minor-l.debit_minor),0)
    into v_posted_minor
    from public.orbit_ledger_lines l
    join public.orbit_journal_entries j on j.id=l.entry_id
   where l.account_id=p_account_id and j.owner_id=p_owner_id
     and j.currency_code=v_account.currency_code and j.status='posted';

  select coalesce(sum(amount_minor),0) into v_promoted_minor
    from public.orbit_posted_spendable_promotions
   where account_id=p_account_id;

  if v_posted_minor - v_promoted_minor < p_amount_minor then
    raise exception 'insufficient_unpromoted_posted_balance' using errcode='23514';
  end if;

  v_next_version := v_state.version + 1;
  insert into public.orbit_posted_spendable_promotions(
    owner_id,account_id,journal_entry_id,idempotency_key,external_receipt_ref,
    amount_minor,currency_code,account_version
  ) values (
    p_owner_id,p_account_id,v_receipt.id,p_idempotency_key,p_external_receipt_ref,
    p_amount_minor,v_account.currency_code,v_next_version
  ) returning id into v_promotion_id;

  update public.orbit_wallet_bucket_state
     set spendable_verified_minor=spendable_verified_minor+p_amount_minor,
         version=v_next_version,updated_at=now()
   where account_id=p_account_id;

  return jsonb_build_object(
    'promoted',true,'idempotent',false,'promotion_id',v_promotion_id,
    'journal_entry_id',v_receipt.id,'receipt_reference',p_external_receipt_ref,
    'account_id',p_account_id,'amount_minor',p_amount_minor,
    'currency',v_account.currency_code,'from_bucket','POSTED_SETTLED',
    'to_bucket','SPENDABLE_VERIFIED','version',v_next_version,
    'posted_balance_minor',v_posted_minor,
    'previously_promoted_minor',v_promoted_minor,
    'receipt_credit_minor',v_receipt_credit_minor,
    'previously_promoted_from_receipt_minor',v_receipt_promoted_minor,
    'remaining_unpromoted_posted_minor',v_posted_minor-v_promoted_minor-p_amount_minor,
    'remaining_receipt_credit_minor',v_receipt_credit_minor-v_receipt_promoted_minor-p_amount_minor
  );
end;
$function$;
