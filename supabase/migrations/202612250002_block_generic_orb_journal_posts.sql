-- ORBIT: prevent generic journal posting from creating or changing ORB balances.
-- All member ORB movement must go through the centrally gated transfer/payment RPC.
-- This migration does not alter balances, issue ORB, or enable spending.

create or replace function public.orbit_post_journal_entry(
  p_entry_id uuid,
  p_lines jsonb
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_entry public.orbit_journal_entries%rowtype;
  v_line jsonb;
  v_account_id uuid;
  v_debit bigint;
  v_credit bigint;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_line_count integer := 0;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Ledger lines must be supplied as a JSON array.';
  end if;
  if jsonb_array_length(p_lines) < 2 or jsonb_array_length(p_lines) > 1000 then
    raise exception 'A journal entry must contain between 2 and 1000 ledger lines.';
  end if;

  select * into v_entry
  from public.orbit_journal_entries
  where id = p_entry_id and owner_id = v_owner_id
  for update;

  if not found then
    raise exception 'Journal entry not found or not owned by the caller.';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Only draft journal entries can be posted.';
  end if;

  -- ORB entries may only be posted by the separately gated ORB transfer/payment engine.
  if v_entry.currency_code = 'ORB' then
    raise exception 'Generic journal posting cannot post ORB. Use an authorized ORBIT internal transfer or merchant payment.';
  end if;

  if exists (select 1 from public.orbit_ledger_lines where entry_id = p_entry_id) then
    raise exception 'Draft entry already has ledger lines.';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_account_id := nullif(v_line->>'account_id', '')::uuid;
    v_debit := coalesce(nullif(v_line->>'debit_minor', '')::bigint, 0);
    v_credit := coalesce(nullif(v_line->>'credit_minor', '')::bigint, 0);

    if v_account_id is null or v_debit < 0 or v_credit < 0
       or not ((v_debit > 0 and v_credit = 0) or (v_credit > 0 and v_debit = 0)) then
      raise exception 'Each line must reference an account and contain exactly one positive debit or credit.';
    end if;

    perform 1 from public.orbit_accounts
    where id = v_account_id
      and owner_id = v_owner_id
      and status = 'active'
      and currency_code = v_entry.currency_code
    for share;
    if not found then
      raise exception 'Account is missing, inactive, not owned by caller, or uses a different currency.';
    end if;

    insert into public.orbit_ledger_lines(entry_id, account_id, debit_minor, credit_minor, memo)
    values (p_entry_id, v_account_id, v_debit, v_credit, coalesce(v_line->>'memo', ''));

    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
    v_line_count := v_line_count + 1;
  end loop;

  if v_line_count < 2 or v_total_debit <= 0 or v_total_debit <> v_total_credit
     or v_total_debit > 9223372036854775807 then
    raise exception 'Journal entry is unbalanced or exceeds the supported amount range.';
  end if;

  update public.orbit_journal_entries
  set status = 'posted', posted_at = now()
  where id = p_entry_id and owner_id = v_owner_id and status = 'draft';

  if not found then
    raise exception 'Journal entry could not be posted.';
  end if;
  return p_entry_id;
end;
$function$;

comment on function public.orbit_post_journal_entry(uuid, jsonb) is
  'Posts balanced non-ORB journal entries only. ORB postings must use the separately gated ORBIT internal transfer/payment engine.';


-- Own-account ORB transfers must obey the same closed-domain transfer gate.
create or replace function public.orbit_transfer_between_own_accounts(
  p_sender_account_id uuid,
  p_recipient_account_id uuid,
  p_amount_minor bigint,
  p_reference text,
  p_memo text default ''
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_sender public.orbit_accounts%rowtype;
  v_recipient public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_entry_id uuid;
  v_reference text;
  v_existing public.orbit_journal_entries%rowtype;
  v_line_count integer;
  v_matching_lines integer;
  v_transfers_enabled boolean := false;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;

  select c.internal_transfers_enabled into v_transfers_enabled
  from public.orbit_economy_controls c
  where c.control_key = 'ORB_CLOSED_DOMAIN';

  if coalesce(v_transfers_enabled, false) is not true then
    raise exception 'ORBIT internal ORB transfers are currently disabled pending authorization and operational approval.';
  end if;

  if p_sender_account_id is null or p_recipient_account_id is null
     or p_sender_account_id = p_recipient_account_id then
    raise exception 'Choose two different accounts belonging to you.';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Transfer amount must be positive.';
  end if;
  if p_reference is null or p_reference !~ '^[A-Za-z0-9:_-]{8,100}$' then
    raise exception 'A unique transfer reference of 8 to 100 safe characters is required.';
  end if;
  if length(coalesce(p_memo,'')) > 500 then
    raise exception 'Transfer memo is too long.';
  end if;

  v_reference := 'ORB-XFER:OWN:' || p_reference;
  select * into v_existing
  from public.orbit_journal_entries
  where owner_id = v_owner_id and reference = v_reference;

  if found then
    if v_existing.status <> 'posted' or v_existing.currency_code <> 'ORB' then
      raise exception 'Transfer reference already exists for another operation.';
    end if;
    select count(*), count(*) filter (where
      (l.account_id = p_sender_account_id and l.debit_minor = p_amount_minor and l.credit_minor = 0)
      or (l.account_id = p_recipient_account_id and l.credit_minor = p_amount_minor and l.debit_minor = 0)
    )
    into v_line_count, v_matching_lines
    from public.orbit_ledger_lines l where l.entry_id = v_existing.id;
    if v_line_count = 2 and v_matching_lines = 2 then return v_existing.id; end if;
    raise exception 'Transfer reference was already used with different transfer details.';
  end if;

  perform a.id
  from public.orbit_accounts a
  where a.id in (p_sender_account_id, p_recipient_account_id)
  order by a.id
  for update;

  select * into v_sender
  from public.orbit_accounts
  where id = p_sender_account_id and owner_id = v_owner_id
    and currency_code = 'ORB' and status = 'active';
  if not found then raise exception 'Your active ORB sending account was not found.'; end if;

  select * into v_recipient
  from public.orbit_accounts
  where id = p_recipient_account_id and owner_id = v_owner_id
    and currency_code = 'ORB' and status = 'active';
  if not found then raise exception 'Your destination must be another active ORB account owned by you.'; end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
  into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_sender.id and e.status = 'posted';

  if v_balance < p_amount_minor then
    raise exception 'Insufficient available ORB balance. Current available balance is % minor units.', v_balance;
  end if;

  insert into public.orbit_journal_entries(owner_id, reference, description, currency_code, status)
  values (v_owner_id, v_reference, left(coalesce(p_memo,''),500), 'ORB', 'draft')
  returning id into v_entry_id;

  insert into public.orbit_ledger_lines(entry_id, account_id, debit_minor, credit_minor, memo)
  values
    (v_entry_id, v_sender.id, p_amount_minor, 0, 'Own-account ORB transfer sent'),
    (v_entry_id, v_recipient.id, 0, p_amount_minor, 'Own-account ORB transfer received');

  update public.orbit_journal_entries
  set status = 'posted', posted_at = now()
  where id = v_entry_id and owner_id = v_owner_id and status = 'draft';
  if not found then raise exception 'The ORB transfer could not be posted.'; end if;
  return v_entry_id;
end;
$function$;

comment on function public.orbit_transfer_between_own_accounts(uuid, uuid, bigint, text, text) is
  'Atomic own-account ORB transfer, gated by ORBIT closed-domain internal transfer authorization.';

revoke all on function public.orbit_transfer_between_own_accounts(uuid, uuid, bigint, text, text) from public, anon;
grant execute on function public.orbit_transfer_between_own_accounts(uuid, uuid, bigint, text, text) to authenticated;
