revoke execute on function public.orbit_complete_marketplace_purchase(uuid) from public, anon, authenticated;
revoke execute on function public.orbit_decide_approval(uuid,text) from public, anon, authenticated;
revoke execute on function public.orbit_get_my_orb_transfer_activity() from public, anon, authenticated;
revoke execute on function public.orbit_respond_internal_workflow(uuid,text) from public, anon, authenticated;
revoke execute on function public.orbit_settle_receive_request(uuid) from public, anon, authenticated;
revoke execute on function public.orbit_transfer_orb(uuid,uuid,bigint,text,text) from public, anon, authenticated;