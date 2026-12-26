-- Tighten direct table privileges on ORBIT account metadata.
-- Authenticated members retain only the direct SELECT/INSERT capabilities
-- needed for their owner-scoped account listing and account creation flows.
-- Account updates and all destructive/table-management privileges stay revoked.
-- The service_role retains its existing backend privileges.

revoke all privileges on table public.orbit_accounts from anon;

revoke update, delete, truncate, references, trigger
  on table public.orbit_accounts
  from authenticated;

