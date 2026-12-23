-- Extend ORBIT's owner-scoped ledger into a flexible chart of accounts.
-- Existing account balances remain derived only from posted double-entry journal lines.

begin;

alter table public.orbit_accounts
  drop constraint if exists orbit_accounts_account_type_check;

alter table public.orbit_accounts
  add constraint orbit_accounts_account_type_check
  check (account_type in (
    'personal','business','savings','investment','project','humanitarian',
    'community','trade','lending','borrowing','treasury','escrow',
    'cash','bank','mobile_money','accounts_receivable','inventory','fixed_asset',
    'prepaid_expense','loan_receivable','accounts_payable','customer_funds',
    'loan_payable','equity','capital','retained_earnings','sales_revenue',
    'service_revenue','advertising_revenue','commission_income','interest_income',
    'donation_income','grant_income','other_income','operating_expense',
    'entertainment','marketing','advertising','payroll','rent','utilities',
    'travel','fees','taxes','takedown','refunds','other_expense',
    'clearing','suspense','reserves','custom'
  ));

alter table public.orbit_accounts
  add column if not exists account_class text not null default 'asset',
  add column if not exists normal_balance text not null default 'debit',
  add column if not exists account_code text;

alter table public.orbit_accounts
  drop constraint if exists orbit_accounts_account_class_check;
alter table public.orbit_accounts
  add constraint orbit_accounts_account_class_check
  check (account_class in ('asset','liability','equity','income','expense'));

alter table public.orbit_accounts
  drop constraint if exists orbit_accounts_normal_balance_check;
alter table public.orbit_accounts
  add constraint orbit_accounts_normal_balance_check
  check (normal_balance in ('debit','credit'));

update public.orbit_accounts
set account_class = case
  when account_type in ('borrowing','escrow','customer_funds','loan_payable','accounts_payable') then 'liability'
  when account_type in ('equity','capital','retained_earnings') then 'equity'
  when account_type in ('sales_revenue','service_revenue','advertising_revenue','commission_income','interest_income','donation_income','grant_income','other_income') then 'income'
  when account_type in ('operating_expense','entertainment','marketing','advertising','payroll','rent','utilities','travel','fees','taxes','takedown','refunds','other_expense') then 'expense'
  else 'asset'
end,
normal_balance = case
  when account_type in ('borrowing','escrow','customer_funds','loan_payable','accounts_payable',
    'equity','capital','retained_earnings','sales_revenue','service_revenue','advertising_revenue',
    'commission_income','interest_income','donation_income','grant_income','other_income') then 'credit'
  else 'debit'
end;

-- Member wallet accounts are customer-balance ledgers: incoming credits increase the available balance.
update public.orbit_accounts
set account_class = 'liability', normal_balance = 'credit'
where account_type = 'personal';

create unique index if not exists orbit_accounts_owner_currency_code_uidx
  on public.orbit_accounts(owner_id, currency_code, account_code)
  where account_code is not null;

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
  count(distinct e.id) filter (where e.status = 'posted')::bigint as posted_entry_count,
  a.account_code,
  a.account_class,
  a.normal_balance
from public.orbit_accounts a
left join public.orbit_ledger_lines l on l.account_id = a.id
left join public.orbit_journal_entries e on e.id = l.entry_id and e.status = 'posted'
group by a.id, a.owner_id, a.name, a.account_type, a.currency_code, a.status,
  a.account_code, a.account_class, a.normal_balance;

grant select on public.orbit_account_balances to authenticated;

comment on column public.orbit_accounts.account_class is
  'Accounting class used in the chart of accounts: asset, liability, equity, income, or expense.';
comment on column public.orbit_accounts.normal_balance is
  'Expected balance side for reporting. Actual balances remain derived from posted journal lines.';
comment on column public.orbit_accounts.account_code is
  'Optional owner-scoped chart-of-accounts code, unique within currency for each owner.';

commit;
