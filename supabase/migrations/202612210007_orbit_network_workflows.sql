-- ORBIT network persistence: approvals, financing listings, community posts and direct messages.
-- All records are private to their owner/participants under RLS. This migration does not move funds.
create extension if not exists pgcrypto;

create table if not exists public.orbit_approval_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  request_type text not null default 'General' check (char_length(request_type) <= 80),
  amount_minor bigint check (amount_minor is null or amount_minor > 0),
  currency_code text not null default 'ETB' check (currency_code ~ '^[A-Z]{3}$'),
  detail text not null default '' check (char_length(detail) <= 2000),
  status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
  decision_note text not null default '' check (char_length(decision_note) <= 1000),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists orbit_approval_owner_created on public.orbit_approval_requests(owner_id, created_at desc);
alter table public.orbit_approval_requests enable row level security;
drop policy if exists "approval participants read" on public.orbit_approval_requests;
create policy "approval participants read" on public.orbit_approval_requests for select to authenticated using (auth.uid() = owner_id or auth.uid() = requester_id);
drop policy if exists "requester creates approval" on public.orbit_approval_requests;
create policy "requester creates approval" on public.orbit_approval_requests for insert to authenticated with check (auth.uid() = requester_id and owner_id <> requester_id);
drop policy if exists "owner decides approval" on public.orbit_approval_requests;
create policy "owner decides approval" on public.orbit_approval_requests for update to authenticated using (auth.uid() = owner_id and status = 'pending') with check (auth.uid() = owner_id and status in ('approved','declined'));

create table if not exists public.orbit_financing_listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  amount_minor bigint not null check (amount_minor > 0),
  currency_code text not null default 'ETB' check (currency_code ~ '^[A-Z]{3}$'),
  term_months integer check (term_months is null or term_months between 1 and 600),
  indicative_rate text not null default 'To be negotiated' check (char_length(indicative_rate) <= 80),
  purpose text not null check (char_length(purpose) between 1 and 2000),
  listing_type text not null default 'Business' check (char_length(listing_type) <= 80),
  status text not null default 'draft' check (status in ('draft','published','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orbit_financing_public on public.orbit_financing_listings(status, created_at desc);
alter table public.orbit_financing_listings enable row level security;
drop policy if exists "published listings readable" on public.orbit_financing_listings;
create policy "published listings readable" on public.orbit_financing_listings for select to authenticated using (status = 'published' or auth.uid() = owner_id);
drop policy if exists "owners create listings" on public.orbit_financing_listings;
create policy "owners create listings" on public.orbit_financing_listings for insert to authenticated with check (auth.uid() = owner_id and status in ('draft','published'));
drop policy if exists "owners update listings" on public.orbit_financing_listings;
create policy "owners update listings" on public.orbit_financing_listings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.orbit_community_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  visibility text not null default 'community' check (visibility in ('community','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orbit_community_feed on public.orbit_community_posts(created_at desc) where visibility = 'community';
alter table public.orbit_community_posts enable row level security;
drop policy if exists "community posts readable" on public.orbit_community_posts;
create policy "community posts readable" on public.orbit_community_posts for select to authenticated using (visibility = 'community' or auth.uid() = owner_id);
drop policy if exists "members create posts" on public.orbit_community_posts;
create policy "members create posts" on public.orbit_community_posts for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "owners edit posts" on public.orbit_community_posts;
create policy "owners edit posts" on public.orbit_community_posts for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "owners delete posts" on public.orbit_community_posts;
create policy "owners delete posts" on public.orbit_community_posts for delete to authenticated using (auth.uid() = owner_id);

create table if not exists public.orbit_direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists orbit_messages_inbox on public.orbit_direct_messages(recipient_id, created_at desc);
create index if not exists orbit_messages_sent on public.orbit_direct_messages(sender_id, created_at desc);
alter table public.orbit_direct_messages enable row level security;
drop policy if exists "message participants read" on public.orbit_direct_messages;
create policy "message participants read" on public.orbit_direct_messages for select to authenticated using (auth.uid() = sender_id or auth.uid() = recipient_id);
drop policy if exists "sender sends message" on public.orbit_direct_messages;
create policy "sender sends message" on public.orbit_direct_messages for insert to authenticated with check (auth.uid() = sender_id and sender_id <> recipient_id);
drop policy if exists "recipient marks read" on public.orbit_direct_messages;
create policy "recipient marks read" on public.orbit_direct_messages for update to authenticated using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);

create table if not exists public.orbit_post_likes (
  post_id uuid not null references public.orbit_community_posts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, owner_id)
);
alter table public.orbit_post_likes enable row level security;
drop policy if exists "likes readable by members" on public.orbit_post_likes;
create policy "likes readable by members" on public.orbit_post_likes for select to authenticated using (true);
drop policy if exists "members like posts" on public.orbit_post_likes;
create policy "members like posts" on public.orbit_post_likes for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "members unlike posts" on public.orbit_post_likes;
create policy "members unlike posts" on public.orbit_post_likes for delete to authenticated using (auth.uid() = owner_id);

grant select, insert, update on public.orbit_approval_requests to authenticated;
grant select, insert, update on public.orbit_financing_listings to authenticated;
grant select, insert, update, delete on public.orbit_community_posts to authenticated;
grant select, insert, update on public.orbit_direct_messages to authenticated;
grant select, insert, delete on public.orbit_post_likes to authenticated;
