-- Integration test for ORBIT marketplace order lifecycle.
insert into auth.users(id) values
 ('10000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002');

insert into public.orbit_accounts(id,owner_id,currency_code,status) values
 ('10000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','ORB','active'),
 ('20000000-0000-4000-8000-000000000022','20000000-0000-4000-8000-000000000002','ORB','active');

insert into public.orbit_internal_workflows(
 id,owner_id,counterparty_id,workflow_type,terms,currency_code,amount_minor,status,title
) values
 ('30000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  'spend_request','{"request_kind":"marketplace_purchase"}','ORB',12500,'accepted','Integration test order'),
 ('40000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  'spend_request','{"request_kind":"marketplace_purchase"}','ORB',2500,'accepted','Disputed test order');

begin;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.orbit_complete_marketplace_purchase('30000000-0000-4000-8000-000000000003');
-- A retry must return the same posted journal entry and not duplicate the order.
select public.orbit_complete_marketplace_purchase('30000000-0000-4000-8000-000000000003');
reset role;

do $$ begin
  if (select count(*) from public.orbit_marketplace_orders
      where workflow_id='30000000-0000-4000-8000-000000000003') <> 1 then
    raise exception 'idempotent checkout did not create exactly one order';
  end if;
  if (select count(*) from public.orbit_marketplace_order_events
      where event_type='payment_settled') <> 1 then
    raise exception 'payment event missing or duplicated';
  end if;
  if has_table_privilege('authenticated','public.orbit_marketplace_orders','INSERT')
     or has_table_privilege('authenticated','public.orbit_marketplace_orders','UPDATE')
     or has_table_privilege('authenticated','public.orbit_marketplace_order_events','INSERT') then
    raise exception 'authenticated users unexpectedly have direct write access';
  end if;
end $$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
set local role authenticated;
select public.orbit_mark_marketplace_order_fulfilled(
 (select id from public.orbit_marketplace_orders where workflow_id='30000000-0000-4000-8000-000000000003'),'Parcel dispatched; tracking code TEST-001'
);
reset role;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.orbit_confirm_marketplace_order((select id from public.orbit_marketplace_orders where workflow_id='30000000-0000-4000-8000-000000000003'));
reset role;

do $$ begin
  if (select status from public.orbit_marketplace_orders
      where workflow_id='30000000-0000-4000-8000-000000000003') <> 'completed' then
    raise exception 'buyer confirmation did not complete order';
  end if;
  if (select count(*) from public.orbit_marketplace_order_events
      where order_id=(select id from public.orbit_marketplace_orders
        where workflow_id='30000000-0000-4000-8000-000000000003')) <> 3 then
    raise exception 'expected payment, fulfilment and confirmation events';
  end if;
end $$;

-- Second order exercises the buyer dispute path.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.orbit_complete_marketplace_purchase('40000000-0000-4000-8000-000000000004');
select public.orbit_dispute_marketplace_order(
 (select id from public.orbit_marketplace_orders where workflow_id='40000000-0000-4000-8000-000000000004'),'The delivered item did not match the listing.'
);
reset role;

do $$ begin
  if (select status from public.orbit_marketplace_orders
      where workflow_id='40000000-0000-4000-8000-000000000004') <> 'disputed' then
    raise exception 'buyer dispute was not recorded';
  end if;
  if (select count(*) from public.orbit_marketplace_order_events
      where event_type='buyer_disputed') <> 1 then
    raise exception 'dispute event missing';
  end if;
end $$;

rollback;
