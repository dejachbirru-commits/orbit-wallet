-- Read-only per-account balances derived exclusively from posted journal entries.
-- SECURITY INVOKER ensures underlying account and journal RLS policies remain active.
create or replace view public.orbit_account_balances
with (security_invoker = true)
as
select
  a.id as account_id,
  a.owner_id,
  a.name,
  a.account_type,
  a.currency_code,
  a.status,
  coalesce(sum(l.debit_minor) filter (where e.status = 'posted'), 0)::numeric as total_debits_minor,
  coalesce(sum(l.credit_minor) filter (where e.status = 'posted'), 0)::numeric as total_credits_minor,
  (coalesce(sum(l.debit_minor) filter (where e.status = 'posted'), 0) - coalesce(sum(l.credit_minor) filter (where e.status = 'posted'), 0))::numeric as net_debit_minor,
  count(distinct e.id) filter (where e.status = 'posted')::bigint as posted_entry_count
from public.orbit_accounts a
left join public.orbit_ledger_lines l on l.account_id = a.id
left join public.orbit_journal_entries e on e.id = l.entry_id and e.status = 'posted'
group by a.id, a.owner_id, a.name, a.account_type, a.currency_code, a.status;

grant select on public.orbit_account_balances to authenticated;
comment on view public.orbit_account_balances is
  'Owner-RLS-protected derived account totals; debit-positive convention. Not a fiat balance or bank settlement record.';
