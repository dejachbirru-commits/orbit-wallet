-- ORBIT marketplace order lifecycle.
-- Adds fulfilment, buyer confirmation and dispute history after the existing
-- atomic ORB purchase settlement. This migration does not move or revalue ORB.

create table if not exists public.orbit_marketplace_orders (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null unique
    references public.orbit_internal_workflows(id) on delete restrict,
  buyer_id uuid not null references auth.users(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  payment_entry_id uuid not null references public.orbit_journal_entries(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency_code text not null default 'ORB' check (currency_code = 'ORB'),
  status text not null default 'paid'
    check (status in ('paid', 'fulfilled', 'completed', 'disputed')),
  seller_fulfilment_note text,
  dispute_reason text,
  paid_at timestamptz not null default now(),
  fulfilled_at timestamptz,
  completed_at timestamptz,
  disputed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint orbit_marketplace_order_distinct_parties check (buyer_id <> seller_id),
  constraint orbit_marketplace_order_fulfilment_note_length
    check (seller_fulfilment_note is null or char_length(seller_fulfilment_note) <= 1000),
  constraint orbit_marketplace_order_dispute_reason_length
    check (dispute_reason is null or char_length(dispute_reason) between 1 and 2000)
);

create index if not exists orbit_marketplace_orders_buyer_recent
  on public.orbit_marketplace_orders (buyer_id, paid_at desc);
create index if not exists orbit_marketplace_orders_seller_recent
  on public.orbit_marketplace_orders (seller_id, paid_at desc);

create table if not exists public.orbit_marketplace_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orbit_marketplace_orders(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null
    check (event_type in ('payment_settled', 'seller_fulfilled', 'buyer_confirmed', 'buyer_disputed')),
  note text,
  created_at timestamptz not null default now(),
  constraint orbit_marketplace_order_event_note_length
    check (note is null or char_length(note) <= 2000)
);

create index if not exists orbit_marketplace_order_events_order_recent
  on public.orbit_marketplace_order_events (order_id, created_at);

create unique index if not exists orbit_marketplace_order_one_event_type
  on public.orbit_marketplace_order_events (order_id, event_type);

alter table public.orbit_marketplace_orders enable row level security;
alter table public.orbit_marketplace_order_events enable row level security;

drop policy if exists "Order participants can read marketplace orders"
  on public.orbit_marketplace_orders;
create policy "Order participants can read marketplace orders"
  on public.orbit_marketplace_orders
  for select to authenticated
  using (auth.uid() = buyer_id or auth.uid() = seller_id);

drop policy if exists "Order participants can read marketplace order events"
  on public.orbit_marketplace_order_events;
create policy "Order participants can read marketplace order events"
  on public.orbit_marketplace_order_events
  for select to authenticated
  using (
    exists (
      select 1 from public.orbit_marketplace_orders o
      where o.id = order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

revoke all on table public.orbit_marketplace_orders from public, anon;
revoke all on table public.orbit_marketplace_order_events from public, anon;
grant select on public.orbit_marketplace_orders to authenticated;
grant select on public.orbit_marketplace_order_events to authenticated;

-- Replaces the earlier purchase function so a successfully posted payment
-- creates its corresponding order record in the same database transaction.
create or replace function public.orbit_complete_marketplace_purchase(p_workflow_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_buyer uuid := auth.uid();
  v_workflow public.orbit_internal_workflows%rowtype;
  v_buyer_account uuid;
  v_seller_account uuid;
  v_entry_id uuid;
  v_reference text;
  v_order_id uuid;
begin
  if v_buyer is null then
    raise exception 'Authentication is required.';
  end if;
  if p_workflow_id is null then
    raise exception 'A marketplace purchase request is required.';
  end if;

  select * into v_workflow
  from public.orbit_internal_workflows
  where id = p_workflow_id
  for update;

  if not found or v_workflow.owner_id <> v_buyer
     or v_workflow.workflow_type <> 'spend_request'
     or coalesce(v_workflow.terms->>'request_kind','') <> 'marketplace_purchase'
     or v_workflow.currency_code <> 'ORB'
     or v_workflow.amount_minor is null or v_workflow.amount_minor <= 0
     or v_workflow.counterparty_id is null
  then
    raise exception 'This is not a valid ORB marketplace purchase request owned by you.';
  end if;

  v_reference := 'purchase:' || v_workflow.id::text;

  if v_workflow.status = 'completed' then
    select id into v_entry_id
    from public.orbit_journal_entries
    where owner_id = v_buyer
      and reference = 'ORB-XFER:' || v_reference
      and status = 'posted';
    if v_entry_id is null then
      raise exception 'Purchase is marked completed but its ledger transfer was not found. Contact ORBIT support.';
    end if;
  else
    if v_workflow.status <> 'accepted' then
      raise exception 'The seller must accept the purchase request before payment.';
    end if;

    select id into v_buyer_account
    from public.orbit_accounts
    where owner_id = v_buyer and currency_code = 'ORB' and status = 'active'
    order by created_at
    limit 1
    for update;

    if v_buyer_account is null then
      raise exception 'Create an active ORB wallet before paying.';
    end if;

    select id into v_seller_account
    from public.orbit_accounts
    where owner_id = v_workflow.counterparty_id
      and currency_code = 'ORB' and status = 'active'
    order by created_at
    limit 1
    for update;

    if v_seller_account is null then
      raise exception 'The seller must create an active ORB wallet before payment.';
    end if;

    v_entry_id := public.orbit_transfer_orb(
      v_buyer_account,
      v_seller_account,
      v_workflow.amount_minor,
      v_reference,
      'Marketplace purchase: ' || left(v_workflow.title, 400)
    );

    update public.orbit_internal_workflows
    set status = 'completed', updated_at = now()
    where id = v_workflow.id
      and owner_id = v_buyer
      and status = 'accepted';

    if not found then
      raise exception 'Purchase status changed before settlement. No payment was completed.';
    end if;
  end if;

  insert into public.orbit_marketplace_orders (
    workflow_id, buyer_id, seller_id, payment_entry_id,
    amount_minor, currency_code, status
  )
  values (
    v_workflow.id, v_buyer, v_workflow.counterparty_id, v_entry_id,
    v_workflow.amount_minor, 'ORB', 'paid'
  )
  on conflict (workflow_id) do nothing
  returning id into v_order_id;

  if v_order_id is null then
    select id into v_order_id
    from public.orbit_marketplace_orders
    where workflow_id = v_workflow.id;
  end if;

  if v_order_id is null then
    raise exception 'Payment exists but its marketplace order record could not be created.';
  end if;

  insert into public.orbit_marketplace_order_events(order_id, actor_id, event_type, note)
  values (v_order_id, v_buyer, 'payment_settled', 'ORB marketplace payment posted to the internal ledger.')
  on conflict (order_id, event_type) do nothing;

  return v_entry_id;
end;
$function$;

revoke all on function public.orbit_complete_marketplace_purchase(uuid) from public, anon;
grant execute on function public.orbit_complete_marketplace_purchase(uuid) to authenticated;

create or replace function public.orbit_mark_marketplace_order_fulfilled(
  p_order_id uuid,
  p_fulfilment_note text default ''
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_actor uuid := auth.uid();
  v_order public.orbit_marketplace_orders%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication is required.';
  end if;
  if p_order_id is null or length(coalesce(p_fulfilment_note, '')) > 1000 then
    raise exception 'Provide a valid order and a fulfilment note of at most 1000 characters.';
  end if;

  select * into v_order
  from public.orbit_marketplace_orders
  where id = p_order_id
  for update;

  if not found or v_order.seller_id <> v_actor then
    raise exception 'Order not found or you are not its seller.';
  end if;
  if v_order.status <> 'paid' then
    raise exception 'Only paid, undisputed orders can be marked fulfilled.';
  end if;

  update public.orbit_marketplace_orders
  set status = 'fulfilled',
      seller_fulfilment_note = nullif(btrim(coalesce(p_fulfilment_note, '')), ''),
      fulfilled_at = now(),
      updated_at = now()
  where id = p_order_id and seller_id = v_actor and status = 'paid';

  if not found then
    raise exception 'Order changed before fulfilment could be recorded.';
  end if;

  insert into public.orbit_marketplace_order_events(order_id, actor_id, event_type, note)
  values (p_order_id, v_actor, 'seller_fulfilled', nullif(btrim(coalesce(p_fulfilment_note, '')), ''));

  return p_order_id;
end;
$function$;

revoke all on function public.orbit_mark_marketplace_order_fulfilled(uuid, text) from public, anon;
grant execute on function public.orbit_mark_marketplace_order_fulfilled(uuid, text) to authenticated;

create or replace function public.orbit_confirm_marketplace_order(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_actor uuid := auth.uid();
  v_order public.orbit_marketplace_orders%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication is required.';
  end if;

  select * into v_order
  from public.orbit_marketplace_orders
  where id = p_order_id
  for update;

  if not found or v_order.buyer_id <> v_actor then
    raise exception 'Order not found or you are not its buyer.';
  end if;
  if v_order.status <> 'fulfilled' then
    raise exception 'The seller must record fulfilment before buyer confirmation.';
  end if;

  update public.orbit_marketplace_orders
  set status = 'completed', completed_at = now(), updated_at = now()
  where id = p_order_id and buyer_id = v_actor and status = 'fulfilled';

  if not found then
    raise exception 'Order changed before confirmation could be recorded.';
  end if;

  insert into public.orbit_marketplace_order_events(order_id, actor_id, event_type, note)
  values (p_order_id, v_actor, 'buyer_confirmed', 'Buyer confirmed receipt or completion.');

  return p_order_id;
end;
$function$;

revoke all on function public.orbit_confirm_marketplace_order(uuid) from public, anon;
grant execute on function public.orbit_confirm_marketplace_order(uuid) to authenticated;

create or replace function public.orbit_dispute_marketplace_order(
  p_order_id uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_actor uuid := auth.uid();
  v_order public.orbit_marketplace_orders%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_actor is null then
    raise exception 'Authentication is required.';
  end if;
  if v_reason = '' or char_length(v_reason) > 2000 then
    raise exception 'A dispute reason between 1 and 2000 characters is required.';
  end if;

  select * into v_order
  from public.orbit_marketplace_orders
  where id = p_order_id
  for update;

  if not found or v_order.buyer_id <> v_actor then
    raise exception 'Order not found or you are not its buyer.';
  end if;
  if v_order.status not in ('paid', 'fulfilled') then
    raise exception 'Only paid or fulfilled orders can be disputed.';
  end if;

  update public.orbit_marketplace_orders
  set status = 'disputed', dispute_reason = v_reason,
      disputed_at = now(), updated_at = now()
  where id = p_order_id and buyer_id = v_actor
    and status in ('paid', 'fulfilled');

  if not found then
    raise exception 'Order changed before the dispute could be recorded.';
  end if;

  insert into public.orbit_marketplace_order_events(order_id, actor_id, event_type, note)
  values (p_order_id, v_actor, 'buyer_disputed', v_reason);

  return p_order_id;
end;
$function$;

revoke all on function public.orbit_dispute_marketplace_order(uuid, text) from public, anon;
grant execute on function public.orbit_dispute_marketplace_order(uuid, text) to authenticated;

comment on table public.orbit_marketplace_orders is
  'Internal ORBIT marketplace fulfilment record created only after an ORB purchase ledger transfer is posted. Does not represent external cash.';
comment on table public.orbit_marketplace_order_events is
  'Participant-readable, append-only marketplace order lifecycle events.';
comment on function public.orbit_mark_marketplace_order_fulfilled(uuid, text) is
  'Seller records fulfilment for a paid marketplace order; does not move funds.';
comment on function public.orbit_confirm_marketplace_order(uuid) is
  'Buyer confirms fulfilment; does not move funds.';
comment on function public.orbit_dispute_marketplace_order(uuid, text) is
  'Buyer opens a dispute on a paid or fulfilled order; does not reverse or move funds.';
