# ORBIT member ORB to TON withdrawal foundation

## Current behavior

The migration `202612270001_orbit_member_ton_withdrawal_foundation.sql` adds an owner-scoped request table and the authenticated RPC `orbit_request_ton_withdrawal`.

The RPC:
- accepts only the caller's active ORB account;
- locks that account while checking its posted ORB ledger balance;
- subtracts already pending/approved/in-flight withdrawal requests from available capacity;
- requires a positive ORB source amount, a positive requested TON amount, a TON-friendly address, and an idempotency key;
- creates a `pending_review` request only;
- returns the same request for a safe idempotent retry with identical details.

## Explicitly not implemented

- No ORB debit or ledger journal entry.
- No ORB/TON exchange rate, quote, or fee calculation.
- No beneficiary ownership proof.
- No KYC/AML, sanctions, jurisdiction, velocity, or risk approval workflow.
- No TON signer, custody integration, provider submission, transaction broadcast, or on-chain verification.
- No status-changing client permissions.

The requested TON amount is a user-requested target, not a quote or promise. Do not display it as payable until a trusted quote service has priced it and the user has explicitly confirmed the final terms.

## Activation requirements

Before any real withdrawal:
1. Confirm ORB minor-unit denomination and the ledger account semantics against production data.
2. Implement and independently test a firm quote source with fees, expiry, liquidity/reserve proof, and a maximum transaction limit.
3. Complete legal/regulatory and compliance review for the relevant jurisdictions and asset flow.
4. Verify the TON beneficiary address and ownership through an approved process.
5. Implement server-only approval, risk controls, and a secure signer (HSM/KMS or qualified custody provider); never put signing keys in browser code or chat.
6. Add idempotent submission, signed webhook verification, TON transaction confirmation/finality checks, reconciliation, and failure/reversal handling.
7. Test concurrency, duplicate requests, insufficient balances, RLS, authorization, and all failure paths.

The existing `orbit-transfer-capabilities` endpoint remains read-only. This foundation does not enable it or any live money movement.
