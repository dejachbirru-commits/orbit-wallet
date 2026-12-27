-- Make the public balance view execute with caller privileges so base-table RLS applies.
alter view public.orbit_account_balances set (security_invoker = true);
