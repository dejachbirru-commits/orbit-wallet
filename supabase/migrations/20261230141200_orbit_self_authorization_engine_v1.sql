create table if not exists public.orbit_self_authorization_events (
  id uuid primary key default gen_random_uuid(),
  authorization_id uuid not null unique references public.orbit_x1_transfer_authorizations(id),
  owner_user_id uuid not null,
  source_account_id uuid not null references public.orbit_accounts(id),
  recipient_account_id uuid not null references public.orbit_accounts(id),
  currency_code text not null check (currency_code = 'ETB'),
  amount_minor bigint not null check (amount_minor > 0),
  decision text not null check (decision in ('authorized','executed')),
  policy_version text not null default 'ORBIT-SELF-AUTH-1',
  checks jsonb not null default '{}'::jsonb,
  ledger_entry_id uuid references public.orbit_journal_entries(id),
  created_at timestamptz not null default now(),
  executed_at timestamptz
);
alter table public.orbit_self_authorization_events enable row level security;
revoke all on public.orbit_self_authorization_events from anon, authenticated;
grant select, insert, update on public.orbit_self_authorization_events to service_role;

create or replace function public.orbit_execute_authorized_etb_transfer(p_authorization_id uuid)
returns uuid language plpgsql security definer set search_path to 'pg_catalog','public'
as $function$
declare
 v_auth public.orbit_x1_transfer_authorizations%rowtype;
 v_quote public.orbit_transfer_quotes%rowtype;
 v_sender public.orbit_accounts%rowtype;
 v_recipient public.orbit_accounts%rowtype;
 v_balance numeric:=0;
 v_entry_id uuid;
 v_reference text;
 v_existing public.orbit_journal_entries%rowtype;
begin
 if current_setting('request.jwt.claim.role',true)<>'service_role' then raise exception 'service_role_required'; end if;
 if p_authorization_id is null then raise exception 'authorization_id_required'; end if;
 select * into v_auth from public.orbit_x1_transfer_authorizations where id=p_authorization_id for update;
 if not found then raise exception 'authorization_not_found'; end if;
 if v_auth.status='consumed' and v_auth.ledger_entry_id is not null then return v_auth.ledger_entry_id; end if;
 if v_auth.status<>'authorized' or v_auth.expires_at<=now() then raise exception 'authorization_expired_or_already_used'; end if;
 select * into v_quote from public.orbit_transfer_quotes where id=v_auth.quote_id and owner_id=v_auth.owner_user_id for update;
 if not found or v_quote.status<>'authorized' or v_quote.expires_at<=now()
  or v_quote.source_account_id<>v_auth.source_account_id or v_quote.currency_code<>v_auth.currency_code
  or v_quote.amount_minor<>v_auth.amount_minor or v_quote.quote_fingerprint<>v_auth.quote_fingerprint
  or v_quote.idempotency_key<>v_auth.idempotency_key or v_quote.recipient_fingerprint<>v_auth.recipient_fingerprint
  then raise exception 'authorized_quote_missing_or_mismatched'; end if;
 perform a.id from public.orbit_accounts a where a.id in(v_quote.source_account_id,v_quote.recipient_account_id) order by a.id for update;
 select * into v_sender from public.orbit_accounts where id=v_quote.source_account_id and owner_id=v_auth.owner_user_id and currency_code='ETB' and status='active';
 if not found then raise exception 'active_owned_etb_source_required'; end if;
 select * into v_recipient from public.orbit_accounts where id=v_quote.recipient_account_id and owner_id<>v_auth.owner_user_id and currency_code='ETB' and status='active';
 if not found then raise exception 'active_external_etb_recipient_required'; end if;
 select coalesce(sum(l.credit_minor-l.debit_minor),0) into v_balance from public.orbit_ledger_lines l join public.orbit_journal_entries e on e.id=l.entry_id where l.account_id=v_sender.id and e.status='posted';
 if v_balance<v_quote.amount_minor+v_quote.fee_minor then raise exception 'insufficient_available_etb_balance'; end if;
 if v_quote.fee_minor<>0 then raise exception 'fee_account_not_configured'; end if;
 v_reference:='ETB-X1:'||v_auth.idempotency_key;
 select * into v_existing from public.orbit_journal_entries where owner_id=v_auth.owner_user_id and reference=v_reference;
 if found then raise exception 'journal_reference_exists_without_consumed_authorization'; end if;
 insert into public.orbit_self_authorization_events(authorization_id,owner_user_id,source_account_id,recipient_account_id,currency_code,amount_minor,decision,checks)
 values(v_auth.id,v_auth.owner_user_id,v_sender.id,v_recipient.id,'ETB',v_quote.amount_minor,'authorized',
 jsonb_build_object('owner_authenticated',true,'signed_single_use_intent',true,'quote_binding_valid',true,
 'source_account_owned_and_active',true,'recipient_active_and_distinct_owner',true,'available_balance_sufficient',true,
 'fee_policy_valid',true,'replay_protected',true));
 insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status)
 values(v_auth.owner_user_id,v_reference,'Autonomously authorized ORBIT-X1 ETB peer transfer','ETB','draft') returning id into v_entry_id;
 insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo) values
 (v_entry_id,v_sender.id,v_quote.amount_minor+v_quote.fee_minor,0,'Self-authorized ETB transfer sent'),
 (v_entry_id,v_recipient.id,0,v_quote.amount_minor,'Self-authorized ETB transfer received');
 update public.orbit_journal_entries set status='posted',posted_at=now() where id=v_entry_id and owner_id=v_auth.owner_user_id and status='draft';
 if not found then raise exception 'etb_transfer_posting_failed'; end if;
 update public.orbit_x1_transfer_authorizations set status='consumed',consumed_at=now(),ledger_entry_id=v_entry_id where id=v_auth.id and status='authorized';
 if not found then raise exception 'authorization_consumption_race'; end if;
 update public.orbit_transfer_quotes set status='consumed' where id=v_quote.id and status='authorized';
 if not found then raise exception 'quote_consumption_race'; end if;
 update public.orbit_self_authorization_events set decision='executed',ledger_entry_id=v_entry_id,executed_at=now() where authorization_id=v_auth.id;
 return v_entry_id;
end;
$function$;
revoke all on function public.orbit_execute_authorized_etb_transfer(uuid) from public, anon, authenticated;
grant execute on function public.orbit_execute_authorized_etb_transfer(uuid) to service_role;
