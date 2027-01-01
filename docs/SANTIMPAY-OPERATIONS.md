# ORBIT + SantimPay Operations Runbook

## Deployed components
- OUPP gateway: `orbit-oupp-gateway` (currently deployed separately; check Supabase Functions for the active version).
- Signed callback receiver: `orbit-santimpay-webhook`.
- Provider adapter: `supabase/functions/orbit-oupp-gateway/santimpay-v1.ts`.
- Provider-specific ETB reservation, float reconciliation and settlement RPCs are service-role-only.

## Required merchant-side activation (SantimPay)
1. Create/verify the ORBIT business merchant account in SantimPay Developers.
2. Complete business KYC and upload the requested registration, ownership, tax and settlement-account documents.
3. Ask SantimPay support/account manager to enable the payout API for the merchant.
4. Ask them to enable each intended payout method separately (bank, Telebirr, CBE Birr, M-Pesa as required).
5. Generate a fresh **Live** API private key after approval. Test keys are not live credentials.
6. Copy the **Live Callback signing public key** from Developers → Live → Callback signing key.
7. Register the outbound static IP address used by ORBIT under Developers → Live → Payout addresses. SantimPay requires the source address to be registered and approved.

SantimPay's payout API is off by default and route enablement is merchant-specific. Do not mark the route enabled in ORBIT until the provider confirms activation and the operational checks are complete.

## Supabase secrets
Set these in Supabase Dashboard → Project Settings → Edge Functions → Secrets (never in the browser or GitHub):
- `SANTIMPAY_MERCHANT_ID`
- `SANTIMPAY_PRIVATE_KEY_PEM` — Live ES256 private key PEM
- `SANTIMPAY_CALLBACK_PUBLIC_KEY_PEM` — Live callback verification public key PEM
- `SANTIMPAY_EGRESS_PROXY_URL` — authenticated HTTPS proxy URL with a dedicated static egress IP

The payout adapter refuses production payout calls if the static egress proxy is not configured. Supabase Edge Functions do not have a single stable outbound IP; a dedicated static-IP egress proxy or self-hosted relay is needed for SantimPay's payout-address allowlist. Register the proxy's public IP with SantimPay. Do not use Supabase's database IPv4 add-on for this; it is not function egress.

## Callback URL
Register this exact URL in the SantimPay merchant dashboard if the dashboard asks for a callback URL:
`https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-santimpay-webhook`

The callback receiver requires a valid ES256 `Signed-Token`, verifies the merchant ID and transaction fields, matches the transaction to an ORBIT order, checks ETB amount, and only then calls the service-role settlement function. Callbacks are deduplicated. The gateway also supports status polling to recover callbacks that were lost.

## Provider float reconciliation
Before any production reservation:
1. Read the actual SantimPay available and ledger balances from the merchant dashboard.
2. Have an authorized operator record those exact values through the controlled service-role reconciliation workflow.
3. Confirm the matching ORBIT SantimPay clearing asset ledger and the fresh balance snapshot.
4. Only then can the reserve RPC accept an amount, subject to the user's own verified spendable ETB and the enabled route.

Never enter an estimated reserve or a valuation target as provider float. The SantimPay clearing account currently starts at ETB 0.00.

## ORBIT production controls
- Route rows are created for bank and mobile wallet payouts, but intentionally start disabled and unapproved.
- User payout requires a valid authenticated session, explicit confirmation, AAL2, an active owned ETB account, verified spendable balance less existing reservations, fresh SantimPay provider float, and an approved production route.
- The order is persisted before the provider request. If the request times out, query status using the same transfer ID/idempotency key; do not create a second payout.
- Only a signed callback or signed-token status response with a final provider status can post the settlement journal.
- PENDING / PENDING_APPROVAL / MERCHANT_APPROVAL_REQUIRED remain non-final.
- Sandbox calls do not move real money and must be tested before the merchant is approved for production.

## Operational go-live checklist
- [ ] SantimPay merchant KYC approved.
- [ ] Live payout API switched on by SantimPay.
- [ ] Each intended payout rail enabled by SantimPay.
- [ ] Live API key and callback public key installed as Supabase secrets.
- [ ] Dedicated static egress proxy provisioned and its IP approved in SantimPay.
- [ ] Callback URL registered and signed callback test passed.
- [ ] Sandbox payout + callback + status-polling tests passed.
- [ ] Actual provider available/ledger float reconciled into ORBIT.
- [ ] Contract, regulatory, compliance and security approvals recorded.
- [ ] ORBIT route explicitly enabled after all evidence is checked.

Until every item is complete, external production payouts remain safely disabled. No customer wallet is debited during setup.
