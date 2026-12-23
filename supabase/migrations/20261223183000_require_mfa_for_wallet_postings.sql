create or replace function orbit_private.require_aal2_for_journal_post()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'posted'
     and new.owner_id = auth.uid()
     and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2'
  then
    raise exception using
      errcode = '42501',
      message = 'Authenticator verification is required before posting wallet transactions.';
  end if;
  return new;
end;
$$;
revoke all on function orbit_private.require_aal2_for_journal_post() from public, anon, authenticated;
drop trigger if exists orbit_require_mfa_for_journal_post on public.orbit_journal_entries;
create trigger orbit_require_mfa_for_journal_post
before insert or update of status on public.orbit_journal_entries
for each row execute function orbit_private.require_aal2_for_journal_post();
comment on function orbit_private.require_aal2_for_journal_post() is 'Database-enforced AAL2 requirement for authenticated wallet journal postings. Service workflows without an end-user JWT remain separately controlled.';
