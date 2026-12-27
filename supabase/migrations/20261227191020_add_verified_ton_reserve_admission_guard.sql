alter table public.orbit_reserve_assets
  add column if not exists chain_deposit_event_id uuid,
  add column if not exists chain_network text,
  add column if not exists chain_asset_code text,
  add column if not exists chain_transaction_hash text,
  add column if not exists chain_transaction_lt text,
  add column if not exists chain_treasury_address text,
  add column if not exists chain_amount_atomic numeric,
  add column if not exists chain_verification_provider text,
  add column if not exists chain_verification_reference text,
  add column if not exists chain_verification_checked_at timestamptz;

alter table public.orbit_reserve_assets
  add constraint orbit_reserve_assets_chain_event_fk
  foreign key (chain_deposit_event_id)
  references public.orbit_ton_deposit_events(id)
  on delete restrict;

create unique index orbit_reserve_assets_chain_event_uidx
  on public.orbit_reserve_assets(chain_deposit_event_id)
  where chain_deposit_event_id is not null;

create or replace function public.orbit_guard_verified_chain_reserve_asset()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  e public.orbit_ton_deposit_events%rowtype;
begin
  if new.verification_status = 'verified' then
    if new.chain_deposit_event_id is null
       or new.chain_network is null
       or new.chain_asset_code is null
       or new.chain_transaction_hash is null
       or new.chain_transaction_lt is null
       or new.chain_treasury_address is null
       or new.chain_amount_atomic is null
       or new.chain_verification_provider is null
       or new.chain_verification_reference is null
       or new.chain_verification_checked_at is null
       or new.verified_at is null
       or new.verified_by is null
       or new.evidence_reference is null then
      raise exception 'Verified chain reserve assets require complete chain evidence';
    end if;

    select * into e
    from public.orbit_ton_deposit_events
    where id = new.chain_deposit_event_id
    for key share;

    if not found
       or e.chain_success is not true
       or e.network <> new.chain_network
       or e.asset_code <> new.chain_asset_code
       or e.transaction_hash <> new.chain_transaction_hash
       or e.transaction_lt <> new.chain_transaction_lt
       or e.treasury_address <> new.chain_treasury_address
       or e.amount_atomic <> new.chain_amount_atomic
       or e.amount_atomic <= 0
       or e.status not in ('detected_unsettled','verified','settled') then
      raise exception 'Chain reserve evidence does not match a successful detected deposit';
    end if;

    if upper(trim(new.asset_currency)) <> upper(trim(e.asset_code)) then
      raise exception 'Reserve asset currency must match the chain deposit asset';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orbit_guard_verified_chain_reserve_asset_trg
  on public.orbit_reserve_assets;
create trigger orbit_guard_verified_chain_reserve_asset_trg
before insert or update on public.orbit_reserve_assets
for each row execute function public.orbit_guard_verified_chain_reserve_asset();

create or replace view public.orbit_chain_reserve_admission_v
with (security_invoker = true)
as
select
  a.id as reserve_asset_id,
  a.asset_type,
  a.institution_name,
  a.asset_currency,
  a.reported_amount,
  a.usd_equivalent,
  a.verification_status,
  a.verified_at,
  a.verified_by,
  a.chain_network,
  a.chain_asset_code,
  a.chain_transaction_hash,
  a.chain_transaction_lt,
  a.chain_treasury_address,
  a.chain_amount_atomic,
  a.chain_verification_provider,
  a.chain_verification_reference,
  a.chain_verification_checked_at,
  e.id as deposit_event_id,
  e.owner_id,
  e.sender_address,
  e.transaction_utime,
  e.chain_success,
  e.status as deposit_event_status
from public.orbit_reserve_assets a
join public.orbit_ton_deposit_events e
  on e.id = a.chain_deposit_event_id
where a.verification_status = 'verified'
  and e.chain_success = true;

comment on view public.orbit_chain_reserve_admission_v is
'Read-only chain reserve admission register. Includes only reserve assets linked to successful TON deposit events with matching immutable transaction identity and amount. It does not establish fiat conversion, market value, redemption, or ORB issuance.';
