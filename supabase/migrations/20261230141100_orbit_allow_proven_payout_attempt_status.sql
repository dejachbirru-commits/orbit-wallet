alter table public.orbit_payout_execution_attempts drop constraint if exists orbit_payout_execution_attempts_status_check;
alter table public.orbit_payout_execution_attempts add constraint orbit_payout_execution_attempts_status_check
check (status = any (array['created','submitted','pending','provider_success','settlement_proven','failed','reversed','blocked','auth_needed','otp_needed']));