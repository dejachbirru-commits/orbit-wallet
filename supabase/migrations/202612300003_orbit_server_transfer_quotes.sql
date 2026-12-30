-- Server-issued, short-lived ETB peer-transfer quotes.
-- Quotes are informational authorization inputs, not funds or settlement evidence.
create table if not exists public.orbit_transfer_quotes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  source_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  recipient_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  currency_code text not null check (currency_code = 'ETB'),
  amount_minor bigint not null check (amount_minor > 0),
  fee_minor bigint not null default 0 check (fee_minor >= 0),
  recipient_fingerprint text not null,
  quote_fingerprint text not null unique,
  idempotency_key text not null unique,
  status text not null default 'issued' check (status in ('issued','authorized','consumed','expired','cancelled')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (source_account_id <> recipient_account_id),
  check (expires_at > created_at)
);
create index if not exists orbit_transfer_quotes_owner_created on public.orbit_transfer_quotes(owner_id,created_at desc);
create index if not exists orbit_transfer_quotes_expiry on public.orbit_transfer_quotes(expires_at);
alter table public.orbit_transfer_quotes enable row level security;
revoke all on public.orbit_transfer_quotes from public,anon,authenticated;
grant all on public.orbit_transfer_quotes to service_role;

create or replace function public.orbit_issue_etb_peer_quote(
  p_owner_id uuid, p_source_account_id uuid, p_recipient_account_id uuid,
  p_amount_minor bigint, p_idempotency_key text
) returns table(
  quote_id uuid, quote_fingerprint text, recipient_fingerprint text,
  currency_code text, amount_minor bigint, fee_minor bigint, expires_at timestamptz
)
language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare
  v_source public.orbit_accounts%rowtype;
  v_recipient public.orbit_accounts%rowtype;
  v_balance numeric;
  v_quote_id uuid;
  v_recipient_fp text;
  v_quote_fp text;
  v_existing public.orbit_transfer_quotes%rowtype;
  v_exp timestamptz := now() + interval '5 minutes';
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_owner_id is null or p_source_account_id is null or p_recipient_account_id is null
    or p_source_account_id = p_recipient_account_id or p_amount_minor is null or p_amount_minor <= 0
    or p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128
    then raise exception 'invalid_quote_request'; end if;

  select * into v_source from public.orbit_accounts
    where id=p_source_account_id and owner_id=p_owner_id and currency_code='ETB' and status='active';
  if not found then raise exception 'active_owned_etb_source_required'; end if;
  select * into v_recipient from public.orbit_accounts
    where id=p_recipient_account_id and owner_id<>p_owner_id and currency_code='ETB' and status='active';
  if not found then raise exception 'active_external_etb_recipient_required'; end if;
  if v_source.account_class <> 'liability' or v_source.normal_balance <> 'credit' or v_source.account_type <> 'personal'
    or v_recipient.account_class <> 'liability' or v_recipient.normal_balance <> 'credit'
    or v_recipient.account_type not in ('personal','business') then raise exception 'ineligible_wallet_accounts'; end if;

  select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_balance
  from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id
  where l.account_id=v_source.id and e.status='posted';
  if v_balance < p_amount_minor then raise exception 'insufficient_available_etb_balance'; end if;

  select * into v_existing from public.orbit_transfer_quotes q
  where q.owner_id=p_owner_id and q.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.source_account_id <> p_source_account_id
      or v_existing.recipient_account_id <> p_recipient_account_id
      or v_existing.amount_minor <> p_amount_minor
      or v_existing.status <> 'issued' or v_existing.expires_at <= now() then
      raise exception 'quote_idempotency_conflict_or_expired';
    end if;
    return query select v_existing.id,v_existing.quote_fingerprint,v_existing.recipient_fingerprint,
      v_existing.currency_code,v_existing.amount_minor,v_existing.fee_minor,v_existing.expires_at;
    return;
  end if;

  v_recipient_fp := encode(digest(p_recipient_account_id::text || ':' || v_recipient.owner_id::text,'sha256'),'hex');
  v_quote_id := gen_random_uuid();
  v_quote_fp := encode(digest(
    v_quote_id::text || ':' || p_owner_id::text || ':' || p_source_account_id::text || ':' ||
    p_recipient_account_id::text || ':ETB:' || p_amount_minor::text || ':0:' ||
    v_recipient_fp || ':' || extract(epoch from v_exp)::bigint::text,
    'sha256'),'hex');

  insert into public.orbit_transfer_quotes(
    id,owner_id,source_account_id,recipient_account_id,currency_code,amount_minor,fee_minor,
    recipient_fingerprint,quote_fingerprint,idempotency_key,expires_at
  ) values (
    v_quote_id,p_owner_id,p_source_account_id,p_recipient_account_id,'ETB',p_amount_minor,0,
    v_recipient_fp,v_quote_fp,p_idempotency_key,v_exp
  );
  return query select v_quote_id,v_quote_fp,v_recipient_fp,'ETB'::text,p_amount_minor,0::bigint,v_exp;
end;
$function$;
revoke all on function public.orbit_issue_etb_peer_quote(uuid,uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.orbit_issue_etb_peer_quote(uuid,uuid,uuid,bigint,text) to service_role;
