alter table public.orbit_redemption_requests drop constraint if exists orbit_redemption_no_self_approval;
alter table public.orbit_redemption_requests add constraint orbit_redemption_no_self_approval
check ((status not in ('approved_for_settlement','settlement_proven','settled')) or reviewed_at is not null);