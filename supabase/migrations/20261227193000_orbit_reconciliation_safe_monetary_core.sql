-- ORBIT reconciliation-safe monetary core.
-- Existing wallet balances and journal history are preserved.
-- ORB uses 2 decimal places: the recorded owner wallet's 500,000,000,000,000
-- minor units reconcile to the explicitly stated 5,000,000,000,000 ORB balance.
-- This precision choice does not change supply, valuation, backing, or balances.

create table if not exists private.orbit_currency_unit_config (
  currency_code text primary key,
  decimal_places integer null check (decimal_places between 0 and 18),
  minor_units_per_unit numeric null check (minor_units_per_unit > 0),
  configuration_status text not null default 'unresolved'
    check (configuration_status in ('unresolved','verified')),
  updated_at timestamptz not null default now(),
  constraint orbit_currency_unit_scale_consistency check (
    (configuration_status = 'unresolved' and decimal_places is null and minor_units_per_unit is null)
    or
    (configuration_status = 'verified' and decimal_places is not null and minor_units_per_unit = power(10::numeric, decimal_places))
  )
);

insert into private.orbit_currency_unit_config(currency_code, configuration_status)
values ('ORB','unresolved')
on conflict (currency_code) do nothing;

-- Reconcile with the established ORBIT wallet denomination without changing any amounts.
update private.orbit_currency_unit_config
set decimal_places=2, minor_units_per_unit=100,
    configuration_status='verified', updated_at=now()
where currency_code='ORB' and configuration_status='unresolved';

create or replace view private.orbit_monetary_reconciliation
with (security_invoker = true)
as
with posted as (
  select e.id as entry_id, count(l.entry_id) as line_count,
         coalesce(sum(l.debit_minor),0)::numeric as debit_minor,
         coalesce(sum(l.credit_minor),0)::numeric as credit_minor
  from public.orbit_journal_entries e
  left join public.orbit_ledger_lines l on l.entry_id=e.id
  where e.currency_code='ORB' and e.status='posted'
  group by e.id
),
account_balances as (
  select a.id as account_id,a.owner_id,a.name as account_name,a.account_type,
         a.account_class,a.normal_balance,a.currency_code,
         coalesce(sum(l.debit_minor) filter(where e.status='posted'),0)::numeric as debits_minor,
         coalesce(sum(l.credit_minor) filter(where e.status='posted'),0)::numeric as credits_minor
  from public.orbit_accounts a
  left join public.orbit_ledger_lines l on l.account_id=a.id
  left join public.orbit_journal_entries e on e.id=l.entry_id
  where a.currency_code='ORB'
  group by a.id,a.owner_id,a.name,a.account_type,a.account_class,a.normal_balance,a.currency_code
),
journal_check as (
  select count(*) filter(where debit_minor<>credit_minor or line_count<2) as unbalanced_posted_entries,
         count(*) as posted_entry_count,
         coalesce(sum(debit_minor),0) as posted_debits_minor,
         coalesce(sum(credit_minor),0) as posted_credits_minor
  from posted
),
wallet_totals as (
  select coalesce(sum(credits_minor-debits_minor) filter(
           where account_class='liability' and normal_balance='credit'
             and account_type in ('personal','business')),0) as net_wallet_liability_minor,
         count(*) filter(
           where account_class='liability' and normal_balance='credit'
             and account_type in ('personal','business')) as wallet_account_count
  from account_balances
)
select r.currency_code,r.max_supply_units,r.circulating_supply_units,r.issuance_enabled,
       r.reserve_status,r.verified_reserve_amount,u.decimal_places,u.minor_units_per_unit,
       u.configuration_status as unit_configuration_status,w.wallet_account_count,
       w.net_wallet_liability_minor,j.posted_entry_count,j.unbalanced_posted_entries,
       j.posted_debits_minor,j.posted_credits_minor,
       case
         when u.configuration_status<>'verified' then 'unit_precision_unresolved'
         when j.unbalanced_posted_entries<>0 then 'journal_integrity_exception'
         when (w.net_wallet_liability_minor/u.minor_units_per_unit)>r.max_supply_units
           then 'wallet_liabilities_exceed_registry_cap'
         else 'ledger_checks_passed_precision_verified'
       end as reconciliation_status,
       now() as checked_at,
       (w.net_wallet_liability_minor/u.minor_units_per_unit) as net_wallet_liability_units
from public.orbit_currency_registry r
cross join private.orbit_currency_unit_config u
cross join wallet_totals w
cross join journal_check j
where r.currency_code='ORB' and u.currency_code='ORB';

-- Legacy opening/locking RPCs can create a second opening allocation.
-- Keep them disabled until a reviewed reconciliation-aware issuance workflow replaces them.
revoke all on function public.orbit_initialize_opening_supply() from public, anon, authenticated, service_role;
revoke all on function public.orbit_lock_internal_monetary_system() from public, anon, authenticated, service_role;

grant usage on schema private to service_role;
grant select on private.orbit_currency_unit_config to service_role;
grant select on private.orbit_monetary_reconciliation to service_role;
