-- ORBIT closed-domain economy: fail-closed gate for all internal ORB postings.
-- This migration does not change balances, issue ORB, or enable transfers.

create table if not exists public.orbit_economy_controls (
  control_key text primary key,
  internal_transfers_enabled boolean not null default false,
  merchant_payments_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid null
);

insert into public.orbit_economy_controls (control_key, internal_transfers_enabled, merchant_payments_enabled)
values ('ORB_CLOSED_DOMAIN', false, false)
on conflict (control_key) do nothing;

revoke all on table public.orbit_economy_controls from public, anon, authenticated;

create or replace function public.orbit_transfer_orb(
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
  v_matching_lines integer;
  v_transfers_enabled boolean := false;
  v_merchant_payments_enabled boolean := false;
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

  if p_reference like 'purchase:%' then
    select c.merchant_payments_enabled into v_merchant_payments_enabled
    from public.orbit_economy_controls c
    where c.control_key = 'ORB_CLOSED_DOMAIN';
    if coalesce(v_merchant_payments_enabled, false) is not true then
      raise exception 'ORBIT merchant payments are currently disabled pending separate authorization and operational approval.';
    end if;
  end if;

  if p_sender_account_id is null or p_recipient_account_id is null
     or p_sender_account_id = p_recipient_account_id then
    raise exception 'Choose two different ORBIT accounts.';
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

  v_reference := 'ORB-XFER:' || p_reference;
  select * into v_existing
  from public.orbit_journal_entries
  where owner_id = v_owner_id and reference = v_reference;

  if found then
    if v_existing.status <> 'posted' or v_existing.currency_code <> 'ORB' then
      raise exception 'Transfer reference already exists for another operation.';
    end if;
    select count(*) into v_matching_lines
    from public.orbit_ledger_lines l
    where l.entry_id = v_existing.id
      and ((l.account_id = p_sender_account_id and l.debit_minor = p_amount_minor and l.credit_minor = 0)
        or (l.account_id = p_recipient_account_id and l.credit_minor = p_amount_minor and l.debit_minor = 0));
    if v_matching_lines = 2 then
      return v_existing.id;
    end if;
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
  if not found then
    raise exception 'Your active ORB sender account was not found.';
  end if;

  select * into v_recipient
  from public.orbit_accounts
  where id = p_recipient_account_id and owner_id <> v_owner_id
    and currency_code = 'ORB' and status = 'active';
  if not found then
    raise exception 'Recipient must be another member with an active ORB account.';
  end if;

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
    (v_entry_id, v_sender.id, p_amount_minor, 0, 'ORB transfer sent'),
    (v_entry_id, v_recipient.id, 0, p_amount_minor, 'ORB transfer received');

  update public.orbit_journal_entries
  set status = 'posted', posted_at = now()
  where id = v_entry_id and owner_id = v_owner_id and status = 'draft';
  if not found then
    raise exception 'The ORB transfer could not be posted.';
  end if;

  return v_entry_id;
end;
$function$;

comment on table public.orbit_economy_controls is
  'Fail-closed operational controls for ORBIT closed-domain internal ORB transfers and merchant payments. Changes require a separately authorized operator process.';
comment on column public.orbit_economy_controls.internal_transfers_enabled is
  'Defaults false. Do not enable until legal, supply reconciliation, security, and operational approvals are documented.';
comment on column public.orbit_economy_controls.merchant_payments_enabled is
  'Defaults false. Reserved for explicit merchant-payment authorization and separate settlement checks.';
