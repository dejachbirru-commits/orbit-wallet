# ORBIT Chapa v2 payout adapter

The server-only adapter is at `supabase/functions/_shared/chapa-v2.ts`.

## Supported operations

- Create an ETB payout using `POST https://api.chapa.global/v2/payouts`.
- Reuse the exact same `Idempotency-Key` for retries.
- Verify a payout using `GET /v2/payouts/{chapa_reference}/verify`.
- Authenticate Chapa Signature webhooks against the exact raw body using HMAC-SHA256 and constant-time comparison.
- Normalize provider states without treating an initial `PENDING` response as settlement.

## Required Supabase Edge Function secrets

Set these in Supabase project secrets; never put them in the web app or repository:

- `CHAPA_PRIVATE_KEY` — Chapa live private key, issued to the approved merchant.
- `CHAPA_WEBHOOK_SECRET` — webhook signing secret configured in Chapa.

The adapter intentionally throws when either required secret is absent. Use a separate test-key deployment/configuration for sandbox testing. Do not mix test and live credentials.

## Execution prerequisites

The adapter is a provider transport module, not an authorization or ledger engine. OUPP must call it only after all of the following are satisfied:

1. Authenticated account owner and transaction-specific authorization are verified server-side.
2. The ETB source account is active and the amount is spendable and reserved atomically.
3. The Chapa merchant is approved for production payouts and has sufficient cleared Chapa balance, independent of the user's ORBIT ledger balance.
4. The beneficiary bank/wallet slug and account are validated against Chapa's current supported destinations.
5. A unique ORBIT transaction and idempotency key are durably recorded before the provider request.
6. The provider result is reconciled through verification or authenticated webhook before the ORBIT ledger is finalized.

On a timeout after submission, keep the order in an unknown/pending state and verify using the same provider reference/idempotency key. Never retry with a new key or release the reservation until the provider's state is known.

## Provider documentation

- Create payout: https://docs.chapa.global/docs/v2/payouts/payout
- Verify payout: https://docs.chapa.global/docs/v2/payouts/verify-payout
- Security and webhook signature: https://docs.chapa.global/docs/v2/security/security-guide

## Current activation state

Committing this module does not activate a merchant payout route or create provider liquidity. Production execution remains disabled until the Chapa merchant's live credentials, payout permission, route registry approval, atomic reservation/finalization RPCs, and production conformance tests are in place.
