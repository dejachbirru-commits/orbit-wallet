-- ORBIT universal account and double-entry ledger foundation.
-- Apply through Supabase SQL editor or the Supabase migration workflow.
create extension if not exists pgcrypto;

create table if not exists public.orbit_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  account_type text not null check (account_type in (
    'personal','business','savings','investment','project','humanitarian',
    'community','trade','lending','borrowing','treasury','escrow'
  )),
  currency_code text not null check (currency_code ~ '^[A-Z]{3,8}$'),
  status text not null default 'active' check (status in ('active','frozen','closed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orbit_journal_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  reference text not null,
  description text not null default '',
  currency_code text not null check (currency_code ~ '^[A-Z]{3,8}$'),
  status text not null default 'draft' check (status in ('draft','posted','reversed')),
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique(owner_id, reference)
);

create table if not exists public.orbit_ledger_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.orbit_journal_entries(id) on delete restrict,
  account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  debit_minor bigint not null default 0 check (debit_minor >= 0),
  credit_minor bigint not null default 0 check (credit_minor >= 0),
  memo text not null default '',
  check ((debit_minor > 0 and credit_minor = 0) or (credit_minor > 0 and debit_minor = 0))
);

create index if not exists orbit_accounts_owner_idx on public.orbit_accounts(owner_id, created_at desc);
create index if not exists orbit_journal_owner_idx on public.orbit_journal_entries(owner_id, created_at desc);
create index if not exists orbit_ledger_entry_idx on public.orbit_ledger_lines(entry_id);
create index if not exists orbit_ledger_account_idx on public.orbit_ledger_lines(account_id);

alter table public.orbit_accounts enable row level security;
alter table public.orbit_journal_entries enable row level security;
alter table public.orbit_ledger_lines enable row level security;

drop policy if exists "Owners can read their ORBIT accounts" on public.orbit_accounts;
create policy "Owners can read their ORBIT accounts" on public.orbit_accounts for select to authenticated using (owner_id = auth.uid());
drop policy if exists "Owners can create their ORBIT accounts" on public.orbit_accounts;
create policy "Owners can create their ORBIT accounts" on public.orbit_accounts for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "Owners can update their ORBIT accounts" on public.orbit_accounts;
create policy "Owners can update their ORBIT accounts" on public.orbit_accounts for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "Owners can read their ORBIT journal entries" on public.orbit_journal_entries;
create policy "Owners can read their ORBIT journal entries" on public.orbit_journal_entries for select to authenticated using (owner_id = auth.uid());
drop policy if exists "Owners can create their ORBIT journal entries" on public.orbit_journal_entries;
create policy "Owners can create their ORBIT journal entries" on public.orbit_journal_entries for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "Owners can read ledger lines through owned entries" on public.orbit_ledger_lines;
create policy "Owners can read ledger lines through owned entries" on public.orbit_ledger_lines for select to authenticated using (
  exists (select 1 from public.orbit_journal_entries e where e.id = entry_id and e.owner_id = auth.uid())
);

-- Ledger lines and posted entries are intentionally not directly writable by clients.
-- A trusted, validated server-side posting function must insert lines and post entries
-- atomically after checking ownership, currency consistency and equal debit/credit totals.
