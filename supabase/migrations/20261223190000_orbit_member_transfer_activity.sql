create or replace function public.orbit_get_my_orb_transfer_activity()
returns table (entry_id uuid, reference text, description text, created_at timestamptz, direction text, amount_minor bigint, counterparty_account_id uuid, counterparty_name text)
language sql stable security definer set search_path = pg_catalog, public
as $$
  with my_lines as (
    select e.id as entry_id, e.reference, e.description, e.created_at,
           l.account_id as my_account_id, l.debit_minor, l.credit_minor
    from public.orbit_journal_entries e
    join public.orbit_ledger_lines l on l.entry_id = e.id
    join public.orbit_accounts a on a.id = l.account_id
    where e.status = 'posted' and e.currency_code = 'ORB'
      and e.reference like 'ORB-XFER:%' and a.owner_id = auth.uid()
  )
  select m.entry_id, m.reference, m.description, m.created_at,
         case when m.debit_minor > 0 then 'sent' else 'received' end,
         (m.debit_minor + m.credit_minor)::bigint,
         other.account_id, other.name
  from my_lines m
  join lateral (
    select a.id as account_id, a.name
    from public.orbit_ledger_lines l
    join public.orbit_accounts a on a.id = l.account_id
    where l.entry_id = m.entry_id and l.account_id <> m.my_account_id
    order by l.id limit 1
  ) other on true
  order by m.created_at desc limit 100;
$$;
revoke all on function public.orbit_get_my_orb_transfer_activity() from public, anon;
grant execute on function public.orbit_get_my_orb_transfer_activity() to authenticated;