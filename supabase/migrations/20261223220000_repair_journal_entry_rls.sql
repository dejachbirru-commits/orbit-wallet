-- Repair journal-header RLS for authenticated members.
-- Draft headers remain owner-scoped; ledger lines remain writable only through
-- orbit_post_journal_entry(), which validates ownership, currency and balance.
begin;

alter table public.orbit_journal_entries enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'orbit_journal_entries'
  loop
    execute format('drop policy if exists %I on public.orbit_journal_entries', p.policyname);
  end loop;
end
$$;

create policy "orbit_journal_entries_select_own"
  on public.orbit_journal_entries
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "orbit_journal_entries_insert_own_draft"
  on public.orbit_journal_entries
  for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status = 'draft'
    and posted_at is null
  );

grant select, insert on public.orbit_journal_entries to authenticated;
revoke insert, update, delete on public.orbit_ledger_lines from anon, authenticated;

commit;
