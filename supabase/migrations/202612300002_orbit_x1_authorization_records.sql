-- Durable, single-use ORBIT-X1 transfer authorization records.
-- These records are authorization evidence only; they do not post ledger entries.
create table if not exists public.orbit_x1_transfer_authorizations (
  id uuid primary key default gen_random_uuid(),
  nonce text not null unique references public.orbit_x1_nonces(nonce),
  owner_user_id uuid not null,
  source_account_id uuid not null references public.orbit_accounts(id),
  currency_code text not null check (currency_code = 'ETB'),
  amount_minor bigint not null check (amount_minor > 0),
  quote_id text not null,
  quote_fingerprint text not null,
  idempotency_key text not null unique,
  recipient_fingerprint text not null,
  key_id text not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (expires_at > issued_at)
);
alter table public.orbit_x1_transfer_authorizations enable row level security;
revoke all on public.orbit_x1_transfer_authorizations from public, anon, authenticated;
grant all on public.orbit_x1_transfer_authorizations to service_role;

create or replace function public.orbit_x1_consume_transfer_authorization(
  p_nonce text, p_key_id text, p_subject_id uuid, p_expires_at timestamptz,
  p_source_account_id uuid, p_currency_code text, p_amount_minor bigint,
  p_quote_id text, p_quote_fingerprint text, p_idempotency_key text,
  p_recipient_fingerprint text, p_issued_at timestamptz
) returns uuid
language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare v_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_nonce is null or length(p_nonce) < 8 or p_key_id is null or p_subject_id is null
    or p_source_account_id is null or p_currency_code <> 'ETB' or p_amount_minor <= 0
    or p_quote_id is null or p_quote_fingerprint is null or p_idempotency_key is null
    or p_recipient_fingerprint is null or p_issued_at is null or p_expires_at <= now()
    then raise exception 'invalid_authorization_record'; end if;

  -- The nonce insert and authorization record are one transaction: a failure
  -- cannot leave a consumed nonce without its corresponding evidence record.
  insert into public.orbit_x1_nonces(nonce,key_id,subject_id,expires_at)
  values(p_nonce,p_key_id,p_subject_id,p_expires_at);
  insert into public.orbit_x1_transfer_authorizations(
    nonce,owner_user_id,source_account_id,currency_code,amount_minor,
    quote_id,quote_fingerprint,idempotency_key,recipient_fingerprint,
    key_id,issued_at,expires_at
  ) values (
    p_nonce,p_subject_id,p_source_account_id,p_currency_code,p_amount_minor,
    p_quote_id,p_quote_fingerprint,p_idempotency_key,p_recipient_fingerprint,
    p_key_id,p_issued_at,p_expires_at
  ) returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.orbit_x1_consume_transfer_authorization(text,text,uuid,timestamptz,uuid,text,bigint,text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.orbit_x1_consume_transfer_authorization(text,text,uuid,timestamptz,uuid,text,bigint,text,text,text,text,timestamptz) to service_role;
