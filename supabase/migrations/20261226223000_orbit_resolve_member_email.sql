-- Resolve an exact registered email to an ORBIT member UUID without exposing the auth user directory.
-- Only authenticated callers may resolve a member who has an active personal ORB wallet.

create or replace function public.orbit_resolve_member_email(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $function$
declare
  v_caller uuid := auth.uid();
  v_member_id uuid;
  v_email text := lower(btrim(p_email));
begin
  if v_caller is null then
    raise exception 'Authentication is required.';
  end if;

  if v_email is null or length(v_email) < 5 or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid registered email address.';
  end if;

  select u.id
    into v_member_id
  from auth.users u
  where lower(u.email) = v_email
    and u.id <> v_caller
    and exists (
      select 1
      from public.orbit_accounts a
      where a.owner_id = u.id
        and a.account_type = 'personal'
        and a.currency_code = 'ORB'
        and a.status = 'active'
    )
  limit 1;

  if v_member_id is null then
    raise exception 'No ORBIT member with an active personal ORB wallet matches that email.';
  end if;

  return v_member_id;
end;
$function$;

revoke all on function public.orbit_resolve_member_email(text) from public, anon;
grant execute on function public.orbit_resolve_member_email(text) to authenticated;

comment on function public.orbit_resolve_member_email(text) is
  'Exact-email lookup for authenticated ORBIT workflows. Returns only a different member UUID when that member has an active personal ORB wallet; never exposes the auth user directory.';
