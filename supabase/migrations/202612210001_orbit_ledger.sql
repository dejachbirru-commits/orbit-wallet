-- ORBIT multi-user treasury foundation (Supabase / PostgreSQL)
-- Apply with: supabase db push
-- This migration creates a secure schema foundation; it does not create funds or prove reserves.

create extension if not exists pgcrypto;
create schema if not exists private;

create table if not exists public.orbit_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create type public.orbit_role as enum ('owner','finance_manager','project_manager','auditor');
create table if not exists public.orbit_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.orbit_role not null default 'auditor',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.orbit_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  budget_usd numeric(24,8) not null default 0 check (budget_usd >= 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create type public.orbit_entry_direction as enum ('credit','debit');
create table if not exists public.orbit_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.orbit_projects(id),
  direction public.orbit_entry_direction not null,
  amount numeric(30,10) not null check (amount > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3,8}$'),
  usd_rate numeric(24,10) not null check (usd_rate > 0),
  description text not null,
  reference text,
  created_by uuid not null references auth.users(id),
  approved_by uuid references auth.users(id),
  approval_status text not null default 'pending' check(approval_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  constraint no_self_approval check (approved_by is null or approved_by <> created_by)
);

create table if not exists public.orbit_entry_approvals (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.orbit_ledger_entries(id) on delete restrict,
  approver_id uuid not null references auth.users(id),
  decision text not null check (decision in ('approved','rejected')),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique(entry_id, approver_id)
);

create table if not exists public.orbit_reconciliations (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  opening_usd numeric(30,10) not null,
  credits_usd numeric(30,10) not null,
  debits_usd numeric(30,10) not null,
  closing_usd numeric(30,10) not null,
  entry_count integer not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check(period_end >= period_start),
  check(closing_usd = opening_usd + credits_usd - debits_usd)
);

-- Reserve evidence is recorded, reviewed and approved; it is not proof of custody by itself.
create table if not exists public.orbit_reserve_attestations (
  id uuid primary key default gen_random_uuid(),
  asset_code text not null check(asset_code = 'ORB'),
  reserve_currency text not null check(reserve_currency in ('USD','ETB','EUR','GBP','AED')),
  reserve_amount numeric(30,10) not null check(reserve_amount > 0),
  evidence_reference text not null,
  evidence_sha256 text not null check(evidence_sha256 ~ '^[a-f0-9]{64}$'),
  submitted_by uuid not null references auth.users(id),
  approved_by uuid references auth.users(id),
  status text not null default 'pending' check(status in ('pending','approved','rejected','revoked')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  check(approved_by is null or approved_by <> submitted_by)
);

create table if not exists public.orbit_currency_supply (
  asset_code text primary key check(asset_code = 'ORB'),
  total_issued numeric(30,10) not null default 0 check(total_issued >= 0),
  updated_at timestamptz not null default now()
);
insert into public.orbit_currency_supply(asset_code) values ('ORB') on conflict do nothing;

create table if not exists public.orbit_currency_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check(event_type in ('mint','burn')),
  amount numeric(30,10) not null check(amount > 0),
  reserve_attestation_id uuid references public.orbit_reserve_attestations(id),
  reason text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.orbit_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function private.orbit_has_role(allowed public.orbit_role[])
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select exists(select 1 from public.orbit_memberships m
    where m.user_id = auth.uid() and m.active and m.role = any(allowed));
$$;

create or replace function private.orbit_audit()
returns trigger language plpgsql security definer set search_path = public, auth
as $$
begin
  insert into public.orbit_audit_log(actor_id,action,entity_type,entity_id,details)
  if tg_op = 'INSERT' then
    insert into public.orbit_audit_log(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),tg_op,tg_table_name,new.id::text,jsonb_build_object('new',to_jsonb(new)));
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.orbit_audit_log(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),tg_op,tg_table_name,new.id::text,jsonb_build_object('new',to_jsonb(new),'old',to_jsonb(old)));
    return new;
  else
    insert into public.orbit_audit_log(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),tg_op,tg_table_name,old.id::text,jsonb_build_object('old',to_jsonb(old)));
    return old;
  end if;
end;
$$;

