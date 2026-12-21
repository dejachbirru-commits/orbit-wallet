-- Create ORBIT's central system treasury account in its native currency.
-- It is not a customer account and starts with zero units; no funds are minted.
create table if not exists public.orbit_system_accounts (
  account_key text primary key check (account_key = 'ORBIT_MAIN_TREASURY'),
  display_name text not null check (display_name = 'ORBIT Main Treasury'),
  account_class text not null default 'system_treasury' check (account_class = 'system_treasury'),
  currency_code text not null references public.orbit_currency_registry(currency_code),
  opening_balance_units numeric(30,0) not null default 0 check (opening_balance_units = 0),
  current_balance_units numeric(30,0) not null default 0 check (current_balance_units >= 0),
  account_status text not null default 'provisioned' check (account_status in ('provisioned','restricted','active','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.orbit_system_accounts(account_key,display_name,account_class,currency_code,opening_balance_units,current_balance_units,account_status)
values ('ORBIT_MAIN_TREASURY','ORBIT Main Treasury','system_treasury','ORB',0,0,'provisioned')
on conflict (account_key) do nothing;
alter table public.orbit_system_accounts enable row level security;
revoke all on public.orbit_system_accounts from public, anon, authenticated;
grant select on public.orbit_system_accounts to anon, authenticated;
grant all on public.orbit_system_accounts to service_role;
drop policy if exists "Read ORBIT main treasury account" on public.orbit_system_accounts;
create policy "Read ORBIT main treasury account" on public.orbit_system_accounts
for select to anon, authenticated using (true);
comment on table public.orbit_system_accounts is
'Central ORBIT system treasury account. Not customer-owned; native currency ORB; zero opening balance; all writes are server-only.';
