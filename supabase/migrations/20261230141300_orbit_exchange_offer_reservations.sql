-- Reserve open exchange offers against the maker wallet to prevent overcommit.
create or replace function public.orbit_create_exchange_offer(
  p_offer_account_id uuid,
  p_receive_account_id uuid,
  p_offer_amount_minor bigint,
  p_want_amount_minor bigint,
  p_memo text default '',
  p_expires_at timestamptz default (now() + interval '7 days')
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_owner uuid := auth.uid();
  v_offer public.orbit_accounts%rowtype;
  v_receive public.orbit_accounts%rowtype;
  v_balance numeric;
  v_reserved numeric;
  v_id uuid;
begin
  if v_owner is null then raise exception 'Sign in is required.'; end if;
  if p_offer_amount_minor is null or p_offer_amount_minor <= 0
     or p_want_amount_minor is null or p_want_amount_minor <= 0 then
    raise exception 'Both exchange amounts must be positive.'; end if;
  if p_memo is not null and char_length(p_memo) > 250 then
    raise exception 'Exchange memo is too long.'; end if;
  if p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + interval '30 days' then
    raise exception 'Offer expiry must be within the next 30 days.'; end if;

  perform 1 from public.orbit_accounts
   where id in (p_offer_account_id, p_receive_account_id)
   order by id for update;

  select * into v_offer from public.orbit_accounts
   where id = p_offer_account_id and owner_id = v_owner and status = 'active';
  if not found then raise exception 'Your active offer wallet was not found.'; end if;
  select * into v_receive from public.orbit_accounts
   where id = p_receive_account_id and owner_id = v_owner and status = 'active';
  if not found then raise exception 'Your active receiving wallet was not found.'; end if;

  if v_offer.id = v_receive.id or v_offer.currency_code = v_receive.currency_code then
    raise exception 'Choose two different wallets in different currencies.'; end if;
  if v_offer.account_type <> 'personal' or v_offer.account_class <> 'liability'
     or v_offer.normal_balance <> 'credit'
     or v_receive.account_type <> 'personal' or v_receive.account_class <> 'liability'
     or v_receive.normal_balance <> 'credit' then
    raise exception 'Exchange offers require personal wallet liability accounts.'; end if;

  select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_balance
    from public.orbit_ledger_lines l
    join public.orbit_journal_entries e on e.id=l.entry_id
   where l.account_id=v_offer.id and e.status='posted';
  select coalesce(sum(o.offer_amount_minor),0) into v_reserved
    from public.orbit_exchange_offers o
   where o.offer_account_id=v_offer.id and o.status='open' and o.expires_at>now();

  if v_balance-v_reserved < p_offer_amount_minor then
    raise exception 'Insufficient unreserved balance. Existing open offers are reserved until filled, cancelled, or expired.';
  end if;

  insert into public.orbit_exchange_offers(
    maker_id,offer_account_id,maker_receive_account_id,
    offer_currency,want_currency,offer_amount_minor,want_amount_minor,memo,expires_at
  ) values (
    v_owner,v_offer.id,v_receive.id,v_offer.currency_code,v_receive.currency_code,
    p_offer_amount_minor,p_want_amount_minor,coalesce(p_memo,''),p_expires_at
  ) returning id into v_id;
  return v_id;
end;
$function$;
