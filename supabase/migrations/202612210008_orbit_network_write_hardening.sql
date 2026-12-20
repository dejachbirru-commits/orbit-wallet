-- Tighten workflow write permissions and expose a narrow approval decision RPC.
revoke update on public.orbit_approval_requests from authenticated;
create or replace function public.orbit_decide_approval(p_request_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
$$;
revoke all on function public.orbit_decide_approval(uuid,text) from public;
grant execute on function public.orbit_decide_approval(uuid,text) to authenticated;

revoke update on public.orbit_direct_messages from authenticated;
grant update (read_at) on public.orbit_direct_messages to authenticated;
revoke update on public.orbit_community_posts from authenticated;
revoke update on public.orbit_post_likes from authenticated;
