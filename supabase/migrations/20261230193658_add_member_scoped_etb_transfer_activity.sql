-- Participant-scoped ETB transfer activity and authenticated activity RPC access.
CREATE OR REPLACE FUNCTION public.orbit_get_my_etb_transfer_activity()
RETURNS TABLE(
  entry_id uuid,
  reference text,
  description text,
  created_at timestamptz,
  direction text,
  amount_minor bigint,
  my_account_id uuid,
  my_account_name text,
  counterparty_account_id uuid,
  counterparty_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
  WITH my_lines AS (
    SELECT
      e.id AS entry_id,
      e.reference,
      e.description,
      e.created_at,
      a.id AS my_account_id,
      a.name AS my_account_name,
      l.debit_minor,
      l.credit_minor
    FROM public.orbit_journal_entries e
    JOIN public.orbit_ledger_lines l ON l.entry_id = e.id
    JOIN public.orbit_accounts a ON a.id = l.account_id
    WHERE e.status = 'posted'
      AND e.currency_code = 'ETB'
      AND e.reference LIKE 'ETB-XFER:%'
      AND a.owner_id = auth.uid()
  )
  SELECT
    m.entry_id,
    m.reference,
    m.description,
    m.created_at,
    CASE WHEN m.debit_minor > 0 THEN 'sent' ELSE 'received' END,
    (m.debit_minor + m.credit_minor)::bigint,
    m.my_account_id,
    m.my_account_name,
    other.account_id,
    other.name
  FROM my_lines m
  JOIN LATERAL (
    SELECT a.id AS account_id, a.name
    FROM public.orbit_ledger_lines l
    JOIN public.orbit_accounts a ON a.id = l.account_id
    WHERE l.entry_id = m.entry_id
      AND l.account_id <> m.my_account_id
    ORDER BY l.id
    LIMIT 1
  ) other ON true
  ORDER BY m.created_at DESC
  LIMIT 100;
$function$;

REVOKE ALL ON FUNCTION public.orbit_get_my_etb_transfer_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.orbit_get_my_etb_transfer_activity() TO authenticated;
GRANT EXECUTE ON FUNCTION public.orbit_get_my_orb_transfer_activity() TO authenticated;
