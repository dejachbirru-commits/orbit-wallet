# ORBIT atomic ledger posting

## What this milestone adds

- Every journal draft carries an explicit owner identifier in the domain model.
- Posting checks that every referenced account belongs to that same owner, is active, and uses the entry currency.
- Amounts remain integer minor units and are checked for safe integer overflow.
- Reversals are new compensating journal entries. A posted entry is never edited in place.
- The Supabase RPC locks the draft header, validates all submitted lines, inserts the lines, checks balanced totals, and marks the entry posted in one database transaction.
- Direct browser insert, update, and delete privileges on ledger lines are revoked.

## Calling the database function

After an authenticated user creates a draft row in `orbit_journal_entries`, the trusted client may call:

```sql
select public.orbit_post_journal_entry(
  '00000000-0000-0000-0000-000000000000',
  '[
    {"account_id":"00000000-0000-0000-0000-000000000001","debit_minor":2500,"credit_minor":0,"memo":"Example debit"},
    {"account_id":"00000000-0000-0000-0000-000000000002","debit_minor":0,"credit_minor":2500,"memo":"Example credit"}
  ]'::jsonb
);
```

The identifiers above are placeholders, not deployable records. The caller must be authenticated and own the draft and every active account in the same currency.

## Required deployment steps

1. Review the SQL migration against the target Supabase project and its existing grants.
2. Apply the migration through the project's controlled migration process.
3. Test with at least two separate authenticated users, including attempts to post another user's draft or account.
4. Confirm rollback behavior for malformed JSON, invalid accounts, unbalanced totals, and concurrent posting attempts.
5. Only then connect an application API to the RPC.

This migration has not been applied to a Supabase project by this repository change. It does not provide custody, bank connectivity, fiat settlement, lending, investment execution, or regulatory authorization.
