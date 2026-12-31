alter table public.orbit_wallet_bucket_state add column if not exists reserved_minor bigint not null default 0 check (reserved_minor >= 0);
create table if not exists public.orbit_spendable_payment_intents (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 account_id uuid not null references public.orbit_accounts(id) on delete restrict, idempotency_key text not null,
 tx_id text not null unique, currency_code text not null, channel text not null check(channel in ('PHONE','TELEGRAM')),
 recipient_norm text not null, amount_minor bigint not null check(amount_minor>0), spendable_before_minor bigint not null,
 available_after_reservation_minor bigint not null,
 status text not null check(status in ('DRY_RUN_HELD','DISPATCHED','SETTLED_VERIFIED','COMPENSATED_FAILED','REVERSED')),
 external_ref text not null, request_hash text not null, receipt_hash text not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id,idempotency_key)
);
create index if not exists orbit_spendable_payment_owner_created_idx on public.orbit_spendable_payment_intents(owner_id,created_at desc);
alter table public.orbit_spendable_payment_intents enable row level security;
drop policy if exists orbit_spendable_payment_owner_read on public.orbit_spendable_payment_intents;
create policy orbit_spendable_payment_owner_read on public.orbit_spendable_payment_intents for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.orbit_spendable_payment_intents from public,anon,authenticated;
grant select on public.orbit_spendable_payment_intents to authenticated;
create table if not exists public.orbit_spendable_payment_transitions (
 id bigint generated always as identity primary key, owner_id uuid not null references auth.users(id) on delete restrict,
 payment_id uuid not null references public.orbit_spendable_payment_intents(id) on delete restrict,
 from_status text not null, to_status text not null, external_ref text not null, evidence_hash text not null,
 prev_hash text not null, transition_hash text not null, created_at timestamptz not null default now()
);
create index if not exists orbit_spendable_payment_transitions_payment_idx on public.orbit_spendable_payment_transitions(payment_id,id);
alter table public.orbit_spendable_payment_transitions enable row level security;
drop policy if exists orbit_spendable_payment_transition_owner_read on public.orbit_spendable_payment_transitions;
create policy orbit_spendable_payment_transition_owner_read on public.orbit_spendable_payment_transitions for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.orbit_spendable_payment_transitions from public,anon,authenticated;
grant select on public.orbit_spendable_payment_transitions to authenticated;
CREATE OR REPLACE FUNCTION public.orbit_create_spendable_payment_intent(p_owner_id uuid, p_account_id uuid, p_idempotency_key text, p_channel text, p_recipient_norm text, p_amount_minor bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_account public.orbit_accounts%rowtype; v_bucket public.orbit_wallet_bucket_state%rowtype;
v_link public.orbit_wallet_links%rowtype; v_existing public.orbit_spendable_payment_intents%rowtype;
v_available bigint; v_tx text; v_ref text; v_req_hash text; v_receipt_hash text; v_prev_hash text; v_payload jsonb; v_id uuid;
begin
if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
if p_owner_id is null or p_account_id is null then raise exception 'owner_and_account_required'; end if;
if p_idempotency_key is null or length(p_idempotency_key)<16 or length(p_idempotency_key)>128 then raise exception 'invalid_idempotency_key'; end if;
if p_channel not in ('PHONE','TELEGRAM') then raise exception 'unsupported_channel'; end if;
if p_amount_minor is null or p_amount_minor<=0 then raise exception 'amount_must_be_positive'; end if;
if p_recipient_norm is null or length(p_recipient_norm)<3 or length(p_recipient_norm)>64 then raise exception 'invalid_recipient'; end if;
if p_channel='PHONE' and p_recipient_norm !~ '^\+251[79][0-9]{8}$' then raise exception 'invalid_phone_recipient'; end if;
if p_channel='TELEGRAM' and p_recipient_norm !~ '^[1-9][0-9]{0,19}$' then raise exception 'invalid_telegram_recipient'; end if;
select * into v_account from public.orbit_accounts where id=p_account_id and owner_id=p_owner_id and status='active' for update;
if not found then raise exception 'active_owned_account_required'; end if;
select * into v_link from public.orbit_wallet_links where owner_id=p_owner_id and account_id=p_account_id and status='VERIFIED' and phone_verified_at is not null and telegram_verified_at is not null for update;
if not found then raise exception 'verified_owner_phone_and_telegram_link_required'; end if;
select * into v_bucket from public.orbit_wallet_bucket_state where account_id=p_account_id and owner_id=p_owner_id for update;
if not found then raise exception 'spendable_bucket_not_initialized'; end if;
v_req_hash:=encode(digest(convert_to(jsonb_build_object('account_id',p_account_id,'channel',p_channel,'recipient_norm',p_recipient_norm,'amount_minor',p_amount_minor,'currency_code',v_account.currency_code)::text,'UTF8'),'sha256'),'hex');
select * into v_existing from public.orbit_spendable_payment_intents where owner_id=p_owner_id and idempotency_key=p_idempotency_key;
if found then
 if v_existing.request_hash<>v_req_hash then raise exception 'idempotency_conflict'; end if;
 return jsonb_build_object('ok',true,'replay',true,'payment',to_jsonb(v_existing),'external_settlement',false,'balance_debited',false);
end if;
v_available:=v_bucket.spendable_verified_minor-v_bucket.reserved_minor;
if v_available<p_amount_minor then raise exception 'insufficient_available_spendable'; end if;
v_tx:='ORBIT-PAY-'||replace(gen_random_uuid()::text,'-',''); v_ref:='HOLD-'||p_idempotency_key;
v_payload:=jsonb_build_object('owner_id',p_owner_id,'account_id',p_account_id,'tx_id',v_tx,'idempotency_key',p_idempotency_key,'currency',v_account.currency_code,'channel',p_channel,'recipient_norm',p_recipient_norm,'amount_minor',p_amount_minor,'spendable_before_minor',v_bucket.spendable_verified_minor,'available_after_reservation_minor',v_available-p_amount_minor,'status','DRY_RUN_HELD');
v_receipt_hash:=encode(digest(convert_to(v_payload::text,'UTF8'),'sha256'),'hex');
insert into public.orbit_spendable_payment_intents(owner_id,account_id,idempotency_key,tx_id,currency_code,channel,recipient_norm,amount_minor,spendable_before_minor,available_after_reservation_minor,status,external_ref,request_hash,receipt_hash)
values(p_owner_id,p_account_id,p_idempotency_key,v_tx,v_account.currency_code,p_channel,p_recipient_norm,p_amount_minor,v_bucket.spendable_verified_minor,v_available-p_amount_minor,'DRY_RUN_HELD',v_ref,v_req_hash,v_receipt_hash) returning id into v_id;
update public.orbit_wallet_bucket_state set reserved_minor=reserved_minor+p_amount_minor,version=version+1,updated_at=now() where account_id=p_account_id and owner_id=p_owner_id;
perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text,0));
select coalesce((select transition_hash from public.orbit_spendable_payment_transitions where owner_id=p_owner_id order by id desc limit 1),repeat('0',64)) into v_prev_hash;
insert into public.orbit_spendable_payment_transitions(owner_id,payment_id,from_status,to_status,external_ref,evidence_hash,prev_hash,transition_hash)
values(p_owner_id,v_id,'RESERVED','DRY_RUN_HELD',v_ref,v_receipt_hash,v_prev_hash,encode(digest(convert_to(v_prev_hash||v_receipt_hash||'RESERVED>DRY_RUN_HELD'||v_ref,'UTF8'),'sha256'),'hex'));
return jsonb_build_object('ok',true,'replay',false,'payment_id',v_id,'tx_id',v_tx,'status','DRY_RUN_HELD','currency',v_account.currency_code,'amount_minor',p_amount_minor,'spendable_before_minor',v_bucket.spendable_verified_minor,'available_after_reservation_minor',v_available-p_amount_minor,'reserved_total_minor',v_bucket.reserved_minor+p_amount_minor,'external_ref',v_ref,'receipt_hash',v_receipt_hash,'balance_debited',false,'external_settlement',false,'message','Payment intent held; spendable amount is reserved, but no ledger debit or external transfer has occurred.');
end; $function$


