-- Durable distributed execution coordination.
-- Service-role only. The application adapter must call these RPCs; no client
-- role may claim leases or append execution events.
create table if not exists public.orbit_execution_coordinations (
  execution_id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete restrict,
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 128),
  state text not null default 'created' check (state in (
    'created','quoted','authorized','submitting','submitted_pending_verification',
    'unknown','proof_pending','settled','failed','cancelled'
  )),
  lease_owner text,
  lease_until timestamptz,
  fencing_token bigint not null default 0 check (fencing_token >= 0),
  version bigint not null default 0 check (version >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orbit_execution_lease_expiry
  on public.orbit_execution_coordinations(lease_until) where lease_until is not null;
alter table public.orbit_execution_coordinations enable row level security;
revoke all on public.orbit_execution_coordinations from anon, authenticated;

create table if not exists public.orbit_execution_events (
  event_sequence bigint generated always as identity primary key,
  execution_id uuid not null references public.orbit_execution_coordinations(execution_id) on delete restrict,
  event_id text not null check (char_length(event_id) between 8 and 160),
  worker_id text not null check (char_length(worker_id) between 1 and 120),
  fencing_token bigint not null,
  expected_state text not null,
  next_state text not null,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  unique(execution_id,event_id)
);
create index if not exists orbit_execution_events_order
  on public.orbit_execution_events(execution_id,event_sequence);
alter table public.orbit_execution_events enable row level security;
revoke all on public.orbit_execution_events from anon, authenticated;

create or replace function public.orbit_claim_execution_lease(
  p_execution_id uuid, p_worker_id text, p_lease_ms integer
) returns table(acquired boolean, fencing_token bigint, lease_until timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.orbit_execution_coordinations%rowtype;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_worker_id is null or length(p_worker_id) not between 1 and 120 or p_lease_ms not between 1000 and 120000 then
    raise exception 'lease_arguments_invalid';
  end if;
  update public.orbit_execution_coordinations
    set lease_owner=p_worker_id, lease_until=clock_timestamp() + make_interval(secs => p_lease_ms / 1000.0),
        fencing_token=fencing_token+1, updated_at=clock_timestamp()
    where execution_id=p_execution_id
      and state not in ('settled','failed','cancelled')
      and (lease_until is null or lease_until <= clock_timestamp())
    returning * into v_row;
  if not found then
    return query select false, null::bigint, null::timestamptz;
  else
    return query select true, v_row.fencing_token, v_row.lease_until;
  end if;
end $$;

create or replace function public.orbit_append_execution_event(
  p_execution_id uuid, p_worker_id text, p_fencing_token bigint,
  p_expected_state text, p_next_state text, p_event_id text, p_payload jsonb default '{}'::jsonb
) returns table(committed boolean, event_sequence bigint, reason text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.orbit_execution_coordinations%rowtype; v_seq bigint;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required'; end if;
  if p_event_id is null or length(p_event_id) not between 8 and 160 then raise exception 'event_id_invalid'; end if;
  if not (
    (p_expected_state='created' and p_next_state in ('quoted','cancelled')) or
    (p_expected_state='quoted' and p_next_state in ('authorized','cancelled')) or
    (p_expected_state='authorized' and p_next_state in ('submitting','cancelled')) or
    (p_expected_state='submitting' and p_next_state in ('submitted_pending_verification','unknown','failed')) or
    (p_expected_state='unknown' and p_next_state in ('submitted_pending_verification','failed')) or
    (p_expected_state='submitted_pending_verification' and p_next_state in ('proof_pending','failed')) or
    (p_expected_state='proof_pending' and p_next_state in ('settled','failed'))
  ) then raise exception 'execution_state_transition_invalid'; end if;

  select * into v_row from public.orbit_execution_coordinations
   where execution_id=p_execution_id for update;
  if not found then return query select false,null::bigint,'execution_not_found'; return; end if;
  if v_row.lease_owner <> p_worker_id or v_row.fencing_token <> p_fencing_token or v_row.lease_until <= clock_timestamp() then
    return query select false,null::bigint,'lease_fence_rejected'; return;
  end if;
  if v_row.state <> p_expected_state then
    return query select false,null::bigint,'expected_state_mismatch'; return;
  end if;
  insert into public.orbit_execution_events(execution_id,event_id,worker_id,fencing_token,expected_state,next_state,payload)
    values(p_execution_id,p_event_id,p_worker_id,p_fencing_token,p_expected_state,p_next_state,coalesce(p_payload,'{}'::jsonb))
    returning event_sequence into v_seq;
  update public.orbit_execution_coordinations
    set state=p_next_state,version=version+1,updated_at=clock_timestamp()
    where execution_id=p_execution_id;
  return query select true,v_seq,null::text;
exception when unique_violation then
  return query select false,null::bigint,'duplicate_event';
end $$;

revoke all on function public.orbit_claim_execution_lease(uuid,text,integer) from public, anon, authenticated;
revoke all on function public.orbit_append_execution_event(uuid,text,bigint,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.orbit_claim_execution_lease(uuid,text,integer) to service_role;
grant execute on function public.orbit_append_execution_event(uuid,text,bigint,text,text,text,jsonb) to service_role;
comment on table public.orbit_execution_coordinations is 'Durable execution state and lease fencing; not a balance or settlement record.';
comment on table public.orbit_execution_events is 'Append-only, idempotent execution transition journal.';
