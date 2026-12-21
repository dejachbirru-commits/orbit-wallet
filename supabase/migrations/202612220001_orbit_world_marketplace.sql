alter table public.orbit_internal_workflows
  drop constraint if exists orbit_internal_workflows_workflow_type_check;

alter table public.orbit_internal_workflows
  add constraint orbit_internal_workflows_workflow_type_check
  check (workflow_type = any (array[
    'receive_request'::text,
    'fx_quote'::text,
    'lend_offer'::text,
    'borrow_request'::text,
    'aid_fund'::text,
    'exchange_offer'::text,
    'purchase_listing'::text,
    'spend_request'::text
  ]));

comment on constraint orbit_internal_workflows_workflow_type_check on public.orbit_internal_workflows
  is 'Allows ORBIT internal marketplace purchase listings and spend requests; these records do not themselves settle funds.';
