create or replace view public.orbit_orb_reconciliation_v
with (security_invoker = true)
as
with wallet_liabilities as (
  select
    coalesce(sum(
      case
        when lower(coalesce(b.normal_balance, a.normal_balance, 'credit')) = 'credit'
          then coalesce(b.total_credits_minor, 0) - coalesce(b.total_debits_minor, 0)
        else coalesce(b.total_debits_minor, 0) - coalesce(b.total_credits_minor, 0)
      end
    ), 0) as net_wallet_liabilities_minor,
    count(*) filter (where
      case
        when lower(coalesce(b.normal_balance, a.normal_balance, 'credit')) = 'credit'
          then coalesce(b.total_credits_minor, 0) - coalesce(b.total_debits_minor, 0)
        else coalesce(b.total_debits_minor, 0) - coalesce(b.total_credits_minor, 0)
      end > 0
    ) as liability_account_count
  from public.orbit_account_balances b
  join public.orbit_accounts a on a.id = b.account_id
  where b.currency_code = 'ORB'
    and lower(coalesce(b.account_class, a.account_class, '')) = 'liability'
),
reserve_assets as (
  select
    count(*) filter (where lower(coalesce(verification_status, '')) = 'verified') as verified_asset_records,
    count(*) as total_asset_records
  from public.orbit_reserve_assets
),
etb_verifications as (
  select
    count(*) filter (
      where lower(coalesce(verification_status, '')) = 'verified'
        and (valid_until is null or valid_until > now())
    ) as current_verified_etb_records,
    coalesce(sum(verified_amount_etb) filter (
      where lower(coalesce(verification_status, '')) = 'verified'
        and (valid_until is null or valid_until > now())
    ), 0) as current_verified_etb_amount,
    count(*) as total_etb_verification_records
  from public.orbit_etb_reserve_verifications
)
select
  r.currency_code,
  r.max_supply_units,
  r.circulating_supply_units,
  r.issuance_enabled,
  r.valuation_status,
  r.reserve_status,
  r.reserve_target_currency,
  r.reserve_target_amount,
  r.verified_reserve_amount,
  coalesce(w.net_wallet_liabilities_minor, 0) as net_wallet_liabilities_minor,
  coalesce(w.net_wallet_liabilities_minor, 0) / 100 as net_wallet_liabilities_units,
  coalesce(w.liability_account_count, 0) as liability_account_count,
  coalesce(a.verified_asset_records, 0) as verified_asset_records,
  coalesce(a.total_asset_records, 0) as total_asset_records,
  coalesce(e.current_verified_etb_records, 0) as current_verified_etb_records,
  coalesce(e.current_verified_etb_amount, 0) as current_verified_etb_amount,
  coalesce(e.total_etb_verification_records, 0) as total_etb_verification_records,
  case
    when (coalesce(w.net_wallet_liabilities_minor, 0) / 100) > r.max_supply_units
      then (coalesce(w.net_wallet_liabilities_minor, 0) / 100) - r.max_supply_units
    else 0
  end as wallet_liabilities_above_registered_cap_units,
  now() as calculated_at
from public.orbit_currency_registry r
cross join wallet_liabilities w
cross join reserve_assets a
cross join etb_verifications e
where r.currency_code = 'ORB';

comment on view public.orbit_orb_reconciliation_v is
'Read-only ORB supply, liability, and reserve reconciliation. Reports recorded ledger balances separately from verified reserve evidence; it does not establish market value or redemption capacity.';
