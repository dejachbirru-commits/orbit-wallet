-- Minimal Supabase-compatible fixture for the marketplace lifecycle migration.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end $$;

create schema if not exists auth;
grant usage on schema auth to authenticated;
create table auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated;

create table public.orbit_internal_workflows (
  id uuid primary key,
  owner_id uuid not null,
  counterparty_id uuid,
  workflow_type text not null,
  terms jsonb not null default '{}'::jsonb,
  currency_code text not null,
  amount_minor bigint,
  status text not null,
  title text not null,
  updated_at timestamptz not null default now()
);

create table public.orbit_journal_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  reference text not null,
  status text not null
);

create table public.orbit_accounts (
  id uuid primary key,
  owner_id uuid not null,
  currency_code text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create or replace function public.orbit_transfer_orb(
  p_sender_account uuid,
  p_recipient_account uuid,
  p_amount_minor bigint,
  p_reference text,
  p_memo text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_owner uuid;
  v_entry uuid;
begin
  select owner_id into v_owner from public.orbit_accounts where id = p_sender_account;
  if v_owner is null then raise exception 'sender account missing'; end if;
  insert into public.orbit_journal_entries(owner_id, reference, status)
  values (v_owner, 'ORB-XFER:' || p_reference, 'posted')
  returning id into v_entry;
  return v_entry;
end;
$$;