create or replace function public.orbit_reconcile(p_start date,p_end date,p_opening numeric)
returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare c numeric; d numeric; n integer; rid uuid;
begin
  if not private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]) then
    raise exception 'Not authorized';
  end if;
  if p_end < p_start then raise exception 'Invalid period'; end if;
  select coalesce(sum(amount*usd_rate) filter(where direction='credit'),0),
         coalesce(sum(amount*usd_rate) filter(where direction='debit'),0),count(*)
    into c,d,n from public.orbit_ledger_entries
    where created_at >= p_start::timestamptz
      and created_at < (p_end + 1)::timestamptz
      and approval_status='approved';
  insert into public.orbit_reconciliations(period_start,period_end,opening_usd,credits_usd,debits_usd,closing_usd,entry_count,created_by)
  values(p_start,p_end,p_opening,c,d,p_opening+c-d,n,auth.uid()) returning id into rid;
  return rid;
end;
$$;

-- Mint only against approved reserve attestations. A second owner must approve the reserve.
-- Approval must be recorded by a different finance user; pending entries are excluded from reconciliation.
create or replace function public.orbit_approve_entry(p_entry uuid,p_decision text,p_note text default '')
returns void language plpgsql security definer set search_path = public, auth
as $
declare e public.orbit_ledger_entries%rowtype;
begin
  if not private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]) then raise exception 'Finance role required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into e from public.orbit_ledger_entries where id=p_entry for update;
  if not found then raise exception 'Ledger entry not found'; end if;
  if e.created_by=auth.uid() then raise exception 'Independent approval required'; end if;
  if e.approval_status <> 'pending' then raise exception 'Entry already decided'; end if;
  insert into public.orbit_entry_approvals(entry_id,approver_id,decision,note)
    values(p_entry,auth.uid(),p_decision,coalesce(p_note,''));
  update public.orbit_ledger_entries set approval_status=p_decision,approved_by=auth.uid() where id=p_entry;
end;
$;

-- Only an owner distinct from the submitter may approve/reject reserve evidence.
create or replace function public.orbit_approve_reserve(p_attestation uuid,p_decision text)
returns void language plpgsql security definer set search_path = public, auth
as $
declare a public.orbit_reserve_attestations%rowtype;
begin
  if not private.orbit_has_role(array['owner']::public.orbit_role[]) then raise exception 'Owner role required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into a from public.orbit_reserve_attestations where id=p_attestation for update;
  if not found then raise exception 'Reserve attestation not found'; end if;
  if a.submitted_by=auth.uid() then raise exception 'Independent reserve approver required'; end if;
  if a.status <> 'pending' then raise exception 'Reserve evidence already decided'; end if;
  update public.orbit_reserve_attestations set status=p_decision,approved_by=auth.uid(),approved_at=now()
    where id=p_attestation;
end;
$;

create or replace function public.orbit_mint(p_amount numeric,p_attestation uuid,p_reason text)
returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare att public.orbit_reserve_attestations%rowtype; issued numeric; reserve_total numeric; eid uuid;
begin
  if not private.orbit_has_role(array['owner']::public.orbit_role[]) then raise exception 'Owner role required'; end if;
  select * into att from public.orbit_reserve_attestations where id=p_attestation and status='approved' for update;
  if not found then raise exception 'Approved reserve evidence required'; end if;
  if att.approved_by is null or att.approved_by=auth.uid() then raise exception 'Independent reserve approver required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Mint amount must be positive'; end if;
  select total_issued into issued from public.orbit_currency_supply where asset_code='ORB' for update;
  select coalesce(sum(reserve_amount),0) into reserve_total from public.orbit_reserve_attestations
    where status='approved' and asset_code='ORB' and reserve_currency='USD';
  -- This is a recorded USD reserve ceiling only; it does not verify actual custody or market value.
  if issued + p_amount > reserve_total then raise exception 'Mint would exceed approved recorded USD reserves'; end if;
  update public.orbit_currency_supply set total_issued=total_issued+p_amount,updated_at=now() where asset_code='ORB';
  insert into public.orbit_currency_events(event_type,amount,reserve_attestation_id,reason,created_by)
    values('mint',p_amount,p_attestation,p_reason,auth.uid()) returning id into eid;
  return eid;
end;
$$;

grant usage on schema private to authenticated;

alter table public.orbit_profiles enable row level security;
alter table public.orbit_memberships enable row level security;
alter table public.orbit_projects enable row level security;
alter table public.orbit_ledger_entries enable row level security;
alter table public.orbit_entry_approvals enable row level security;
alter table public.orbit_reconciliations enable row level security;
alter table public.orbit_reserve_attestations enable row level security;
alter table public.orbit_currency_supply enable row level security;
alter table public.orbit_currency_events enable row level security;
alter table public.orbit_audit_log enable row level security;

