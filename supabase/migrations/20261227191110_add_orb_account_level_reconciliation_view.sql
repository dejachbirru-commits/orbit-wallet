create or replace view public.orbit_orb_account_reconciliation_v
with (security_invoker = true)
as
with balances as (
  select
    a.id as account_id,
    a.account_type,
    a.account_class,
    a.normal_balance,
    a.account_code,
    b.currency_code,
    coalesce(b.total_debits_minor,0) as total_debits_minor,
    coalesce(b.total_credits_minor,0) as total_credits_minor,
    case
      when lower(coalesce(b.normal_balance,a.normal_balance,'credit'))='credit'
        then coalesce(b.total_credits_minor,0)-coalesce(b.total_debits_minor,0)
      else coalesce(b.total_debits_minor,0)-coalesce(b.total_credits_minor,0)
    end as net_balance_minor
  from public.orbit_account_balances b
  join public.orbit_accounts a on a.id=b.account_id
  where b.currency_code='ORB'
    and lower(coalesce(b.account_class,a.account_class,''))='liability'
),
ranked as (
  select *,
    sum(greatest(net_balance_minor,0)) over (
      order by net_balance_minor desc, account_id
      rows between unbounded preceding and current row
    ) as cumulative_positive_minor
  from balances
)
select
  account_id,
  account_type,
  account_class,
  account_code,
  currency_code,
  total_debits_minor,
  total_credits_minor,
  net_balance_minor,
  net_balance_minor / 100 as net_balance_orb,
  greatest(net_balance_minor,0) as positive_liability_minor,
  case
    when net_balance_minor <= 0 then 0
    else least(net_balance_minor, greatest(300000000000000 - (cumulative_positive_minor-net_balance_minor),0))
  end as within_registered_3t_cap_minor,
  greatest(net_balance_minor,0) -
    case
      when net_balance_minor <= 0 then 0
      else least(net_balance_minor, greatest(300000000000000 - (cumulative_positive_minor-net_balance_minor),0))
    end as above_registered_3t_cap_minor
from ranked;

comment on view public.orbit_orb_account_reconciliation_v is
'Read-only account-level ORB liability reconciliation. Allocates the registered 3T cap across positive account liabilities in descending balance order for reporting only; it does not alter balances, validate external backing, or authorize issuance/redemption.';

revoke all on public.orbit_orb_account_reconciliation_v from anon, authenticated;