-- ORBIT linked-wallet identity registry and one-way debit authorization.
-- Verification delivery is intentionally separate: never trust caller-supplied OTPs.
create table if not exists public.orbit_wallet_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  phone_e164 text not null,
  telegram_user_id bigint not null,
  telegram_username text,
  status text not null default 'PENDING' check (status in ('PENDING','VERIFIED','REVOKED')),
  direction_policy text not null default 'ORBIT_DEBIT_ONLY' check (direction_policy = 'ORBIT_DEBIT_ONLY'),
  phone_verified_at timestamptz,
  telegram_verified_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orbit_wallet_links_phone_e164 check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  constraint orbit_wallet_links_telegram_id check (telegram_user_id > 0),
  constraint orbit_wallet_links_verified_consistency check (
    (status = 'VERIFIED' and phone_verified_at is not null and telegram_verified_at is not null and verified_at is not null)
    or status <> 'VERIFIED'
  ),
  unique(owner_id, account_id),
  unique(phone_e164),
  unique(telegram_user_id)
);
create index if not exists orbit_wallet_links_owner_idx on public.orbit_wallet_links(owner_id,status);
alter table public.orbit_wallet_links enable row level security;
drop policy if exists orbit_wallet_links_owner_read on public.orbit_wallet_links;
create policy orbit_wallet_links_owner_read on public.orbit_wallet_links for select to authenticated using ((select auth.uid()) = owner_id);
revoke all on public.orbit_wallet_links from anon, authenticated;
grant select on public.orbit_wallet_links to authenticated;
grant all on public.orbit_wallet_links to service_role;

create table if not exists public.orbit_wallet_link_challenges (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.orbit_wallet_links(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  phone_code_hash text not null,
  telegram_code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 8),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(link_id)
);
alter table public.orbit_wallet_link_challenges enable row level security;
revoke all on public.orbit_wallet_link_challenges from anon, authenticated;
grant all on public.orbit_wallet_link_challenges to service_role;

create table if not exists public.orbit_wallet_link_debit_checks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid references public.orbit_wallet_links(id) on delete restrict,
  account_id uuid not null references public.orbit_accounts(id) on delete restrict,
  idempotency_key text not null,
  source_type text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency_code text not null,
  decision text not null check (decision in ('ALLOWED','DENIED')),
  reason text not null,
  created_at timestamptz not null default now(),
  unique(owner_id,idempotency_key)
);
alter table public.orbit_wallet_link_debit_checks enable row level security;
create index if not exists orbit_wallet_link_debit_checks_owner_idx on public.orbit_wallet_link_debit_checks(owner_id,created_at desc);
drop policy if exists orbit_wallet_link_debit_checks_owner_read on public.orbit_wallet_link_debit_checks;
create policy orbit_wallet_link_debit_checks_owner_read on public.orbit_wallet_link_debit_checks for select to authenticated using ((select auth.uid()) = owner_id);
revoke all on public.orbit_wallet_link_debit_checks from anon, authenticated;
grant select on public.orbit_wallet_link_debit_checks to authenticated;
grant all on public.orbit_wallet_link_debit_checks to service_role;

create or replace function public.orbit_check_linked_wallet_debit(
  p_owner_id uuid, p_account_id uuid, p_phone_e164 text, p_telegram_user_id bigint,
  p_source_type text, p_amount_minor bigint, p_currency_code text, p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_link public.orbit_wallet_links%rowtype; v_account public.orbit_accounts%rowtype; v_existing public.orbit_wallet_link_debit_checks%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then raise exception 'invalid_debit_request' using errcode='22023'; end if;
  if p_source_type is null or upper(p_source_type) not like 'ORBIT\_%' escape '\' then raise exception 'untrusted_debit_source' using errcode='42501'; end if;
  select * into v_existing from public.orbit_wallet_link_debit_checks where owner_id=p_owner_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.account_id <> p_account_id or v_existing.amount_minor <> p_amount_minor or v_existing.currency_code <> upper(p_currency_code) or v_existing.source_type <> upper(p_source_type) then raise exception 'idempotency_conflict' using errcode='23505'; end if;
    return jsonb_build_object('allowed',v_existing.decision='ALLOWED','replay',true,'decision',v_existing.decision,'reason',v_existing.reason,'check_id',v_existing.id,'execution_created',false);
  end if;
  select * into v_account from public.orbit_accounts where id=p_account_id and owner_id=p_owner_id and upper(status)='ACTIVE' for update;
  if not found then raise exception 'owned_active_account_required' using errcode='42501'; end if;
  if upper(v_account.currency_code) <> upper(p_currency_code) then raise exception 'currency_mismatch' using errcode='22023'; end if;
  select * into v_link from public.orbit_wallet_links where owner_id=p_owner_id and account_id=p_account_id and status='VERIFIED' and direction_policy='ORBIT_DEBIT_ONLY' and phone_e164=p_phone_e164 and telegram_user_id=p_telegram_user_id for update;
  if not found then
    insert into public.orbit_wallet_link_debit_checks(owner_id,link_id,account_id,idempotency_key,source_type,amount_minor,currency_code,decision,reason)
    values(p_owner_id,null,p_account_id,p_idempotency_key,upper(p_source_type),p_amount_minor,upper(p_currency_code),'DENIED','verified_phone_and_telegram_pair_required')
    returning * into v_existing;
    return jsonb_build_object('allowed',false,'replay',false,'decision','DENIED','reason',v_existing.reason,'check_id',v_existing.id,'execution_created',false);
  end if;
  insert into public.orbit_wallet_link_debit_checks(owner_id,link_id,account_id,idempotency_key,source_type,amount_minor,currency_code,decision,reason)
  values(p_owner_id,v_link.id,p_account_id,p_idempotency_key,upper(p_source_type),p_amount_minor,upper(p_currency_code),'ALLOWED','verified_ORBIT_DEBIT_ONLY_link')
  returning * into v_existing;
  return jsonb_build_object('allowed',true,'replay',false,'decision','ALLOWED','reason',v_existing.reason,'check_id',v_existing.id,'execution_created',false);
end;
$$;
revoke all on function public.orbit_check_linked_wallet_debit(uuid,uuid,text,bigint,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.orbit_check_linked_wallet_debit(uuid,uuid,text,bigint,text,bigint,text,text) to service_role;
