-- Add structured, minimal source/destination account metadata for transfer review.
-- Raw account numbers, PINs, passwords, card data and credentials are not stored.
alter table public.orbit_transfer_beneficiaries
  add column if not exists owner_name text check (owner_name is null or char_length(owner_name) <= 120),
  add column if not exists account_class text check (account_class is null or account_class in ('personal','business','merchant','organization')),
  add column if not exists account_type text check (account_type is null or account_type in ('wallet','mobile_money','checking','savings','current','cash_pickup')),
  add column if not exists institution_name text check (institution_name is null or char_length(institution_name) <= 120),
  add column if not exists address_label text check (address_label is null or char_length(address_label) <= 240);

alter table public.orbit_external_transfer_orders
  add column if not exists source_account_type text check (source_account_type is null or source_account_type in ('wallet','mobile_money','checking','savings','current')),
  add column if not exists source_account_class text check (source_account_class is null or source_account_class in ('personal','business','merchant','organization')),
  add column if not exists source_institution_name text check (source_institution_name is null or char_length(source_institution_name) <= 120),
  add column if not exists destination_account_type text check (destination_account_type is null or destination_account_type in ('wallet','mobile_money','checking','savings','current','cash_pickup')),
  add column if not exists destination_account_class text check (destination_account_class is null or destination_account_class in ('personal','business','merchant','organization')),
  add column if not exists destination_institution_name text check (destination_institution_name is null or char_length(destination_institution_name) <= 120);

comment on column public.orbit_external_transfer_orders.source_institution_name is 'Display metadata only; no raw account identifier or credentials.';
comment on column public.orbit_external_transfer_orders.destination_institution_name is 'Display metadata only; beneficiary details remain provider-vaulted and masked.';
