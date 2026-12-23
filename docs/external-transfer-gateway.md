# ORBIT external transfer gateway readiness

The `orbit-transfer-capabilities` Supabase Edge Function is an authenticated, read-only route readiness endpoint.

## Endpoint
`GET https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-transfer-capabilities`

Send the user's Supabase access token as `Authorization: Bearer <access_token>`. Never place a service-role key in the browser or mobile app.

## Safety behavior
- Requires a valid Supabase user session.
- Reads the provider route catalog server-side.
- A route is eligible for provider quote review only when route status is `enabled` and contract, regulatory, compliance, settlement, and security statuses are all `verified`.
- Does not create beneficiaries, quotes, transfer orders, payment intents, or ledger entries.
- Does not submit or settle money movement.
- Does not treat Chapa collection as an outbound remittance rail.
- No route should be marked verified until ORBIT has documentary evidence of provider contract, applicable regulatory authorization, compliance/KYC controls, settlement arrangements, and security review.

## Current production facts (2026-12-24)
The production route catalog was observed empty. Therefore the endpoint should report zero eligible routes. This is expected and safer than inventing a provider connection.

## Activation checklist
1. Contract with a provider legally authorized for the specific source/destination corridor and payout method.
2. Obtain applicable regulator approvals and complete compliance/legal review.
3. Implement the provider's documented quote, beneficiary verification, submit, status, reconciliation, and refund APIs in a separate adapter.
4. Store credentials only as Supabase Edge Function secrets.
5. Verify webhook signatures, replay protection, idempotency, and reconciliation.
6. Enable an individual route only after evidence-based review.
7. Require fresh server-side quote and explicit user confirmation for each transaction.
