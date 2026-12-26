-- Restrict privileged ORBIT SECURITY DEFINER RPCs to signed-in users.
-- Each user-facing function checks auth.uid() and enforces ownership internally.
revoke all on function public.orbit_decide_approval(uuid,text) from public, anon;
grant execute on function public.orbit_decide_approval(uuid,text) to authenticated, service_role;

revoke all on function public.orbit_post_journal_entry(uuid,jsonb) from public, anon;
grant execute on function public.orbit_post_journal_entry(uuid,jsonb) to authenticated, service_role;

revoke all on function public.orbit_respond_internal_workflow(uuid,text) from public, anon;
grant execute on function public.orbit_respond_internal_workflow(uuid,text) to authenticated, service_role;

-- Event-trigger handler is database-internal and must never be exposed as an RPC.
revoke all on function public.rls_auto_enable() from public, anon, authenticated, service_role;
