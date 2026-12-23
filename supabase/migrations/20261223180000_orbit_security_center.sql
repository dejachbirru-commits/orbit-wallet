create schema if not exists orbit_private;
revoke all on schema orbit_private from public, anon, authenticated;

create table if not exists public.orbit_security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('rapid_repeat_click','click_burst','suspicious_login','account_protection')),
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  created_at timestamptz not null default now(),
  handled_by uuid references auth.users(id),
  handled_at timestamptz
);
create index if not exists orbit_security_events_created_idx on public.orbit_security_events(created_at desc);
create index if not exists orbit_security_events_user_idx on public.orbit_security_events(user_id, created_at desc);
create index if not exists orbit_security_events_status_idx on public.orbit_security_events(status, severity, created_at desc);
alter table public.orbit_security_events enable row level security;
revoke all on public.orbit_security_events from public, anon, authenticated;
grant select on public.orbit_security_events to authenticated;
grant update(status, handled_by, handled_at) on public.orbit_security_events to authenticated;
grant all on public.orbit_security_events to service_role;
create policy "members read their security events" on public.orbit_security_events for select to authenticated
using (user_id = (select auth.uid()));
create policy "revenue owner reads all security events" on public.orbit_security_events for select to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true));
create policy "revenue owner handles security events" on public.orbit_security_events for update to authenticated
using (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true))
with check (exists (select 1 from public.orbit_revenue_owner_roles r where r.user_id = (select auth.uid()) and r.active = true) and handled_by = (select auth.uid()) and handled_at is not null);

create or replace function orbit_private.detect_orbit_click_abuse()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  recent_same_campaign integer := 0;
  recent_all_campaigns integer := 0;
  detected_type text;
  detected_summary text;
begin
  if new.member_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.member_id::text, 0));
  select count(*) into recent_same_campaign from public.orbit_ad_click_events e
    where e.member_id = new.member_id and e.campaign_id = new.campaign_id and e.created_at > now() - interval '5 seconds';
  select count(*) into recent_all_campaigns from public.orbit_ad_click_events e
    where e.member_id = new.member_id and e.created_at > now() - interval '60 seconds';
  if recent_same_campaign >= 1 then
    detected_type := 'rapid_repeat_click';
    detected_summary := 'Repeated rapid clicks detected; this click was excluded from payable traffic.';
  elsif recent_all_campaigns >= 10 then
    detected_type := 'click_burst';
    detected_summary := 'Unusually high click frequency detected; this click was excluded from payable traffic.';
  else return new;
  end if;
  new.validation_status := 'rejected';
  new.validation_reason := detected_summary;
  new.validated_at := now();
  insert into public.orbit_security_events(user_id, event_type, severity, summary, details)
  values (new.member_id, detected_type, case when detected_type = 'click_burst' then 'high' else 'medium' end,
    detected_summary, jsonb_build_object('campaign_id', new.campaign_id,
    'recent_same_campaign_clicks', recent_same_campaign, 'recent_member_clicks_60s', recent_all_campaigns + 1));
  return new;
end;
$$;
revoke all on function orbit_private.detect_orbit_click_abuse() from public, anon, authenticated;
drop trigger if exists orbit_detect_click_abuse on public.orbit_ad_click_events;
create trigger orbit_detect_click_abuse before insert on public.orbit_ad_click_events
for each row execute function orbit_private.detect_orbit_click_abuse();
comment on table public.orbit_security_events is 'Member-visible own security alerts and owner-wide incident monitoring. Only trusted backend services may create events.';
comment on function orbit_private.detect_orbit_click_abuse() is 'Server-side heuristic flags duplicate campaign clicks within five seconds and bursts over ten member clicks per minute. No device fingerprinting or IP tracking.';
