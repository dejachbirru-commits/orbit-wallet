# ORBIT universal wallet-to-wallet transfer network

## User experience
The Phone payments workspace is expanded into a destination-first international transfer setup. A sender can specify destination country, payout currency, payout method (mobile wallet, partner wallet, bank account or cash pickup), provider preference, recipient identifier and amount. The UI performs only basic input validation and clearly reports that no route is currently enabled; it does not claim to quote or submit a payment.

## Routing model
A transfer is eligible only when a trusted backend finds an exact route for:
- source and destination country;
- source and destination currency;
- payout method/capability;
- provider and environment;
- amount/limit range;
- beneficiary verification and customer eligibility.

The server must select from `orbit_payout_provider_routes`, not trust a provider or destination selected by the browser. Production routes must have executed contract, regulatory approval, compliance approval, verified settlement and passed security review. All new routes default to disabled.

## Beneficiary safety
`orbit_transfer_beneficiaries` stores an opaque provider-side beneficiary token and masked display data. The partner must verify ownership/name and eligibility. Never store raw card PAN/CVV, wallet PINs, passwords, seed phrases, full bank credentials or identity documents in this table or browser storage.

## Transfer lifecycle
1. Create an idempotent transfer intent on the trusted backend.
2. Resolve an enabled route for the exact corridor and payout method.
3. Ask the provider for a quote; return source amount, destination amount, fees, FX rate, limits and expiry.
4. Show the quote and beneficiary details to the sender for explicit confirmation.
5. Revalidate quote, recipient, available/settled funds and risk checks server-side.
6. Submit once with provider idempotency key; persist provider reference and status.
7. Verify signed callbacks, deduplicate provider events, handle out-of-order events and reconcile with settlement records.
8. Update the customer's available balance only after the correct partner-confirmed settlement/ledger event. A browser redirect or callback alone is not proof of funds.
9. Support failed, returned, reversed, refunded, disputed and manual-review outcomes.

## Launch sequence
Start with one Ethiopia-origin corridor and one licensed Ethiopian bank/payment-instrument issuer or remittance partner. Expand to additional countries and providers only after contracts, regulatory permissions, KYC/AML allocation, safeguarding, settlement accounts, sandbox certification, security review and operational support are in place. "Any wallet" is a network expansion goal; it is not a promise of universal reach on day one.

## Current implementation boundary
Migration `202612210013_orbit_universal_transfer_routing.sql` adds server-managed beneficiary references and a disabled-by-default payout route registry. It attaches beneficiary references to external transfer orders. The frontend form is not connected to a payout API. No live route is enabled and no real money is moved by this change.


## Account identity fields

The transfer form now separates source and destination account details. It captures source country/currency, source wallet or bank type, account class, owner name, institution name, optional address and an optional source reference. Destination fields include country/currency, recipient owner name, account class, optional address, payout method, wallet/bank account type, institution/provider and destination reference.

The browser currently validates these fields only; it does not connect to or independently read another wallet or bank. Account ownership and institution details must be verified through an authorized provider API, secure bank connection or partner-hosted verification flow. Account references are not submitted or saved by this form. The metadata migration adds constrained display fields for server-managed beneficiary and transfer records; raw account numbers and credentials must remain in a provider vault or approved secure tokenization flow.


## Provider-linked source accounts

Migration `202612210015_orbit_funding_sources.sql` adds an owner-scoped funding-source directory. It is designed to hold a provider-issued opaque account token, masked identifier, source country/currency, account type/class, owner and institution display names, optional address label, and connection/verification state. External transfer orders can reference a verified funding source. The table is server-managed; browser users can read only their own rows and cannot create or update connections directly. A real provider OAuth/consent or hosted-link flow and server-side token exchange are still required before an external account can be read or used. A row in this table is not proof of available funds.
