-- ORBIT: prevent member-authored journals from creating ETB wallet balances.
-- ETB credits must originate from independently verified external settlement or
-- an authorized funded transfer. This does not alter existing balances.
-- Existing ETB peer transfers remain available through orbit_transfer_etb and
-- continue to require a posted, funded sender balance.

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

  -- ETB cannot be created by a member-authored balanced journal.
  if v_entry.currency_code = 'ETB' then
    raise exception 'Manual ETB journal posting is disabled. ETB wallet credits require verified external settlement or an authorized funded transfer.';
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
  'Posts balanced member-authored journals for non-ORB, non-ETB currencies only. ORB and ETB wallet movements must use separately authorized, funded settlement paths.';
