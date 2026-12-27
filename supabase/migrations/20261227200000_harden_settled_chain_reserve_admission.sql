create or replace function public.orbit_guard_verified_chain_reserve_asset()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  e public.orbit_ton_deposit_events%rowtype;
  expected_amount numeric;
  expected_decimals integer;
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
       or e.status <> 'settled' then
      raise exception 'Reserve admission requires a settled successful chain deposit with matching immutable evidence';
    end if;

    if e.asset_code = 'TON' then
      expected_decimals := 9;
    elsif e.asset_code = 'USDT' then
      expected_decimals := 6;
    else
      raise exception 'Unsupported chain reserve asset';
    end if;

    expected_amount := e.amount_atomic / power(10::numeric, expected_decimals);

    if upper(trim(new.asset_currency)) <> e.asset_code
       or new.reported_amount <> expected_amount then
      raise exception 'Reserve reported amount and currency must exactly match the settled chain deposit';
    end if;

    -- No price oracle is connected, so a chain deposit cannot self-assert a USD valuation.
    if new.usd_equivalent <> 0 then
      raise exception 'USD equivalent must remain zero until independently verified pricing evidence is integrated';
    end if;
  end if;
  return new;
end;
$function$;

create or replace view public.orbit_verified_reserve_position_v
with (security_invoker = true)
as
with chain_positions as (
  select
    e.asset_code as asset_currency,
    count(*)::bigint as verified_record_count,
    coalesce(sum(e.amount_atomic / power(10::numeric,
      case when e.asset_code = 'TON' then 9 else 6 end)), 0::numeric) as verified_amount,
    'TON Mainnet'::text as reserve_network
  from public.orbit_reserve_assets a
  join public.orbit_ton_deposit_events e on e.id = a.chain_deposit_event_id
  where a.verification_status = 'verified'
    and e.chain_success is true
    and e.status = 'settled'
    and a.chain_network = '-239'
    and a.chain_asset_code = e.asset_code
    and a.chain_transaction_hash = e.transaction_hash
    and a.chain_transaction_lt = e.transaction_lt
    and a.chain_treasury_address = e.treasury_address
    and a.chain_amount_atomic = e.amount_atomic
  group by e.asset_code
),
etb_positions as (
  select
    'ETB'::text as asset_currency,
    count(*)::bigint as verified_record_count,
    coalesce(sum(v.verified_amount_etb), 0::numeric) as verified_amount,
    'Independent custodian verification'::text as reserve_network
  from public.orbit_etb_reserve_verifications v
  where v.verification_status = 'verified'
    and v.verified_at is not null
    and v.valid_until is not null
    and v.valid_until > now()
)
select asset_currency, verified_record_count, verified_amount, reserve_network,
       now() as calculated_at
from chain_positions
union all
select asset_currency, verified_record_count, verified_amount, reserve_network,
       now() as calculated_at
from etb_positions
where verified_record_count > 0;

revoke all on public.orbit_verified_reserve_position_v from anon, authenticated;
grant select on public.orbit_verified_reserve_position_v to service_role;
comment on view public.orbit_verified_reserve_position_v is
'Read-only reserve position report. TON/USDT amounts count only after a successful deposit is explicitly marked settled and admitted with exact atomic-unit matching. ETB amounts count only while independent verification is current. No USD conversion or ORB backing is inferred.';