CREATE OR REPLACE FUNCTION public.orbit_release_spendable_payment_intent(p_owner_id uuid, p_idempotency_key text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_payment public.orbit_spendable_payment_intents%rowtype; v_bucket public.orbit_wallet_bucket_state%rowtype; v_prev text; v_evidence text;
begin
if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
select * into v_payment from public.orbit_spendable_payment_intents where owner_id=p_owner_id and idempotency_key=p_idempotency_key for update;
if not found then raise exception 'payment_not_found'; end if;
if v_payment.status='REVERSED' then return jsonb_build_object('ok',true,'replay',true,'status','REVERSED','payment_id',v_payment.id); end if;
if v_payment.status<>'DRY_RUN_HELD' then raise exception 'only_dry_run_hold_can_be_released'; end if;
select * into v_bucket from public.orbit_wallet_bucket_state where owner_id=p_owner_id and account_id=v_payment.account_id for update;
if not found or v_bucket.reserved_minor<v_payment.amount_minor then raise exception 'reservation_reconciliation_failed'; end if;
update public.orbit_wallet_bucket_state set reserved_minor=reserved_minor-v_payment.amount_minor,version=version+1,updated_at=now() where account_id=v_payment.account_id and owner_id=p_owner_id;
update public.orbit_spendable_payment_intents set status='REVERSED',external_ref='RELEASE-'||p_idempotency_key,updated_at=now() where id=v_payment.id;
v_evidence:=encode(digest(convert_to(coalesce(p_reason,'owner_cancelled'),'UTF8'),'sha256'),'hex');
perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text,0));
select coalesce((select transition_hash from public.orbit_spendable_payment_transitions where owner_id=p_owner_id order by id desc limit 1),repeat('0',64)) into v_prev;
insert into public.orbit_spendable_payment_transitions(owner_id,payment_id,from_status,to_status,external_ref,evidence_hash,prev_hash,transition_hash)
values(p_owner_id,v_payment.id,'DRY_RUN_HELD','REVERSED','RELEASE-'||p_idempotency_key,v_evidence,v_prev,encode(digest(convert_to(v_prev||v_evidence||'DRY_RUN_HELD>REVERSED'||'RELEASE-'||p_idempotency_key,'UTF8'),'sha256'),'hex'));
return jsonb_build_object('ok',true,'replay',false,'status','REVERSED','payment_id',v_payment.id,'balance_debited',false,'external_settlement',false);
end; $function$

