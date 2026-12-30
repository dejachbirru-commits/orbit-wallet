alter table public.orbit_redemption_requests drop constraint if exists orbit_redemption_requests_status_check;
alter table public.orbit_redemption_requests add constraint orbit_redemption_requests_status_check
check (status = any (array['pending_route','pending_backing','queued_for_review','cancelled','rejected','approved_for_settlement','settlement_proven','settled']));