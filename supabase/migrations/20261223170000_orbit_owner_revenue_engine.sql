-- ORBIT Owner Revenue Engine: private owner controls and auditable promotion accounting.
-- No stealth tracking, automatic viewer payouts, or unverified revenue recognition.

create table if not exists public.orbit_revenue_owner_roles (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null default 'owner' check (role = 'owner'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.orbit_revenue_owner_roles(user_id, role, active)
select id, 'owner', true
from auth.users
where lower(email) = lower('brightlove2995@gmail.com')
on conflict (user_id) do update set role = 'owner', active = true;

create table if not exists public.orbit_advertisers (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (length(trim(business_name)) between 2 and 160),
  contact_email text,
  website_url text,
  status text not null default 'prospect' check (status in ('prospect','approved','suspended')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orbit_ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.orbit_advertisers(id) on delete restrict,
  title text not null check (length(trim(title)) between 3 and 160),
  destination_url text not null,
  disclosure_text text not null default 'Sponsored promotion',
  charge_model text not null default 'cpc' check (charge_model in ('cpc','cpm','flat')),
  rate_amount numeric(18,2) not null default 0 check (rate_amount >= 0),
  budget_amount numeric(18,2) not null default 0 check (budget_amount >= 0),
  currency_code text not null default 'ETB' check (currency_code in ('ETB','USD','EUR')),
  status text not null default 'draft' check (status in ('draft','pending_payment','active','paused','completed')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orbit_campaign_dates_valid check (ends_at is null or starts_at is null or ends_at > starts_at),
  constraint orbit_campaign_url_valid check (destination_url ~* '^https?://')
);

create table if not exists public.orbit_ad_click_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.orbit_ad_campaigns(id) on delete restrict,
  event_key uuid not null unique,
  event_type text not null default 'click' check (event_type in ('click')),
  validation_status text not null default 'pending' check (validation_status in ('pending','valid','rejected')),
  member_id uuid references auth.users(id) on delete set null,
  validation_reason text,
  created_at timestamptz not null default now(),
  validated_at timestamptz
);

create table if not exists public.orbit_ad_revenue_ledger (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid references public.orbit_advertisers(id) on delete restrict,
  campaign_id uuid references public.orbit_ad_campaigns(id) on delete restrict,
  source_type text not null check (source_type in ('advertiser_payment','campaign_click_revenue','platform_fee','refund','adjustment')),
  amount numeric(18,2) not null check (amount >= 0),
  currency_code text not null check (currency_code in ('ETB','USD','EUR')),
  status text not null default 'pending_verification' check (status in ('pending_verification','verified','paid','rejected','void')),
  external_reference text,
  evidence_note text,
  created_by uuid not null references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint orbit_revenue_verification_consistent check (
    (status in ('verified','paid') and verified_at is not null and verified_by is not null)
    or status not in ('verified','paid')
  )
);

create table if not exists public.orbit_viewer_reward_liabilities (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references auth.users(id) on delete set null,
  campaign_id uuid references public.orbit_ad_campaigns(id) on delete restrict,
  click_event_id uuid references public.orbit_ad_click_events(id) on delete restrict,
  amount numeric(18,2) not null check (amount >= 0),
  currency_code text not null check (currency_code in ('ETB','USD','EUR','ORB')),
  status text not null default 'pending' check (status in ('pending','approved','paid','void')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  constraint orbit_reward_payment_consistent check ((status = 'paid' and paid_at is not null) or status <> 'paid')
);

create index if not exists orbit_ad_campaigns_advertiser_idx on public.orbit_ad_campaigns(advertiser_id, created_at desc);
create index if not exists orbit_ad_click_events_campaign_idx on public.orbit_ad_click_events(campaign_id, validation_status, created_at desc);
create index if not exists orbit_ad_revenue_ledger_status_idx on public.orbit_ad_revenue_ledger(status, created_at desc);
create index if not exists orbit_viewer_reward_liabilities_status_idx on public.orbit_viewer_reward_liabilities(status, created_at desc);

alter table public.orbit_revenue_owner_roles enable row level security;
alter table public.orbit_advertisers enable row level security;
alter table public.orbit_ad_campaigns enable row level security;
alter table public.orbit_ad_click_events enable row level security;
alter table public.orbit_ad_revenue_ledger enable row level security;
alter table public.orbit_viewer_reward_liabilities enable row level security;

revoke all on public.orbit_revenue_owner_roles, public.orbit_advertisers, public.orbit_ad_campaigns,
  public.orbit_ad_click_events, public.orbit_ad_revenue_ledger, public.orbit_viewer_reward_liabilities
from public, anon, authenticated;

grant select on public.orbit_revenue_owner_roles to authenticated;
grant select, insert, update, delete on public.orbit_advertisers, public.orbit_ad_campaigns to authenticated;
grant select on public.orbit_ad_click_events, public.orbit_ad_revenue_ledger, public.orbit_viewer_reward_liabilities to authenticated;
grant all on public.orbit_revenue_owner_roles, public.orbit_advertisers, public.orbit_ad_campaigns,
  public.orbit_ad_click_events, public.orbit_ad_revenue_ledger, public.orbit_viewer_reward_liabilities to service_role;

create policy "revenue owner can read own role"
on public.orbit_revenue_owner_roles for select to authenticated
using (user_id = (select auth.uid()) and active = true);

create policy "revenue owner manages advertisers"
on public.orbit_advertisers for all to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true))
with check (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true and created_by = (select auth.uid())));

create policy "revenue owner manages campaigns"
on public.orbit_ad_campaigns for all to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true))
with check (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true and created_by = (select auth.uid())));

create policy "revenue owner reads click events"
on public.orbit_ad_click_events for select to authenticated
using (exists (
  select 1 from public.orbit_revenue_owner_roles r
  join public.orbit_ad_campaigns c on c.created_by = r.user_id
  where r.user_id = (select auth.uid()) and r.active = true and c.id = campaign_id
));

create policy "revenue owner reads revenue ledger"
on public.orbit_ad_revenue_ledger for select to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true));

create policy "revenue owner submits payment for verification"
on public.orbit_ad_revenue_ledger for insert to authenticated
with check (
  created_by = (select auth.uid())
  and status = 'pending_verification'
  and source_type = 'advertiser_payment'
  and verified_by is null
  and verified_at is null
  and exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true)
);

create policy "revenue owner reads viewer reward liabilities"
on public.orbit_viewer_reward_liabilities for select to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true));

comment on table public.orbit_revenue_owner_roles is 'Owner allowlist for ORBIT Revenue Engine. Membership is service-managed; users can read only their own active role.';
comment on table public.orbit_advertisers is 'Advertiser CRM records managed by the ORBIT owner. Not proof of payment or provider approval.';
comment on table public.orbit_ad_campaigns is 'Promotion campaign configuration. Draft/pending payment by default; active delivery requires a separately deployed, disclosed placement and verification service.';
comment on table public.orbit_ad_click_events is 'Server-written click event journal. No browser-side click injection or automatic revenue recognition.';
comment on table public.orbit_ad_revenue_ledger is 'Append-only to authenticated owner clients. Payments remain pending until independently verified by a trusted backend process.';
comment on table public.orbit_viewer_reward_liabilities is 'Server-managed viewer reward obligations. No reward is created merely by viewing or clicking an ad.';
