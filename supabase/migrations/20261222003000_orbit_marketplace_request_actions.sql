create or replace function public.orbit_respond_internal_workflow(p_workflow_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_decision not in ('accepted','declined') then
    raise exception 'Invalid decision.';
  end if;

  update public.orbit_internal_workflows
  set status = p_decision,
      counterparty_id = case
        when counterparty_id is null and public_listing then v_user_id
        else counterparty_id
      end,
      updated_at = now()
  where id = p_workflow_id
    and status = 'pending'
    and (
      counterparty_id = v_user_id
      or (counterparty_id is null and public_listing = true and owner_id <> v_user_id)
    );

  if not found then
    raise exception 'Workflow unavailable or not authorized.';
  end if;
end;
$function$;

revoke all on function public.orbit_respond_internal_workflow(uuid,text) from public, anon;
grant execute on function public.orbit_respond_internal_workflow(uuid,text) to authenticated;