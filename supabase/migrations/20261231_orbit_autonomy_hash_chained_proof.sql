create extension if not exists pgcrypto with schema extensions;

create table if not exists public.orbit_autonomy_proof_chain (
  seq bigint generated always as identity primary key,
  owner_id uuid not null,
  execution_id uuid,
  tx_id text not null unique,
  epoch_label text not null,
  action_type text not null,
  account_id uuid not null,
  currency_code text not null,
  amount_minor bigint not null check (amount_minor > 0),
  rail text not null,
  external_ref text not null,
  payload jsonb not null,
  prev_hash text not null,
  record_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists orbit_autonomy_proof_owner_seq_idx on public.orbit_autonomy_proof_chain(owner_id, seq);
alter table public.orbit_autonomy_proof_chain enable row level security;
drop policy if exists orbit_autonomy_proof_owner_read on public.orbit_autonomy_proof_chain;
create policy orbit_autonomy_proof_owner_read on public.orbit_autonomy_proof_chain for select to authenticated using (owner_id = auth.uid());
revoke insert, update, delete, truncate on public.orbit_autonomy_proof_chain from public, anon, authenticated;
grant select on public.orbit_autonomy_proof_chain to authenticated;

create or replace function public.orbit_append_autonomy_proof(
  p_owner_id uuid, p_execution_id uuid, p_tx_id text, p_epoch_label text,
  p_action_type text, p_account_id uuid, p_currency_code text,
  p_amount_minor bigint, p_rail text, p_external_ref text
) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_prev text; v_payload jsonb; v_hash text; v_row public.orbit_autonomy_proof_chain%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_owner_id is null or p_account_id is null or p_amount_minor is null or p_amount_minor <= 0
     or length(coalesce(p_tx_id,'')) < 4 or length(coalesce(p_epoch_label,'')) < 3
     or length(coalesce(p_action_type,'')) < 3 or length(coalesce(p_rail,'')) < 2
     or length(coalesce(p_external_ref,'')) < 3 then raise exception 'invalid_proof_payload'; end if;
  perform pg_advisory_xact_lock(hashtextextended('orbit_autonomy_proof_chain', 0));
  select * into v_row from public.orbit_autonomy_proof_chain where tx_id = p_tx_id;
  if found then
    if v_row.owner_id = p_owner_id and v_row.account_id = p_account_id
       and v_row.currency_code = upper(p_currency_code) and v_row.amount_minor = p_amount_minor
       and v_row.external_ref = p_external_ref then
      return jsonb_build_object('already_exists', true, 'seq', v_row.seq, 'tx_id', v_row.tx_id, 'record_hash', v_row.record_hash, 'prev_hash', v_row.prev_hash);
    end if;
    raise exception 'proof_tx_id_conflict';
  end if;
  select record_hash into v_prev from public.orbit_autonomy_proof_chain order by seq desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));
  v_payload := jsonb_build_object(
    'owner_id', p_owner_id, 'execution_id', p_execution_id, 'tx_id', p_tx_id,
    'epoch_label', p_epoch_label, 'action_type', p_action_type, 'account_id', p_account_id,
    'currency_code', upper(p_currency_code), 'amount_minor', p_amount_minor,
    'rail', p_rail, 'external_ref', p_external_ref, 'prev_hash', v_prev,
    'created_at', clock_timestamp()
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  insert into public.orbit_autonomy_proof_chain(
    owner_id, execution_id, tx_id, epoch_label, action_type, account_id,
    currency_code, amount_minor, rail, external_ref, payload, prev_hash, record_hash, created_at
  ) values (
    p_owner_id, p_execution_id, p_tx_id, p_epoch_label, p_action_type, p_account_id,
    upper(p_currency_code), p_amount_minor, p_rail, p_external_ref, v_payload, v_prev, v_hash,
    (v_payload->>'created_at')::timestamptz
  ) returning * into v_row;
  return jsonb_build_object('already_exists', false, 'seq', v_row.seq, 'tx_id', v_row.tx_id, 'record_hash', v_row.record_hash, 'prev_hash', v_row.prev_hash);
end;
$$;
revoke all on function public.orbit_append_autonomy_proof(uuid,uuid,text,text,text,uuid,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.orbit_append_autonomy_proof(uuid,uuid,text,text,text,uuid,text,bigint,text,text) to service_role;

create or replace view public.orbit_autonomy_proof_verification_v with (security_invoker = true) as
select p.seq, p.owner_id, p.tx_id, p.epoch_label, p.action_type, p.account_id, p.currency_code,
  p.amount_minor, p.rail, p.external_ref, p.prev_hash, p.record_hash,
  encode(extensions.digest(convert_to(p.payload::text, 'UTF8'), 'sha256'), 'hex') as recomputed_hash,
  lag(p.record_hash, 1, repeat('0',64)) over (order by p.seq) as expected_prev_hash,
  (p.record_hash = encode(extensions.digest(convert_to(p.payload::text, 'UTF8'), 'sha256'), 'hex')
   and p.prev_hash = lag(p.record_hash, 1, repeat('0',64)) over (order by p.seq)) as row_valid
from public.orbit_autonomy_proof_chain p;
grant select on public.orbit_autonomy_proof_verification_v to authenticated;

-- Scope the chain to each owner and partition verification accordingly.
create or replace function public.orbit_append_autonomy_proof(
  p_owner_id uuid, p_execution_id uuid, p_tx_id text, p_epoch_label text,
  p_action_type text, p_account_id uuid, p_currency_code text,
  p_amount_minor bigint, p_rail text, p_external_ref text
) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_prev text; v_payload jsonb; v_hash text; v_row public.orbit_autonomy_proof_chain%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_owner_id is null or p_account_id is null or p_amount_minor is null or p_amount_minor <= 0
     or length(coalesce(p_tx_id,'')) < 4 or length(coalesce(p_epoch_label,'')) < 3
     or length(coalesce(p_action_type,'')) < 3 or length(coalesce(p_rail,'')) < 2
     or length(coalesce(p_external_ref,'')) < 3 then raise exception 'invalid_proof_payload'; end if;
  perform pg_advisory_xact_lock(hashtextextended('orbit_autonomy_proof_chain:' || p_owner_id::text, 0));
  select * into v_row from public.orbit_autonomy_proof_chain where tx_id = p_tx_id;
  if found then
    if v_row.owner_id = p_owner_id and v_row.account_id = p_account_id
       and v_row.currency_code = upper(p_currency_code) and v_row.amount_minor = p_amount_minor
       and v_row.external_ref = p_external_ref then
      return jsonb_build_object('already_exists', true, 'seq', v_row.seq, 'tx_id', v_row.tx_id, 'record_hash', v_row.record_hash, 'prev_hash', v_row.prev_hash);
    end if;
    raise exception 'proof_tx_id_conflict';
  end if;
  select record_hash into v_prev from public.orbit_autonomy_proof_chain where owner_id = p_owner_id order by seq desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));
  v_payload := jsonb_build_object(
    'owner_id', p_owner_id, 'execution_id', p_execution_id, 'tx_id', p_tx_id,
    'epoch_label', p_epoch_label, 'action_type', p_action_type, 'account_id', p_account_id,
    'currency_code', upper(p_currency_code), 'amount_minor', p_amount_minor,
    'rail', p_rail, 'external_ref', p_external_ref, 'prev_hash', v_prev,
    'created_at', clock_timestamp()
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  insert into public.orbit_autonomy_proof_chain(owner_id,execution_id,tx_id,epoch_label,action_type,account_id,currency_code,amount_minor,rail,external_ref,payload,prev_hash,record_hash,created_at)
  values(p_owner_id,p_execution_id,p_tx_id,p_epoch_label,p_action_type,p_account_id,upper(p_currency_code),p_amount_minor,p_rail,p_external_ref,v_payload,v_prev,v_hash,(v_payload->>'created_at')::timestamptz)
  returning * into v_row;
  return jsonb_build_object('already_exists',false,'seq',v_row.seq,'tx_id',v_row.tx_id,'record_hash',v_row.record_hash,'prev_hash',v_row.prev_hash);
end;
$$;

create or replace view public.orbit_autonomy_proof_verification_v with (security_invoker = true) as
select p.seq,p.owner_id,p.tx_id,p.epoch_label,p.action_type,p.account_id,p.currency_code,p.amount_minor,p.rail,p.external_ref,p.prev_hash,p.record_hash,
 encode(extensions.digest(convert_to(p.payload::text,'UTF8'),'sha256'),'hex') as recomputed_hash,
 lag(p.record_hash,1,repeat('0',64)) over(partition by p.owner_id order by p.seq) as expected_prev_hash,
 (p.record_hash=encode(extensions.digest(convert_to(p.payload::text,'UTF8'),'sha256'),'hex')
  and p.prev_hash=lag(p.record_hash,1,repeat('0',64)) over(partition by p.owner_id order by p.seq)) as row_valid
from public.orbit_autonomy_proof_chain p;
