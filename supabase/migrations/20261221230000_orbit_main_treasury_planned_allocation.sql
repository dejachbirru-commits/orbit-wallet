ALTER TABLE public.orbit_system_accounts
  ADD COLUMN planned_allocation_units numeric NOT NULL DEFAULT 0
  CHECK (planned_allocation_units >= 0);

COMMENT ON COLUMN public.orbit_system_accounts.planned_allocation_units IS
  'Planned allocation only; not issued, not spendable, and not a current ledger balance.';

UPDATE public.orbit_system_accounts
SET planned_allocation_units = 5000000000,
    updated_at = now()
WHERE account_key = 'ORBIT_MAIN_TREASURY'
  AND currency_code = 'ORB';
