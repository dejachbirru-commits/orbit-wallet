grant insert (owner_id,wallet_account_id,currency_code,amount_minor,destination_country,payout_method,beneficiary_reference,status,status_reason,provider_route_id) on public.orbit_redemption_requests to authenticated;
grant update (status,status_reason,updated_at) on public.orbit_redemption_requests to authenticated;
create policy "Members submit their own redemption requests" on public.orbit_redemption_requests for insert to authenticated
with check ((select auth.uid())=owner_id and status in ('pending_route','pending_backing','queued_for_review'));
grant select on public.orbit_payout_provider_routes to authenticated;
create policy "Members can view only fully verified production payout routes" on public.orbit_payout_provider_routes for select to authenticated
using (environment='production' and route_status='enabled' and contract_status='active' and regulatory_status='approved' and compliance_status='approved' and settlement_status='verified' and security_status='approved');
