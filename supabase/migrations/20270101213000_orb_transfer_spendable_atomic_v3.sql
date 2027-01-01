-- ORBIT own-account transfers: posted backing + unreserved spendable only.
-- Both bucket movements and balanced ledger posting are one transaction.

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
set search_path = ''
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_sender public.orbit_accounts%rowtype;
  v_recipient public.orbit_accounts%rowtype;
  v_sender_bucket public.orbit_wallet_bucket_state%rowtype;
  v_recipient_bucket public.orbit_wallet_bucket_state%rowtype;
  v_entry_id uuid;
  v_reference text;
  v_existing public.orbit_journal_entries%rowtype;
  v_line_count integer;
  v_matching_lines integer;
  v_posted_balance numeric := 0;
  v_transfers_enabled boolean := false;
begin
  if v_owner_id is null then raise exception 'Authentication is required.'; end if;
  if p_sender_account_id is null or p_recipient_account_id is null
     or p_sender_account_id = p_recipient_account_id then
    raise exception 'Choose two different accounts belonging to you.';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'Transfer amount must be positive.'; end if;
  if p_reference is null or p_reference !~ '^[A-Za-z0-9:_-]{8,100}$' then
    raise exception 'A unique transfer reference of 8 to 100 safe characters is required.';
  end if;
  if length(coalesce(p_memo,'')) > 500 then raise exception 'Transfer memo is too long.'; end if;

  v_reference := 'ORB-XFER:OWN:' || p_reference;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner_id::text || ':' || v_reference, 0)
  );

  select c.internal_transfers_enabled into v_transfers_enabled
  from public.orbit_economy_controls c
  where c.control_key = 'ORB_CLOSED_DOMAIN';
  if coalesce(v_transfers_enabled, false) is not true then
    raise exception 'ORBIT internal ORB transfers are currently disabled.';
  end if;

  perform a.id
  from public.orbit_accounts a
  where a.id in (p_sender_account_id, p_recipient_account_id)
  order by a.id for update;

  select * into v_sender
  from public.orbit_accounts a
  where a.id = p_sender_account_id and a.owner_id = v_owner_id
    and a.currency_code = 'ORB' and a.status = 'active';
  if not found then raise exception 'Your active ORB sending account was not found.'; end if;

  select * into v_recipient
  from public.orbit_accounts a
  where a.id = p_recipient_account_id and a.owner_id = v_owner_id
    and a.currency_code = 'ORB' and a.status = 'active';
  if not found then raise exception 'Your active ORB destination account was not found.'; end if;

  if v_sender.account_class <> 'liability' or v_sender.normal_balance <> 'credit'
     or v_sender.account_type <> 'personal' then
    raise exception 'Sender must be your personal, credit-normal ORB wallet liability account.';
  end if;
  if v_recipient.account_class <> 'liability' or v_recipient.normal_balance <> 'credit'
     or v_recipient.account_type not in ('personal','business') then
    raise exception 'Destination must be a personal or approved business ORB wallet liability account.';
  end if;
  if v_recipient.account_type = 'business' and not exists (
    select 1 from public.orbit_merchants m
    where m.member_id = v_owner_id and m.receiving_account_id = v_recipient.id
      and m.status = 'approved' and m.approved_at is not null and m.approved_by is not null
  ) then
    raise exception 'Business destination must be linked to your approved ORBIT merchant registration.';
  end if;

  select * into v_existing
  from public.orbit_journal_entries e
  where e.owner_id = v_owner_id and e.reference = v_reference;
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

  select coalesce(sum(l.credit_minor - l.debit_minor),0) into v_posted_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_sender.id and e.status = 'posted';
  if v_posted_balance < p_amount_minor then
    raise exception 'Insufficient posted ORB balance backing the transfer.';
  end if;

  insert into public.orbit_wallet_bucket_state(
    account_id, owner_id, currency_code, spendable_verified_minor, reserved_minor, version
  )
  values (v_recipient.id, v_owner_id, 'ORB', 0, 0, 0)
  on conflict (account_id) do nothing;

  perform b.account_id
  from public.orbit_wallet_bucket_state b
  where b.account_id in (v_sender.id, v_recipient.id)
  order by b.account_id for update;

  select * into v_sender_bucket
  from public.orbit_wallet_bucket_state b
  where b.account_id = v_sender.id and b.owner_id = v_owner_id and b.currency_code = 'ORB';
  if not found then raise exception 'Verified spendable bucket is not initialized for the sending wallet.'; end if;

  select * into v_recipient_bucket
  from public.orbit_wallet_bucket_state b
  where b.account_id = v_recipient.id and b.owner_id = v_owner_id and b.currency_code = 'ORB';
  if not found then raise exception 'Destination spendable bucket could not be initialized.'; end if;

  if v_sender_bucket.spendable_verified_minor < v_sender_bucket.reserved_minor
     or v_sender_bucket.spendable_verified_minor - v_sender_bucket.reserved_minor < p_amount_minor then
    raise exception 'Insufficient unreserved spendable ORB.';
  end if;
  if v_recipient_bucket.spendable_verified_minor > 9223372036854775807 - p_amount_minor then
    raise exception 'Destination spendable balance would exceed the supported limit.';
  end if;

  insert into public.orbit_journal_entries(owner_id, reference, description, currency_code, status)
  values (v_owner_id, v_reference, left(coalesce(p_memo,''),500), 'ORB', 'draft')
  returning id into v_entry_id;

  insert into public.orbit_ledger_lines(entry_id, account_id, debit_minor, credit_minor, memo)
  values
    (v_entry_id, v_sender.id, p_amount_minor, 0, 'Spendable ORB transfer sent'),
    (v_entry_id, v_recipient.id, 0, p_amount_minor, 'Spendable ORB transfer received');

  update public.orbit_wallet_bucket_state
  set spendable_verified_minor = spendable_verified_minor - p_amount_minor,
      version = version + 1, updated_at = pg_catalog.now()
  where account_id = v_sender.id and owner_id = v_owner_id and currency_code = 'ORB'
    and spendable_verified_minor - reserved_minor >= p_amount_minor;
  if not found then raise exception 'Sending spendable balance changed; retry the transfer.'; end if;

  update public.orbit_wallet_bucket_state
  set spendable_verified_minor = spendable_verified_minor + p_amount_minor,
      version = version + 1, updated_at = pg_catalog.now()
  where account_id = v_recipient.id and owner_id = v_owner_id and currency_code = 'ORB';
  if not found then raise exception 'Destination spendable bucket update failed.'; end if;

  update public.orbit_journal_entries
  set status = 'posted', posted_at = pg_catalog.now()
  where id = v_entry_id and owner_id = v_owner_id and status = 'draft';
  if not found then raise exception 'The ORB transfer could not be posted.'; end if;

  return v_entry_id;
end;
$function$;

revoke all on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text) from public;
revoke all on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text) from anon;
grant execute on function public.orbit_transfer_between_own_accounts(uuid,uuid,bigint,text,text) to authenticated;