revoke all on function public.orbit_create_spendable_payment_intent(uuid,uuid,text,text,text,bigint) from public,anon,authenticated;
revoke all on function public.orbit_release_spendable_payment_intent(uuid,text,text) from public,anon,authenticated;
grant execute on function public.orbit_create_spendable_payment_intent(uuid,uuid,text,text,text,bigint) to service_role;
grant execute on function public.orbit_release_spendable_payment_intent(uuid,text,text) to service_role;
create or replace view public.orbit_wallet_bucket_reconciliation_v with (security_invoker=true) as
select a.id as account_id,a.owner_id,a.currency_code,a.status as account_status,
 coalesce(sum(l.credit_minor-l.debit_minor),0::numeric) as posted_ledger_balance_minor,
 coalesce(max(s.spendable_verified_minor),0::bigint)::numeric as spendable_verified_minor,
 coalesce(sum(l.credit_minor-l.debit_minor),0::numeric)-coalesce(max(s.spendable_verified_minor),0::bigint)::numeric as posted_settled_remaining_minor,
 coalesce(max(s.version),0::bigint) as bucket_version,
 coalesce(max(s.reserved_minor),0::bigint)::numeric as reserved_spendable_minor,
 coalesce(max(s.spendable_verified_minor-s.reserved_minor),0::bigint)::numeric as available_spendable_minor
from public.orbit_accounts a
left join public.orbit_journal_entries j on j.owner_id=a.owner_id and j.currency_code=a.currency_code and j.status='posted'
left join public.orbit_ledger_lines l on l.entry_id=j.id and l.account_id=a.id
left join public.orbit_wallet_bucket_state s on s.account_id=a.id
group by a.id,a.owner_id,a.currency_code,a.status;