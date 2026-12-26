-- ORBIT: independent merchant-review authority.
-- Adds a separately assigned reviewer role and a guarded review RPC.
-- No approver is seeded here; role assignment remains a privileged, audited operation.
-- Merchant payments remain disabled until separately authorized.

create table if not exists public.orbit_merchant_approver_roles (
  user_id uuid primary key references auth.users(id) on delete restrict,
  active boolean not null default true,
  assigned_by uuid references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  constraint orbit_merchant_approver_not_self_assigned
    check (assigned_by is null or assigned_by <> user_id)
);

alter table public.orbit_merchant_approver_roles enable row level security;
revoke all on table public.orbit_merchant_approver_roles from public, anon, authenticated;

alter table public.orbit_merchants
  add column if not exists reviewed_by uuid references auth.users(id) on delete restrict,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orbit_merchants'::regclass
      and conname = 'orbit_merchants_review_audit_consistency'
  ) then
    alter table public.orbit_merchants
      add constraint orbit_merchants_review_audit_consistency
      check (
        (reviewed_by is null and reviewed_at is null)
        or (reviewed_by is not null and reviewed_at is not null)
      );
  end if;
end;
$$;

create or replace function public.orbit_review_merchant_registration(
  p_merchant_id uuid,
  p_decision text,
  p_note text default ''
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_reviewer_id uuid := auth.uid();
  v_merchant public.orbit_merchants%rowtype;
begin
  if v_reviewer_id is null then
    raise exception 'Authentication is required.';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected.';
  end if;

  if length(coalesce(p_note, '')) > 1000 then
    raise exception 'Review note must not exceed 1000 characters.';
  end if;

  if not exists (
    select 1
    from public.orbit_merchant_approver_roles r
    where r.user_id = v_reviewer_id
      and r.active = true
  ) then
    raise exception 'You are not an active independent merchant reviewer.';
  end if;

  select * into v_merchant
  from public.orbit_merchants
  where id = p_merchant_id
  for update;

  if not found then
    raise exception 'Merchant registration was not found.';
  end if;

  if v_merchant.member_id = v_reviewer_id then
    raise exception 'A merchant owner cannot review their own registration.';
  end if;

  if v_merchant.status <> 'pending' then
    raise exception 'Only pending merchant registrations can be reviewed.';
  end if;

  if not exists (
    select 1
    from public.orbit_accounts a
    where a.id = v_merchant.receiving_account_id
      and a.owner_id = v_merchant.member_id
      and a.account_type = 'business'
      and a.currency_code = 'ORB'
      and a.status = 'active'
  ) then
    raise exception 'The registered receiving wallet is no longer eligible.';
  end if;

  update public.orbit_merchants
  set status = p_decision,
      approved_by = case when p_decision = 'approved' then v_reviewer_id else null end,
      approved_at = case when p_decision = 'approved' then now() else null end,
      reviewed_by = v_reviewer_id,
      reviewed_at = now(),
      review_note = nullif(btrim(coalesce(p_note, '')), ''),
      updated_at = now()
  where id = p_merchant_id and status = 'pending';

  if not found then
    raise exception 'Merchant registration changed before the review could be recorded.';
  end if;

  return p_merchant_id;
end;
$function$;

revoke all on function public.orbit_review_merchant_registration(uuid, text, text) from public, anon;
grant execute on function public.orbit_review_merchant_registration(uuid, text, text) to authenticated;

comment on table public.orbit_merchant_approver_roles is
  'Privileged assignment registry for independent ORBIT merchant reviewers. No member-facing writes or reads.';
comment on function public.orbit_review_merchant_registration(uuid, text, text) is
  'Records an independent merchant decision. Requires a separately assigned active reviewer and prevents self-approval. Does not enable merchant payments.';
