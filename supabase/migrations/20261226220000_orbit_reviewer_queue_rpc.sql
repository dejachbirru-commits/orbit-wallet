-- ORBIT: expose a narrowly scoped pending-review queue to active independent reviewers.
-- The merchant registry remains inaccessible for direct client reads.
-- This function returns only the fields needed for an approval decision.

create or replace function public.orbit_list_pending_merchant_reviews()
returns table (
  merchant_id uuid,
  merchant_name text,
  submitted_at timestamptz,
  receiving_wallet_eligible boolean
)
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_reviewer_id uuid := auth.uid();
begin
  if v_reviewer_id is null then
    raise exception 'Authentication is required.';
  end if;

  if not exists (
    select 1
    from public.orbit_merchant_approver_roles r
    where r.user_id = v_reviewer_id
      and r.active = true
  ) then
    raise exception 'You are not an active independent merchant reviewer.';
  end if;

  return query
  select
    m.id,
    m.merchant_name,
    m.created_at,
    exists (
      select 1
      from public.orbit_accounts a
      where a.id = m.receiving_account_id
        and a.owner_id = m.member_id
        and a.account_type = 'business'
        and a.currency_code = 'ORB'
        and a.status = 'active'
    )
  from public.orbit_merchants m
  where m.status = 'pending'
    and m.member_id <> v_reviewer_id
  order by m.created_at asc;
end;
$function$;

revoke all on function public.orbit_list_pending_merchant_reviews() from public, anon;
grant execute on function public.orbit_list_pending_merchant_reviews() to authenticated;

comment on function public.orbit_list_pending_merchant_reviews() is
  'Returns a minimal pending merchant review queue only to active independent reviewers. Does not expose the merchant registry for direct client reads.';
