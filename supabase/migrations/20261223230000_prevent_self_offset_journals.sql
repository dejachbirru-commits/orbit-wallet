-- Prevent economically empty journals that debit and credit the same account.
-- This check runs inside the trusted posting RPC, not only in the browser.
-- ORBIT atomic, owner-checked journal posting.
-- Browser clients may create draft headers, but only this transaction can add lines and post.
create or replace function public.orbit_post_journal_entry(
  p_entry_id uuid,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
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

    if exists (
      select 1
      from jsonb_array_elements(p_lines) candidate(value)
      where nullif(candidate.value->>'account_id', '')::uuid = v_account_id
        and (
          (v_debit > 0 and coalesce(nullif(candidate.value->>'credit_minor', '')::bigint, 0) > 0)
          or
          (v_credit > 0 and coalesce(nullif(candidate.value->>'debit_minor', '')::bigint, 0) > 0)
        )
    ) then
      raise exception 'A journal cannot debit and credit the same account. Use distinct accounts.';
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
$$;

-- Prevent direct browser writes to ledger lines; SECURITY DEFINER function performs validated writes.
revoke insert, update, delete on public.orbit_ledger_lines from anon, authenticated;
revoke all on function public.orbit_post_journal_entry(uuid, jsonb) from public;
grant execute on function public.orbit_post_journal_entry(uuid, jsonb) to authenticated;