create policy "profiles self or finance read" on public.orbit_profiles for select to authenticated
using(user_id=auth.uid() or private.orbit_has_role(array['owner','finance_manager','auditor']::public.orbit_role[]));
create policy "profile self insert" on public.orbit_profiles for insert to authenticated with check(user_id=auth.uid());
create policy "profile self update" on public.orbit_profiles for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create policy "memberships self or owner read" on public.orbit_memberships for select to authenticated
using(user_id=auth.uid() or private.orbit_has_role(array['owner']::public.orbit_role[]));
create policy "owner manage memberships" on public.orbit_memberships for all to authenticated
using(private.orbit_has_role(array['owner']::public.orbit_role[]))
with check(private.orbit_has_role(array['owner']::public.orbit_role[]));

create policy "members can read projects" on public.orbit_projects for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','project_manager','auditor']::public.orbit_role[]));
create policy "managers create projects" on public.orbit_projects for insert to authenticated
with check(private.orbit_has_role(array['owner','finance_manager','project_manager']::public.orbit_role[]) and created_by=auth.uid());
create policy "finance edit projects" on public.orbit_projects for update to authenticated
using(private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]))
with check(private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]));

create policy "authorized read ledger" on public.orbit_ledger_entries for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','project_manager','auditor']::public.orbit_role[]));
create policy "finance post ledger" on public.orbit_ledger_entries for insert to authenticated
with check(private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]) and created_by=auth.uid() and approved_by is null and approval_status='pending');
create policy "authorized read approvals" on public.orbit_entry_approvals for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','auditor']::public.orbit_role[]));
create policy "independent finance approval" on public.orbit_entry_approvals for insert to authenticated
with check(private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]) and approver_id=auth.uid()
  and not exists(select 1 from public.orbit_ledger_entries e where e.id=entry_id and e.created_by=auth.uid()));
create policy "read reconciliations" on public.orbit_reconciliations for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','auditor']::public.orbit_role[]));
create policy "read reserve attestations" on public.orbit_reserve_attestations for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','auditor']::public.orbit_role[]));
create policy "submit reserve evidence" on public.orbit_reserve_attestations for insert to authenticated
with check(private.orbit_has_role(array['owner','finance_manager']::public.orbit_role[]) and submitted_by=auth.uid());
create policy "read currency supply" on public.orbit_currency_supply for select to authenticated using(true);
create policy "read currency events" on public.orbit_currency_events for select to authenticated
using(private.orbit_has_role(array['owner','finance_manager','auditor']::public.orbit_role[]));
create policy "read audit log" on public.orbit_audit_log for select to authenticated
using(private.orbit_has_role(array['owner','auditor']::public.orbit_role[]));

create trigger orbit_projects_audit after insert or update or delete on public.orbit_projects
for each row execute function private.orbit_audit();
create trigger orbit_entries_audit after insert or update or delete on public.orbit_ledger_entries
for each row execute function private.orbit_audit();
create trigger orbit_reserves_audit after insert or update or delete on public.orbit_reserve_attestations
for each row execute function private.orbit_audit();

revoke all on function public.orbit_mint(numeric,uuid,text) from public, anon;
revoke all on function public.orbit_approve_entry(uuid,text,text) from public, anon;
revoke all on function public.orbit_approve_reserve(uuid,text) from public, anon;
revoke all on function public.orbit_reconcile(date,date,numeric) from public, anon;
grant execute on function public.orbit_mint(numeric,uuid,text) to authenticated;
grant execute on function public.orbit_approve_entry(uuid,text,text) to authenticated;
grant execute on function public.orbit_approve_reserve(uuid,text) to authenticated;
grant execute on function public.orbit_reconcile(date,date,numeric) to authenticated;


-- Keep financial event history append-only for application users.
revoke update, delete on public.orbit_ledger_entries from anon, authenticated;
revoke insert, update, delete on public.orbit_entry_approvals from anon, authenticated;
revoke update, delete on public.orbit_currency_events from anon, authenticated;
revoke update, delete on public.orbit_audit_log from anon, authenticated;
revoke insert, update, delete on public.orbit_currency_supply from anon, authenticated;
