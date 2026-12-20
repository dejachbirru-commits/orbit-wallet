-- Internal ORBIT workflow records; never represents settled money.
create table if not exists public.orbit_internal_workflows (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 counterparty_id uuid references auth.users(id) on delete set null,
 workflow_type text not null check(workflow_type in ('receive_request','fx_quote','lend_offer','borrow_request','aid_fund','exchange_offer')),
 title text not null check(char_length(title) between 1 and 160),
 description text not null default '' check(char_length(description)<=3000),
 amount_minor bigint check(amount_minor is null or amount_minor>0),
 currency_code text not null default 'ETB' check(currency_code ~ '^[A-Z]{3}$'),
 terms jsonb not null default '{}'::jsonb,
 public_listing boolean not null default false,
 status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled','awaiting_partner','completed')),
 external_approval text not null default 'not_required' check(external_approval in ('not_required','pending','approved','rejected')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists orbit_internal_workflows_owner on public.orbit_internal_workflows(owner_id,created_at desc);
create index if not exists orbit_internal_workflows_public on public.orbit_internal_workflows(workflow_type,created_at desc) where public_listing=true;
alter table public.orbit_internal_workflows enable row level security;
drop policy if exists "workflow participants and listings read" on public.orbit_internal_workflows;
create policy "workflow participants and listings read" on public.orbit_internal_workflows for select to authenticated using(auth.uid()=owner_id or auth.uid()=counterparty_id or public_listing=true);
drop policy if exists "members create own workflows" on public.orbit_internal_workflows;
create policy "members create own workflows" on public.orbit_internal_workflows for insert to authenticated with check(auth.uid()=owner_id and (counterparty_id is null or counterparty_id<>auth.uid()));
grant select,insert on public.orbit_internal_workflows to authenticated;
create or replace function public.orbit_respond_internal_workflow(p_workflow_id uuid,p_decision text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_decision not in ('accepted','declined') then raise exception 'Invalid decision'; end if;
 update public.orbit_internal_workflows set status=p_decision,updated_at=now()
 where id=p_workflow_id and status='pending' and
 (counterparty_id=auth.uid() or (counterparty_id is null and owner_id<>auth.uid()));
 if not found then raise exception 'Workflow unavailable or not authorized'; end if;
end; $$;
revoke all on function public.orbit_respond_internal_workflow(uuid,text) from public;
grant execute on function public.orbit_respond_internal_workflow(uuid,text) to authenticated;
