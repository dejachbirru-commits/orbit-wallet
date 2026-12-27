-- Wallet owners must be able to read journal entries that post to their own accounts,
-- even when the counterparty initiated the journal entry.
create policy "Participants can read journal entries affecting their wallets"
  on public.orbit_journal_entries for select to authenticated
  using (private.orbit_can_read_journal_entry(id));
