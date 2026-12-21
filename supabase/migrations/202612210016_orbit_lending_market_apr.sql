-- ORBIT lending marketplace: transparent annual APR floor.
-- Listings are non-binding expressions of interest, not loan approvals or disbursements.
alter table public.orbit_financing_listings
  add column if not exists interest_rate_apr numeric(7,4) not null default 15;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orbit_financing_listings_apr_range'
      and conrelid = 'public.orbit_financing_listings'::regclass
  ) then
    alter table public.orbit_financing_listings
      add constraint orbit_financing_listings_apr_range
      check (interest_rate_apr >= 15 and interest_rate_apr <= 100);
  end if;
end $$;

-- Enforce the same floor for new lender offers stored as internal workflows.
-- NOT VALID preserves any legacy rows while enforcing new writes.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orbit_lend_offer_apr_floor'
      and conrelid = 'public.orbit_internal_workflows'::regclass
  ) then
    alter table public.orbit_internal_workflows
      add constraint orbit_lend_offer_apr_floor
      check (
        workflow_type <> 'lend_offer'
        or (
          terms ? 'annual_rate_apr'
          and (terms->>'annual_rate_apr') ~ '^[0-9]+([.][0-9]{1,4})?$'
          and (terms->>'annual_rate_apr')::numeric between 15 and 100
        )
      ) not valid;
  end if;
end $$;

comment on column public.orbit_financing_listings.interest_rate_apr is
  'Indicative annual percentage rate (APR), minimum 15%; listing is not a loan contract.';
