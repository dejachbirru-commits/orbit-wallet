create or replace function public.orbit_get_monetary_engine_status()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_control public.orbit_issuance_control%rowtype;
  v_verified_reserve numeric(30,2);
  v_pending_requests integer;
  v_approval_records integer;
  v_issuance_records integer;
  v_active_approvers integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_control
  from public.orbit_issuance_control
  where control_key = 'ORB_INITIAL_ISSUANCE';

  select coalesce(sum(verified_amount_etb), 0) into v_verified_reserve
  from public.orbit_etb_reserve_verifications
  where verification_status = 'verified'
    and (valid_until is null or valid_until > now());

  select count(*) into v_pending_requests
  from public.orbit_issuance_requests where request_status = 'pending';
  select count(*) into v_approval_records from public.orbit_issuance_approvals;
  select count(*) into v_issuance_records from public.orbit_treasury_issuances;
  select count(*) into v_active_approvers
  from public.orbit_issuance_approver_roles where active = true;

  return jsonb_build_object(
    'platform','ORBIT',
    'primary_wallet_denomination','ETB',
    'issuance_framework','legacy ORB initial-issuance control; not ETB legal-tender issuance',
    'issuance_unit_code','ORB',
    'workflow_enabled',coalesce(v_control.workflow_enabled,false),
    'execution_enabled',coalesce(v_control.execution_enabled,false),
    'required_independent_approvals',coalesce(v_control.required_independent_approvals,2),
    'maximum_lifetime_issuance_units',coalesce(v_control.maximum_lifetime_issuance_units,0),
    'one_time_executed',coalesce(v_control.one_time_executed,false),
    'pending_requests',v_pending_requests,
    'approval_records',v_approval_records,
    'treasury_issuance_records',v_issuance_records,
    'active_approvers',v_active_approvers,
    'verified_etb_reserves',v_verified_reserve,
    'reserve_status',case when v_verified_reserve > 0 then 'verified_records_present' else 'no_verified_reserve_records' end,
    'spendable_balance_source','verified_posted_etb_ledger_only',
    'money_created_by_status_query',false
  );
end;
$$;

revoke all on function public.orbit_get_monetary_engine_status() from public, anon;
grant execute on function public.orbit_get_monetary_engine_status() to authenticated;
