-- Harden the SECURITY DEFINER approval RPC search path.
-- Preserve the existing owner-scoped update behavior while pinning trusted schemas.
begin;
create or replace function public.orbit_decide_approval(p_request_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path to pg_catalog, public
as $function$
begin
  if p_decision not in ('approved','declined') then
    raise exception 'Decision must be approved or declined';
  end if;
  update public.orbit_approval_requests
     set status = p_decision, decided_at = now()
   where id = p_request_id
     and owner_id = auth.uid()
     and status = 'pending';
  if not found then
    raise exception 'Approval not found, not assigned to you, or already decided';
  end if;
end;
$function$;
revoke all on function public.orbit_decide_approval(uuid,text) from public, anon;
grant execute on function public.orbit_decide_approval(uuid,text) to authenticated;
commit;
