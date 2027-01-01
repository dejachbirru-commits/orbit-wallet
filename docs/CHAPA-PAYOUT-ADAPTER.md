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


## OUPP gateway connection

The adapter is deployed inside `orbit-oupp-gateway`. The gateway now supports:

- `capabilities` — route and liquidity readiness.
- `chapa_balance` — live ETB available and ledger balance.
- `payout_banks` — supported Ethiopian bank and wallet destinations.
- `route_instruction` — transaction-specific AAL2 authorization, production-route gate, live Chapa balance check, atomic wallet reservation, atomic Chapa float reservation against the posted clearing asset, payout submission and immediate verification.
- `verify_payout` — independently verifies an existing payout and finalizes its ledger journal.
- Signed webhook processing through `orbit-chapa-webhook`; webhook notifications are independently verified against Chapa before the ledger is changed.

The database migration `oupp_chapa_payout_execution` adds source-account linkage, immutable transfer events, reservation logic and settlement journals. `oupp_chapa_liquidity_readiness` adds a readiness check that only enables execution when the Chapa clearing asset has a positive posted balance after outstanding reservations.

The account `ORBIT-CHAPA-ETB-CLEARING` is created with a zero opening balance. It must be funded by a genuine, independently reconciled Chapa float journal before payouts can execute. The wallet's internal ETB conversion entries are not accepted as proof of provider cash.

## Deployment and merchant configuration

- Gateway: `https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-oupp-gateway`
- Chapa webhook: `https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-chapa-webhook`

In Supabase Dashboard → Project Settings → Edge Functions → Secrets, set:

- `CHAPA_PRIVATE_KEY` = approved production private key beginning `CHAPA_LIVE_`.
- `CHAPA_WEBHOOK_SECRET` = the exact secret configured for Chapa Signature webhooks.

In Chapa Dashboard, register the webhook URL above with Signature authentication and the Payout event category. Use the `x-chapa-signature` HMAC-SHA256 header. Never paste either secret into chat, source code, or browser environment variables.

The live production route in `orbit_payout_provider_routes` remains disabled until the executed merchant agreement, regulatory approval, compliance approval, settlement test evidence and security review have been independently recorded. Do not manually mark these statuses verified merely to unlock the UI.
