-- ORBIT redemption request lifecycle. This records a request only:
-- it does not debit a wallet, reserve funds, or send money to an external rail.
create table public.orbit_redemption_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  wallet_account_id uuid not null references public.orbit_accounts(id),
  currency_code text not null check (currency_code ~ '^[A-Z]{3,8}$'),
  amount_minor bigint not null check (amount_minor > 0),
  destination_country char(2) not null,
  payout_method text not null check (payout_method ~ '^[a-z][a-z0-9_]{1,39}$'),
  beneficiary_reference text not null check (char_length(beneficiary_reference) between 8 and 160),
  status text not null check (status in ('pending_route','pending_backing','queued_for_review','cancelled','rejected','approved_for_settlement','settled')),
  status_reason text not null,
  provider_route_id uuid references public.orbit_payout_provider_routes(id),
  provider_reference text,
  reviewed_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orbit_redemption_no_self_approval check ((status not in ('approved_for_settlement','settled')) or reviewed_at is not null),
  constraint orbit_redemption_settlement_timestamp check ((status <> 'settled') or settled_at is not null)
);
create index orbit_redemption_owner_recent_idx on public.orbit_redemption_requests(owner_id, created_at desc);
create index orbit_redemption_status_recent_idx on public.orbit_redemption_requests(status, created_at) where status not in ('cancelled','rejected','settled');
alter table public.orbit_redemption_requests enable row level security;
revoke all on public.orbit_redemption_requests from anon, authenticated;
grant select on public.orbit_redemption_requests to authenticated;
create policy "Members read their own redemption requests" on public.orbit_redemption_requests for select to authenticated using ((select auth.uid()) = owner_id);

create or replace function public.orbit_create_redemption_request(p_wallet_account_id uuid,p_amount_minor bigint,p_destination_country char(2),p_payout_method text,p_beneficiary_reference text)
returns uuid language plpgsql security invoker set search_path = '' as $function$
declare
  v_owner uuid := auth.uid(); v_account public.orbit_accounts%rowtype; v_balance numeric;
  v_route public.orbit_payout_provider_routes%rowtype; v_status text; v_reason text;
  v_request_id uuid; v_reserve_status text;
begin
  if v_owner is null then raise exception 'Sign in is required.'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'Enter a positive redemption amount.'; end if;
  if p_destination_country is null or p_destination_country !~ '^[A-Z]{2}$' then raise exception 'Use a two-letter destination country code.'; end if;
  if p_payout_method is null or p_payout_method !~ '^[a-z][a-z0-9_]{1,39}$' then raise exception 'Invalid payout method.'; end if;
  if p_beneficiary_reference is null or char_length(p_beneficiary_reference) < 8 or char_length(p_beneficiary_reference) > 160 then raise exception 'Provide a provider-issued beneficiary reference, not raw bank or card credentials.'; end if;
  select * into v_account from public.orbit_accounts where id=p_wallet_account_id and owner_id=v_owner and status='active';
  if not found then raise exception 'Your active wallet account was not found.'; end if;
  if v_account.account_type<>'personal' or v_account.account_class<>'liability' or v_account.normal_balance<>'credit' then raise exception 'Redemption requests must originate from a personal wallet account.'; end if;
  select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_balance
    from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id
   where l.account_id=v_account.id and e.status='posted';
  if v_balance<p_amount_minor then raise exception 'The requested amount exceeds the current posted wallet balance.'; end if;
  select * into v_route from public.orbit_payout_provider_routes
   where source_country='ET' and destination_country=p_destination_country and source_currency=v_account.currency_code
     and payout_method=p_payout_method and environment='production' and route_status='enabled'
     and contract_status='active' and regulatory_status='approved' and compliance_status='approved'
     and settlement_status='verified' and security_status='approved'
   order by updated_at desc limit 1;
  if v_account.currency_code='ORB' then
    select reserve_status into v_reserve_status from public.orbit_currency_registry where currency_code='ORB';
    if coalesce(v_reserve_status,'unfunded') not in ('verified','fully_backed','funded') then
      v_status:='pending_backing'; v_reason:='ORBIT reserve backing is not verified; this request is recorded but cannot be approved or paid.';
    elsif v_route.id is null then
      v_status:='pending_route'; v_reason:='No fully verified production payout route exists for this currency, country and method.';
    else
      v_status:='queued_for_review'; v_reason:='Route exists; manual treasury review is still required before any settlement.';
    end if;
  elsif v_route.id is null then
    v_status:='pending_route'; v_reason:='No fully verified production payout route exists for this currency, country and method.';
  else
    v_status:='queued_for_review'; v_reason:='Route exists; manual treasury review is still required before any settlement.';
  end if;
  insert into public.orbit_redemption_requests(owner_id,wallet_account_id,currency_code,amount_minor,destination_country,payout_method,beneficiary_reference,status,status_reason,provider_route_id)
  values(v_owner,v_account.id,v_account.currency_code,p_amount_minor,p_destination_country,p_payout_method,p_beneficiary_reference,v_status,v_reason,v_route.id)
  returning id into v_request_id;
  return v_request_id;
end;
$function$;

create or replace function public.orbit_cancel_redemption_request(p_request_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $function$
declare v_owner uuid:=auth.uid(); v_rows integer;
begin
 if v_owner is null then raise exception 'Sign in is required.'; end if;
 update public.orbit_redemption_requests set status='cancelled',status_reason='Cancelled by wallet owner.',updated_at=now()
 where id=p_request_id and owner_id=v_owner and status in ('pending_route','pending_backing','queued_for_review');
 get diagnostics v_rows=row_count; return v_rows=1;
end;
$function$;
revoke all on function public.orbit_create_redemption_request(uuid,bigint,char,text,text) from public,anon;
revoke all on function public.orbit_cancel_redemption_request(uuid) from public,anon;
grant execute on function public.orbit_create_redemption_request(uuid,bigint,char,text,text) to authenticated;
grant execute on function public.orbit_cancel_redemption_request(uuid) to authenticated;
create policy "Members cancel their own unprocessed redemption requests" on public.orbit_redemption_requests for update to authenticated
using ((select auth.uid())=owner_id and status in ('pending_route','pending_backing','queued_for_review'))
with check ((select auth.uid())=owner_id and status='cancelled');
