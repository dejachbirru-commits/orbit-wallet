-- Bind single-use X1 authorization consumption to the exact server-issued quote.
alter table public.orbit_x1_transfer_authorizations
  add column if not exists quote_id uuid references public.orbit_transfer_quotes(id) on delete restrict;

drop function if exists public.orbit_x1_consume_transfer_authorization(
  text,text,uuid,timestamptz,uuid,text,bigint,text,text,text,text,timestamptz
);
create or replace function public.orbit_x1_consume_transfer_authorization(
  p_nonce text, p_key_id text, p_subject_id uuid, p_expires_at timestamptz,
  p_source_account_id uuid, p_currency_code text, p_amount_minor bigint,
  p_quote_id uuid, p_quote_fingerprint text, p_idempotency_key text,
  p_recipient_fingerprint text, p_issued_at timestamptz
) returns uuid
language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare
  v_id uuid;
  v_quote public.orbit_transfer_quotes%rowtype;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if p_nonce is null or length(p_nonce) < 8 or p_key_id is null or p_subject_id is null
    or p_source_account_id is null or p_currency_code <> 'ETB' or p_amount_minor <= 0
    or p_quote_id is null or p_quote_fingerprint is null or p_idempotency_key is null
    or p_recipient_fingerprint is null or p_issued_at is null or p_expires_at <= now()
    then raise exception 'invalid_authorization_record'; end if;

  select * into v_quote
  from public.orbit_transfer_quotes
  where id=p_quote_id and owner_id=p_subject_id
  for update;
  if not found or v_quote.status <> 'issued' or v_quote.expires_at <= now()
    or v_quote.source_account_id <> p_source_account_id
    or v_quote.currency_code <> p_currency_code
    or v_quote.amount_minor <> p_amount_minor
    or v_quote.quote_fingerprint <> p_quote_fingerprint
    or v_quote.idempotency_key <> p_idempotency_key
    or v_quote.recipient_fingerprint <> p_recipient_fingerprint
    then raise exception 'quote_not_issued_expired_or_binding_mismatch'; end if;

  insert into public.orbit_x1_nonces(nonce,key_id,subject_id,expires_at)
  values(p_nonce,p_key_id,p_subject_id,p_expires_at);
  insert into public.orbit_x1_transfer_authorizations(
    nonce,owner_user_id,source_account_id,currency_code,amount_minor,quote_id,
    quote_fingerprint,idempotency_key,recipient_fingerprint,key_id,issued_at,expires_at
  ) values (
    p_nonce,p_subject_id,p_source_account_id,p_currency_code,p_amount_minor,p_quote_id,
    p_quote_fingerprint,p_idempotency_key,p_recipient_fingerprint,p_key_id,p_issued_at,p_expires_at
  ) returning id into v_id;

  update public.orbit_transfer_quotes set status='authorized'
  where id=p_quote_id and status='issued';
  if not found then raise exception 'quote_authorization_race'; end if;
  return v_id;
end;
$function$;
revoke all on function public.orbit_x1_consume_transfer_authorization(
  text,text,uuid,timestamptz,uuid,text,bigint,uuid,text,text,text,timestamptz
) from public,anon,authenticated;
grant execute on function public.orbit_x1_consume_transfer_authorization(
  text,text,uuid,timestamptz,uuid,text,bigint,uuid,text,text,text,timestamptz
) to service_role;
