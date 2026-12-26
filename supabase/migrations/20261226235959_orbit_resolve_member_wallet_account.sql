-- Return the active personal ORB wallet account ID, not the member's auth user ID.
-- The transfer RPC consumes orbit_accounts.id as p_recipient_account_id.

create or replace function public.orbit_resolve_member_email(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $function$
declare
  v_caller uuid := auth.uid();
  v_wallet_id uuid;
  v_email text := lower(btrim(p_email));
begin
  if v_caller is null then
    raise exception 'Authentication is required.';
  end if;

  if v_email is null or length(v_email) < 5 or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid registered email address.';
  end if;

  select a.id
    into v_wallet_id
  from auth.users u
  join public.orbit_accounts a on a.owner_id = u.id
  where lower(u.email) = v_email
    and u.id <> v_caller
    and a.account_type = 'personal'
    and a.currency_code = 'ORB'
    and a.status = 'active'
  order by a.created_at, a.id
  limit 1;

  if v_wallet_id is null then
    raise exception 'No ORBIT member with an active personal ORB wallet matches that email.';
  end if;

  return v_wallet_id;
end;
$function$;

revoke all on function public.orbit_resolve_member_email(text) from public, anon;
grant execute on function public.orbit_resolve_member_email(text) to authenticated;

comment on function public.orbit_resolve_member_email(text) is
  'Exact-email lookup for authenticated ORBIT transfers. Returns the active personal ORB wallet account ID for a different member; never exposes the auth user directory.';
