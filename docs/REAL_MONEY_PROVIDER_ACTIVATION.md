# ORBIT real-money activation plan

## Launch model

ORBIT is the customer application and transaction-orchestration layer. Until ORBIT has the required authorizations itself, customer funds must be received, safeguarded, converted and paid out by licensed financial institutions and contracted payment/remittance providers. ORBIT must not describe an internal ledger entry as cash, a bank deposit, stored value or a completed transfer.

## Ethiopia-first provider path

### Domestic merchant payments
- Telebirr: official developer portal supports merchant B2B/C2B and in-app integrations. Organization onboarding and provider-issued sandbox/production credentials are required. This is a merchant payment integration, not an automatic authorization for ORBIT to issue stored value or pay out customer funds.
- Chapa: the repository's existing integration supports hosted ETB merchant checkout and server-side verification. It must remain separate from customer wallet balances.
- M-PESA Ethiopia: NBE's payment-instrument issuer register identifies Safaricom Ethiopia / M-PESA as a licensed mobile-money issuer. A commercial API agreement and approved product scope are required before implementation.
- AfroPay: investigate as a potential locally licensed collection/payout partner; independently verify current NBE authorization, exact services, bank settlement arrangements, API documentation, fees and contract before enabling.

### International remittance and cash/mobile-money payouts
- Thunes: its public Money Transfer API documents Ethiopia bank-account, mobile-wallet and cash-pickup payout methods. The API requires a Thunes partner account, credentials and authorized source/destination corridors. Its documented flow is payer discovery, beneficiary checks where available, quote, transaction creation, confirmation, then callback/status reconciliation.
- A provider's published country coverage is not a guarantee that ORBIT's entity, sender country, source currency, payout method or customer segment is approved. Confirm each corridor in writing with the provider and the relevant regulators/banks.

## Legal and operational gates

Before accepting or moving customer money on any corridor, obtain and retain:
1. ORBIT's legal entity details and a documented product-perimeter/legal assessment for every launch country.
2. Executed provider and settlement-bank agreements that explicitly cover ORBIT's use case, customers, corridors, currencies, payout methods, fees, refunds and liability.
3. Written regulatory approvals, licenses, registrations or authorized-representative arrangements required for the activity. In Ethiopia, confirm the exact structure with the National Bank of Ethiopia; international remittance arrangements require an authorized Ethiopian representative and approved remittance service agreement.
4. KYC/KYB, sanctions/PEP screening, AML/CFT monitoring, suspicious-activity escalation, source-of-funds/purpose controls, privacy and record-retention processes.
5. Safeguarded/segregated funds where applicable, prefunding/liquidity limits, FX controls and daily bank/provider reconciliation.
6. Signed webhook verification, idempotency, transaction-state controls, maker-checker approvals, fraud monitoring, refunds, reversals, disputes, complaints and incident response.
7. Independent security review, secrets management, access-control review, penetration test and operational readiness sign-off.

## Repository implementation status

- Migration 202612210010_orbit_external_transfer_orders.sql adds an owner-readable payout-order record and a backend-only deduplicated provider-event journal.
- Browser clients have no insert/update/delete permissions on payout orders. Only trusted server-side functions may write them.
- Beneficiary data is represented only by an opaque provider-side token; raw bank-account numbers, mobile-money PINs, passwords and identity documents must not be placed in this table.
- All providers and all production routes remain disabled until partner, compliance, settlement and security gates pass.
- The existing Chapa checkout remains merchant collection only. It does not fund an ORBIT stored-value balance.

## First pilot recommendation

1. Choose one exact use case: inward remittance to an Ethiopian bank account, Ethiopian mobile-money wallet, or cash pickup.
2. Obtain a written proposal and test credentials from a licensed/authorized partner (Thunes is a documented international payout lead; Telebirr/M-PESA are domestic mobile-money partner leads).
3. Run provider pre-production tests for quote, beneficiary validation, create, confirm, callback, timeout/unknown outcome, duplicate callback, failed payout, reversal and reconciliation.
4. Start with a small, manually monitored pilot only after the legal, compliance and settlement approvals are complete.
5. Add the next corridor only after the first is reconciled and operationally stable.

## Information required to activate a provider

- Legal company name, registration country and registration number (share through the provider's secure onboarding channel, not a public GitHub issue).
- ORBIT's operating countries and intended customer types (consumer, merchant, business).
- The first source country/currency and destination country/currency.
- Payout method: bank account, mobile wallet or cash pickup.
- Expected monthly volume and typical/minimum/maximum transaction sizes.
- Provider contract status, sandbox credentials, production approval and settlement-account arrangements.

Never commit provider API keys, bank credentials, Supabase service-role keys, private keys or customer PII to GitHub. Put secrets only in the trusted server-side secret manager.

## Universal receiving architecture

- Migration 202612210011_orbit_inbound_payment_intents.sql adds server-managed inbound collection intents and a deduplicated provider event journal.
- The receiving interface should let a customer select a supported source rail, enter an amount/currency, receive a provider-hosted payment instruction or checkout, and see status only after server-side provider verification.
- Initial provider candidates: Chapa for its documented card, bank and wallet methods; AfroPay for advertised local collection and inbound remittance; direct Telebirr/M-PESA arrangements only where provider onboarding and API permissions support ORBIT's exact use case.
- International bank/card/wallet sources must be enabled corridor by corridor with the receiving provider and authorized Ethiopian representative. Never infer that a sender can pay from any country just because a provider offers international coverage.
- An inbound intent is not a balance. A successful callback must be signature-verified, matched to the expected provider account, amount, currency, merchant, intent and idempotency key, then reconciled to the actual settlement statement before any customer funds liability is credited.
- Do not credit wallet balances from a browser redirect, screenshot, user-entered reference, unverified webhook, or a merchant checkout that settles to a different merchant account.

## Receiving product phases

1. Phase A: merchant collections for ORBIT's own legitimate goods/services through a contracted gateway, with settlement to ORBIT's verified business bank account.
2. Phase B: customer inbound remittance into an account/wallet held by an authorized Ethiopian bank or payment-instrument issuer under an approved partner arrangement.
3. Phase C: broader global source coverage by adding approved provider adapters and corridors after compliance and settlement sign-off.
