-- Atomic transfers between two ORBIT accounts owned by the same authenticated member.
-- ORB only; no minting, external settlement, or use of planned treasury allocations.
create or replace function public.orbit_transfer_between_own_accounts(
  p_sender_account_id uuid,
  p_recipient_account_id uuid,
  p_amount_minor bigint,
  p_reference text,
  p_memo text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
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
begin
  if v_owner_id is null then raise exception 'Authentication is required.'; end if;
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
  if length(coalesce(p_memo,'')) > 500 then raise exception 'Transfer memo is too long.'; end if;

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

  -- Lock both accounts in a stable order to prevent concurrent double spending.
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

revoke all on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text) from public, anon;
grant execute on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text) to authenticated;
comment on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text)
is 'Atomic transfer between two active ORB accounts owned by the authenticated member; checks available balance and relies on database MFA and transfer velocity guards.';
