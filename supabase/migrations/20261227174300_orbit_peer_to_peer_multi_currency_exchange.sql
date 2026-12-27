-- ORBIT peer-to-peer multi-currency exchange book.
-- Offers are participant-authored. Settlement moves only balances already present
-- in both participants' ORBIT wallet accounts; no currency is minted by an exchange.
create table public.orbit_exchange_offers (
  id uuid primary key default gen_random_uuid(),
  maker_id uuid not null references auth.users(id),
  offer_account_id uuid not null references public.orbit_accounts(id),
  maker_receive_account_id uuid not null references public.orbit_accounts(id),
  offer_currency text not null check (offer_currency ~ '^[A-Z]{3,8}$'),
  want_currency text not null check (want_currency ~ '^[A-Z]{3,8}$'),
  offer_amount_minor bigint not null check (offer_amount_minor > 0),
  want_amount_minor bigint not null check (want_amount_minor > 0),
  status text not null default 'open' check (status in ('open','filled','cancelled','expired')),
  memo text not null default '' check (char_length(memo) <= 250),
  expires_at timestamptz not null default (now() + interval '7 days'),
  taker_id uuid references auth.users(id),
  taker_offer_account_id uuid references public.orbit_accounts(id),
  taker_receive_account_id uuid references public.orbit_accounts(id),
  maker_journal_entry_id uuid references public.orbit_journal_entries(id),
  taker_journal_entry_id uuid references public.orbit_journal_entries(id),
  created_at timestamptz not null default now(),
  filled_at timestamptz,
  constraint orbit_exchange_distinct_currencies check (offer_currency <> want_currency),
  constraint orbit_exchange_expiry check (expires_at > created_at)
);
create index orbit_exchange_open_book_idx on public.orbit_exchange_offers (offer_currency, want_currency, created_at desc) where status = 'open';
alter table public.orbit_exchange_offers enable row level security;
drop policy if exists "Members read open exchange offers" on public.orbit_exchange_offers;
create policy "Members read open exchange offers" on public.orbit_exchange_offers for select to authenticated using (status = 'open' or maker_id = (select auth.uid()));
revoke all on public.orbit_exchange_offers from anon, authenticated;
grant select on public.orbit_exchange_offers to authenticated;

create or replace function public.orbit_create_exchange_offer(p_offer_account_id uuid,p_receive_account_id uuid,p_offer_amount_minor bigint,p_want_amount_minor bigint,p_memo text default '',p_expires_at timestamptz default (now() + interval '7 days'))
returns uuid language plpgsql security definer set search_path = pg_catalog, public, auth as $function$
declare v_owner uuid := auth.uid(); v_offer public.orbit_accounts%rowtype; v_receive public.orbit_accounts%rowtype; v_balance numeric; v_id uuid;
begin
 if v_owner is null then raise exception 'Sign in is required.'; end if;
 if p_offer_amount_minor is null or p_offer_amount_minor<=0 or p_want_amount_minor is null or p_want_amount_minor<=0 then raise exception 'Both exchange amounts must be positive.'; end if;
 if p_memo is not null and char_length(p_memo)>250 then raise exception 'Exchange memo is too long.'; end if;
 if p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '30 days' then raise exception 'Offer expiry must be within the next 30 days.'; end if;
 perform 1 from public.orbit_accounts where id in (p_offer_account_id,p_receive_account_id) order by id for update;
 select * into v_offer from public.orbit_accounts where id=p_offer_account_id and owner_id=v_owner and status='active';
 if not found then raise exception 'Your active offer wallet was not found.'; end if;
 select * into v_receive from public.orbit_accounts where id=p_receive_account_id and owner_id=v_owner and status='active';
 if not found then raise exception 'Your active receiving wallet was not found.'; end if;
 if v_offer.id=v_receive.id or v_offer.currency_code=v_receive.currency_code then raise exception 'Choose two different wallets in different currencies.'; end if;
 if v_offer.account_type<>'personal' or v_offer.account_class<>'liability' or v_offer.normal_balance<>'credit' or v_receive.account_type<>'personal' or v_receive.account_class<>'liability' or v_receive.normal_balance<>'credit' then raise exception 'Exchange offers require personal wallet liability accounts.'; end if;
 select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_balance from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id where l.account_id=v_offer.id and e.status='posted';
 if v_balance<p_offer_amount_minor then raise exception 'The offer wallet does not have enough available balance.'; end if;
 insert into public.orbit_exchange_offers(maker_id,offer_account_id,maker_receive_account_id,offer_currency,want_currency,offer_amount_minor,want_amount_minor,memo,expires_at)
 values(v_owner,v_offer.id,v_receive.id,v_offer.currency_code,v_receive.currency_code,p_offer_amount_minor,p_want_amount_minor,coalesce(p_memo,''),p_expires_at) returning id into v_id;
 return v_id;
end; $function$;

