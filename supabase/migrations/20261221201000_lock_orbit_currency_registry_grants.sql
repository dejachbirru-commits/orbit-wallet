-- Ensure the public framework table is readable only through explicit grants and RLS.
revoke all on public.orbit_currency_registry from public, anon, authenticated;
grant select on public.orbit_currency_registry to anon, authenticated;
grant all on public.orbit_currency_registry to service_role;
