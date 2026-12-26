-- ORBIT member ORB -> TON withdrawal request foundation.
-- Requests are owner-scoped and balance-checked, but NEVER debit ORB or submit TON.
-- Actual execution remains disabled until a verified quote, compliance approval,
-- secure server-side signer/provider, and on-chain reconciliation are implemented.

create table if not exists public.orbit_ton_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  source_account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  source_currency char(3) not null default 'ORB' check (source_currency = 'ORB'),
  destination_network text not null default 'ton_mainnet' check (destination_network = 'ton_mainnet'),
  destination_address text not null check (destination_address ~ '^[A-Za-z0-9_-]{48}
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or not (p_destination_address ~ '^[A-Za-z0-9_-]{48}
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
 or destination_address ~ '^-?[0-9]+:[0-9A-Fa-f]{64}
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
),
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
 or p_destination_address ~ '^-?[0-9]+:[0-9A-Fa-f]{64}
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
 or destination_address ~ '^-?[0-9]+:[0-9A-Fa-f]{64}
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
),
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
) then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
 or destination_address ~ '^-?[0-9]+:[0-9A-Fa-f]{64}
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
),
  source_amount_minor bigint not null check (source_amount_minor > 0),
  requested_destination_nano bigint not null check (requested_destination_nano > 0),
  destination_currency char(3) not null default 'TON' check (destination_currency = 'TON'),
  quote_id uuid,
  quoted_rate numeric(30,12),
  fee_source_minor bigint check (fee_source_minor is null or fee_source_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','cancelled','processing','submitted','settled','failed','reversed')),
  idempotency_key text not null check (length(trim(idempotency_key)) between 16 and 128),
  provider_reference text,
  ton_transaction_hash text,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(owner_id, idempotency_key),
  unique(ton_transaction_hash)
);

create index if not exists orbit_ton_withdrawals_owner_created_idx
  on public.orbit_ton_withdrawal_requests(owner_id, created_at desc);
create index if not exists orbit_ton_withdrawals_source_status_idx
  on public.orbit_ton_withdrawal_requests(source_account_id, status, created_at);

alter table public.orbit_ton_withdrawal_requests enable row level security;
revoke all on public.orbit_ton_withdrawal_requests from public, anon, authenticated;
grant select on public.orbit_ton_withdrawal_requests to authenticated;

drop policy if exists "Owners read own TON withdrawal requests" on public.orbit_ton_withdrawal_requests;
create policy "Owners read own TON withdrawal requests"
  on public.orbit_ton_withdrawal_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- There are deliberately no client INSERT/UPDATE/DELETE policies.
-- Clients submit through the balance-checking RPC; only trusted server code
-- may change lifecycle fields after independent approval and verification.

create or replace function public.orbit_request_ton_withdrawal(
  p_source_account_id uuid,
  p_source_amount_minor bigint,
  p_requested_destination_nano bigint,
  p_destination_address text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_account public.orbit_accounts%rowtype;
  v_balance numeric := 0;
  v_reserved numeric := 0;
  v_existing public.orbit_ton_withdrawal_requests%rowtype;
  v_request_id uuid;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.';
  end if;
  if p_source_account_id is null
     or p_source_amount_minor is null or p_source_amount_minor <= 0
     or p_requested_destination_nano is null or p_requested_destination_nano <= 0 then
    raise exception 'Choose a valid ORB account and positive source and destination amounts.';
  end if;
  if p_destination_address is null
     or p_destination_address !~ '^[A-Za-z0-9_-]{48}$' then
    raise exception 'Enter a valid TON friendly wallet address.';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'A unique idempotency key of 16 to 128 safe characters is required.';
  end if;

  -- Serialize requests against the same member account before calculating holds.
  select * into v_account
  from public.orbit_accounts
  where id = p_source_account_id
    and owner_id = v_owner_id
    and currency_code = 'ORB'
    and status = 'active'
  for update;

  if not found then
    raise exception 'Your active ORB account was not found.';
  end if;

  -- Idempotent retry: return the original request only if all terms match.
  select * into v_existing
  from public.orbit_ton_withdrawal_requests
  where owner_id = v_owner_id and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.source_account_id = p_source_account_id
       and v_existing.source_amount_minor = p_source_amount_minor
       and v_existing.requested_destination_nano = p_requested_destination_nano
       and v_existing.destination_address = p_destination_address then
      return v_existing.id;
    end if;
    raise exception 'This idempotency key was already used with different withdrawal details.';
  end if;

  select coalesce(sum(l.credit_minor - l.debit_minor), 0)
    into v_balance
  from public.orbit_ledger_lines l
  join public.orbit_journal_entries e on e.id = l.entry_id
  where l.account_id = v_account.id
    and e.status = 'posted'
    and e.currency_code = 'ORB';

  -- Pending/approved/in-flight requests reserve capacity, but do not debit the ledger.
  select coalesce(sum(w.source_amount_minor), 0)
    into v_reserved
  from public.orbit_ton_withdrawal_requests w
  where w.source_account_id = v_account.id
    and w.status in ('pending_review','approved','processing','submitted');

  if v_balance - v_reserved < p_source_amount_minor then
    raise exception 'Insufficient available ORB after existing withdrawal requests.';
  end if;

  insert into public.orbit_ton_withdrawal_requests (
    owner_id, source_account_id, destination_address,
    source_amount_minor, requested_destination_nano, status, idempotency_key
  ) values (
    v_owner_id, v_account.id, p_destination_address,
    p_source_amount_minor, p_requested_destination_nano, 'pending_review', p_idempotency_key
  ) returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) to authenticated;

comment on table public.orbit_ton_withdrawal_requests is
  'Owner-scoped TON withdrawal requests. Pending requests reserve ORB availability but do not debit ORB or submit a blockchain transaction.';
comment on function public.orbit_request_ton_withdrawal(uuid, bigint, bigint, text, text) is
  'Creates an idempotent pending-review request after locking and checking the caller-owned active ORB account. No funds are moved.';
