# ORBIT Universal Financial Architecture — Foundation

## Scope of this milestone
This branch introduces the first reusable account and double-entry ledger primitives plus a Supabase schema foundation. It does not claim to provide a live bank, fiat rails, lending license, custody service, token issuance, or production-ready financial operations.

## Purpose-specific accounts
Supported account categories: personal, business, savings, investment, project, humanitarian, community, trade, lending, borrowing, treasury and escrow. Each account has an owner, currency, lifecycle status and metadata.

## Accounting invariants
- Amounts are integer minor units, never floating-point money.
- Every journal entry has at least two lines.
- Every line is exclusively debit or credit.
- Total debits equal total credits.
- Every line references an active account in the same currency.
- Only posted entries affect calculated balances.
- Ledger records are append-oriented; reversals should be represented by compensating entries rather than editing history.

## Supabase security boundary
Tables use Row Level Security and owner-scoped reads/writes. Ledger-line insertion and posting are not exposed to browser clients. A trusted server-side function must validate account ownership, status, currency and balanced totals, then insert lines and mark an entry posted in one database transaction.

## Next milestones
1. Add authenticated account and journal APIs using server-side posting.
2. Build account/ledger screens and reconciliation reports.
3. Add multi-currency quotes and settlement adapters (without conflating currencies).
4. Add project budgets, donor restrictions, approvals and disbursement audit trails.
5. Add messaging, offers and signed financing agreements.
6. Add regulated lending, custody, payments and asset issuance only with required partners, licensing and independent security reviews.
