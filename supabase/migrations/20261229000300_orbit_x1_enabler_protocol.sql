create table if not exists public.orbit_x1_nonces (
 nonce text primary key, key_id text not null, subject_id uuid not null,
 expires_at timestamptz not null, consumed_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
alter table public.orbit_x1_nonces enable row level security;
revoke all on public.orbit_x1_nonces from anon, authenticated;
grant all on public.orbit_x1_nonces to service_role;
create index if not exists orbit_x1_nonces_expires_at_idx on public.orbit_x1_nonces(expires_at);