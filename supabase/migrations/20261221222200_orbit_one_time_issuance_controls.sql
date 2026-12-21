-- One-time ORB initial issuance controls.
-- This enables a controlled request/approval workflow only. It does not enable minting.
create schema if not exists orbit_private;
revoke all on schema orbit_private from public, anon, authenticated;
grant usage on schema orbit_private to service_role;

create table if not exists public.orbit_issuance_control (
  control_key text primary key check (control_key = 'ORB_INITIAL_ISSUANCE'),
  workflow_enabled boolean not null default true,
  execution_enabled boolean not null default false,
  maximum_lifetime_issuance_units numeric(30,0) not null default 5000000000
    check (maximum_lifetime_issuance_units = 5000000000),
  one_time_executed boolean not null default false,
  required_independent_approvals integer not null default 2
    check (required_independent_approvals = 2),
  updated_at timestamptz not null default now()
);
insert into public.orbit_issuance_control(control_key, workflow_enabled, execution_enabled, maximum_lifetime_issuance_units, one_time_executed, required_independent_approvals)
values ('ORB_INITIAL_ISSUANCE', true, false, 5000000000, false, 2)
on conflict (control_key) do nothing;

create table if not exists public.orbit_issuance_requests (
  id uuid primary key default gen_random_uuid(),
  request_key text not null unique check (request_key = 'ORB_INITIAL_ISSUANCE'),
  currency_code text not null default 'ORB' references public.orbit_currency_registry(currency_code),
  requested_units numeric(30,0) not null check (requested_units > 0 and requested_units <= 5000000000),
  purpose text not null check (length(trim(purpose)) between 20 and 2000),
  legal_evidence_reference text,
  reserve_evidence_reference text,
  request_status text not null default 'pending'
    check (request_status in ('pending','approved','rejected','blocked','executed')),
  requested_by text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  executed_at timestamptz,
  constraint orbit_initial_issuance_single_execution check (
    (request_status <> 'executed' and executed_at is null) or
    (request_status = 'executed' and executed_at is not null)
  )
);

create table if not exists public.orbit_issuance_approvals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.orbit_issuance_requests(id),
  approver_id text not null,
  decision text not null check (decision in ('approve','reject')),
  legal_approval_reference text,
  reserve_verification_reference text,
  notes text,
  created_at timestamptz not null default now(),
  unique (request_id, approver_id)
);

create table if not exists public.orbit_issuance_audit (
  id bigint generated always as identity primary key,
  request_id uuid references public.orbit_issuance_requests(id),
  event_type text not null check (event_type in ('workflow_enabled','request_submitted','approval_recorded','request_blocked','issuance_executed')),
  actor_id text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.orbit_issuance_control enable row level security;
alter table public.orbit_issuance_requests enable row level security;
alter table public.orbit_issuance_approvals enable row level security;
alter table public.orbit_issuance_audit enable row level security;
revoke all on public.orbit_issuance_control, public.orbit_issuance_requests, public.orbit_issuance_approvals, public.orbit_issuance_audit from public, anon, authenticated;
grant all on public.orbit_issuance_control, public.orbit_issuance_requests, public.orbit_issuance_approvals, public.orbit_issuance_audit to service_role;
grant usage, select on sequence public.orbit_issuance_audit_id_seq to service_role;

create or replace function orbit_private.submit_orb_initial_issuance_request(
  p_requested_units numeric,
  p_purpose text,
  p_requested_by text,
  p_legal_evidence_reference text default null,
  p_reserve_evidence_reference text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_cap numeric(30,0);
  v_circulating numeric(30,0);
  v_workflow_enabled boolean;
begin
  if p_requested_units is null or p_requested_units <= 0 then
    raise exception 'Requested ORB units must be positive';
  end if;
  if length(trim(coalesce(p_purpose,''))) < 20 then
    raise exception 'A substantive issuance purpose is required';
  end if;
  if length(trim(coalesce(p_requested_by,''))) = 0 then
    raise exception 'Requesting authority must be identified';
  end if;

  select workflow_enabled into v_workflow_enabled
    from public.orbit_issuance_control
   where control_key = 'ORB_INITIAL_ISSUANCE'
   for update;
  if not coalesce(v_workflow_enabled,false) then
    raise exception 'Initial ORB issuance request workflow is disabled';
  end if;

  select max_supply_units, circulating_supply_units
    into v_cap, v_circulating
    from public.orbit_currency_registry
   where currency_code = 'ORB'
   for update;
  if not found then raise exception 'ORB currency registry is missing'; end if;
  if p_requested_units > v_cap - v_circulating then
    raise exception 'Request exceeds remaining ORB maximum supply';
  end if;

  insert into public.orbit_issuance_requests(
    request_key, requested_units, purpose, requested_by,
    legal_evidence_reference, reserve_evidence_reference
  ) values (
    'ORB_INITIAL_ISSUANCE', p_requested_units, p_purpose, p_requested_by,
    nullif(trim(p_legal_evidence_reference),''), nullif(trim(p_reserve_evidence_reference),'')
  ) returning id into v_id;

  insert into public.orbit_issuance_audit(request_id,event_type,actor_id,event_data)
  values (v_id,'request_submitted',p_requested_by,jsonb_build_object(
    'requested_units',p_requested_units,'maximum_supply_units',v_cap,
    'legal_evidence_attached',nullif(trim(p_legal_evidence_reference),'') is not null,
    'reserve_evidence_attached',nullif(trim(p_reserve_evidence_reference),'') is not null
  ));
  return v_id;
end;
$$;

revoke all on function orbit_private.submit_orb_initial_issuance_request(numeric,text,text,text,text) from public, anon, authenticated;
grant execute on function orbit_private.submit_orb_initial_issuance_request(numeric,text,text,text,text) to service_role;

comment on table public.orbit_issuance_control is
'Server-only one-time ORB issuance workflow controls. Workflow is enabled; execution remains disabled until all safeguards and approvals pass.';
comment on table public.orbit_issuance_requests is
'At most one lifetime initial ORB issuance request. Requesting does not mint currency or credit balances.';
comment on table public.orbit_issuance_approvals is
'Server-only independent approval records. Distinct approver IDs are enforced per request.';
comment on table public.orbit_issuance_audit is
'Server-only audit trail for one-time ORB issuance workflow events.';