create or replace function public.orbit_accept_exchange_offer(p_offer_id uuid,p_taker_offer_account_id uuid,p_taker_receive_account_id uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, auth as $function$
declare v_taker uuid:=auth.uid(); v_offer public.orbit_exchange_offers%rowtype; v_maker_offer public.orbit_accounts%rowtype; v_maker_receive public.orbit_accounts%rowtype; v_taker_offer public.orbit_accounts%rowtype; v_taker_receive public.orbit_accounts%rowtype; v_taker_balance numeric; v_maker_balance numeric; v_maker_entry uuid; v_taker_entry uuid;
begin
 if v_taker is null then raise exception 'Sign in is required.'; end if;
 select * into v_offer from public.orbit_exchange_offers where id=p_offer_id for update;
 if not found then raise exception 'Exchange offer not found.'; end if;
 if v_offer.status<>'open' then raise exception 'Exchange offer is no longer open.'; end if;
 if v_offer.expires_at<=now() then raise exception 'Exchange offer has expired.'; end if;
 if v_offer.maker_id=v_taker then raise exception 'You cannot accept your own exchange offer.'; end if;
 perform 1 from public.orbit_accounts where id in (v_offer.offer_account_id,v_offer.maker_receive_account_id,p_taker_offer_account_id,p_taker_receive_account_id) order by id for update;
 select * into v_maker_offer from public.orbit_accounts where id=v_offer.offer_account_id and owner_id=v_offer.maker_id and status='active';
 select * into v_maker_receive from public.orbit_accounts where id=v_offer.maker_receive_account_id and owner_id=v_offer.maker_id and status='active';
 select * into v_taker_offer from public.orbit_accounts where id=p_taker_offer_account_id and owner_id=v_taker and status='active';
 select * into v_taker_receive from public.orbit_accounts where id=p_taker_receive_account_id and owner_id=v_taker and status='active';
 if v_maker_offer.id is null or v_maker_receive.id is null or v_taker_offer.id is null or v_taker_receive.id is null then raise exception 'One or more exchange wallets are unavailable.'; end if;
 if v_maker_offer.currency_code<>v_offer.offer_currency or v_maker_receive.currency_code<>v_offer.want_currency or v_taker_offer.currency_code<>v_offer.want_currency or v_taker_receive.currency_code<>v_offer.offer_currency then raise exception 'Wallet currencies do not match the exchange offer.'; end if;
 if exists(select 1 from (values (v_maker_offer.account_type,v_maker_offer.account_class,v_maker_offer.normal_balance),(v_maker_receive.account_type,v_maker_receive.account_class,v_maker_receive.normal_balance),(v_taker_offer.account_type,v_taker_offer.account_class,v_taker_offer.normal_balance),(v_taker_receive.account_type,v_taker_receive.account_class,v_taker_receive.normal_balance)) as x(account_type,account_class,normal_balance) where x.account_type<>'personal' or x.account_class<>'liability' or x.normal_balance<>'credit') then raise exception 'Exchange requires personal credit-normal wallet accounts.'; end if;
 select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_maker_balance from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id where l.account_id=v_maker_offer.id and e.status='posted';
 select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_taker_balance from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id where l.account_id=v_taker_offer.id and e.status='posted';
 if v_maker_balance<v_offer.offer_amount_minor then raise exception 'Maker no longer has sufficient funds; the offer cannot settle.'; end if;
 if v_taker_balance<v_offer.want_amount_minor then raise exception 'Your wallet does not have sufficient funds to accept this offer.'; end if;
 insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status) values(v_offer.maker_id,'ORB-EXCHANGE:'||p_offer_id::text||':OFFER','ORBIT peer exchange: offer currency settlement',v_offer.offer_currency,'draft') returning id into v_maker_entry;
 insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo) values(v_maker_entry,v_maker_offer.id,v_offer.offer_amount_minor,0,'Exchange offer delivered'),(v_maker_entry,v_taker_receive.id,0,v_offer.offer_amount_minor,'Exchange offer received');
 insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status) values(v_taker,'ORB-EXCHANGE:'||p_offer_id::text||':WANT','ORBIT peer exchange: wanted currency settlement',v_offer.want_currency,'draft') returning id into v_taker_entry;
 insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo) values(v_taker_entry,v_taker_offer.id,v_offer.want_amount_minor,0,'Exchange consideration delivered'),(v_taker_entry,v_maker_receive.id,0,v_offer.want_amount_minor,'Exchange consideration received');
 update public.orbit_journal_entries set status='posted',posted_at=now() where id=v_maker_entry and status='draft';
 update public.orbit_journal_entries set status='posted',posted_at=now() where id=v_taker_entry and status='draft';
 update public.orbit_exchange_offers set status='filled',taker_id=v_taker,taker_offer_account_id=v_taker_offer.id,taker_receive_account_id=v_taker_receive.id,maker_journal_entry_id=v_maker_entry,taker_journal_entry_id=v_taker_entry,filled_at=now() where id=p_offer_id and status='open';
 if not found then raise exception 'Exchange offer changed before settlement.'; end if;
 return p_offer_id;
end; $function$;

create or replace function public.orbit_cancel_exchange_offer(p_offer_id uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, auth as $function$
declare v_owner uuid:=auth.uid(); v_count integer;
begin
 if v_owner is null then raise exception 'Sign in is required.'; end if;
 update public.orbit_exchange_offers set status='cancelled' where id=p_offer_id and maker_id=v_owner and status='open';
 get diagnostics v_count=row_count;
 return v_count=1;
end; $function$;

revoke all on function public.orbit_create_exchange_offer(uuid,uuid,bigint,bigint,text,timestamptz) from public,anon;
revoke all on function public.orbit_accept_exchange_offer(uuid,uuid,uuid) from public,anon;
revoke all on function public.orbit_cancel_exchange_offer(uuid) from public,anon;
grant execute on function public.orbit_create_exchange_offer(uuid,uuid,bigint,bigint,text,timestamptz) to authenticated;
grant execute on function public.orbit_accept_exchange_offer(uuid,uuid,uuid) to authenticated;
grant execute on function public.orbit_cancel_exchange_offer(uuid) to authenticated;
