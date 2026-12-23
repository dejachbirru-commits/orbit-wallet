-- ORBIT wallet RPC hardening.
-- Remove direct authenticated access to privileged journal and issuance helpers.
-- Owner-facing transfer/workflow RPCs retain their own auth.uid() and ownership checks.
begin;

revoke all on function public.orbit_post_journal_entry(uuid, jsonb)
  from public, anon, authenticated;

revoke all on function public.orbit_initialize_opening_supply()
  from public, anon, authenticated;

-- The fixed 3T allocation remains unavailable until the reserve evidence gate
-- has been satisfied and the owner-allocation route is explicitly re-enabled.
revoke all on function public.orbit_lock_internal_monetary_system()
  from public, anon, authenticated;

comment on function public.orbit_post_journal_entry(uuid, jsonb) is
  'Privileged internal ledger helper. Not directly callable by API roles; invoked only by reviewed server-side SECURITY DEFINER workflows.';

comment on function public.orbit_initialize_opening_supply() is
  'Legacy 1T opening-supply RPC disabled for API roles. Never use to issue ORB; full 3T reserve gate applies to any future allocation.';

comment on function public.orbit_lock_internal_monetary_system() is
  'Owner allocation RPC intentionally disabled for API roles until full, independently verified ETB reserve coverage and operational readiness are established.';

commit;
