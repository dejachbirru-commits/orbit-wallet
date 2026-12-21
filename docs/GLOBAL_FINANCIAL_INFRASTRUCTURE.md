# ORBIT global financial infrastructure — implementation boundary

## Objective

Build a multi-region financial platform around a regulated-partner model. ORBIT is the software and orchestration layer; it must not represent itself as a bank, e-money issuer, remittance provider, custodian, broker, lender or card issuer unless the relevant entity has the required authorization in each market.

## Current repository baseline

- A double-entry ledger foundation exists in `src/ledger.js` and the Supabase migrations.
- The current Chapa integration is an ETB merchant checkout. Its receipt is deliberately separate from customer wallet balances.
- The browser wallet is configured for Ethereum Sepolia testnet. It is not a production crypto custody or settlement service.
- GitHub Pages is a static frontend host. It is not a trusted execution environment for provider secrets or privileged financial operations.
- Supabase project configuration and migrations must be deployed and verified independently; source files alone do not activate them.

## First implementation slice

This branch adds:
- exact decimal-string to minor-unit conversion using `BigInt`, avoiding JavaScript floating-point money;
- a fail-closed payment rail resolver that requires an explicitly enabled adapter, exact country corridor, supported currencies and requested capability;
- production routing gates requiring executed provider contract, compliance approval, verified settlement and passed security review;
- tests for precision, unsupported routes and production readiness.

The registry contains no enabled production provider. This is intentional. It prevents ORBIT from implying that an international route exists before provider onboarding and operational approval.

## Provider adapter contract

Each server-side adapter must expose reviewed metadata:
- immutable provider identifier and environment;
- explicit source/destination country corridors;
- supported currency codes and currency precision;
- permitted capabilities (merchant checkout, payout, account-to-account transfer, FX, card issuing, etc.);
- provider contract status, regulatory/compliance approval status, settlement status and security-review status;
- idempotency, signed webhook verification, timeout/retry policy, reconciliation and dispute/refund support.

Provider credentials must be stored only in the trusted server-side secret manager. Never put service-role keys, provider secrets, signing keys or private keys in Vite variables, browser storage, GitHub Pages, an APK, or source control.

## Global launch gates

Before a route can handle real customer money, ORBIT needs all of the following for that exact product and corridor:
1. A named, licensed provider and executed agreement covering the exact activity, customer type, countries and currencies.
2. Legal/regulatory analysis and required licenses, registrations or local sponsor arrangements in each jurisdiction.
3. KYC/KYB, sanctions and PEP screening, AML transaction monitoring, suspicious-activity escalation, record retention and privacy controls.
4. Safeguarding/segregation of customer funds where applicable, settlement accounts, liquidity limits and treasury controls.
5. Double-entry posting tied to provider-confirmed settlement, idempotent event handling, daily reconciliation and controlled reversals.
6. Refunds, chargebacks, complaints, fraud operations, incident response, business continuity and customer disclosures.
7. Independent penetration testing, key management review, access control review and production change approval.

## Delivery sequence

1. Establish legal entity, target launch jurisdictions and product perimeter.
2. Select one provider-backed corridor and obtain written approval for the intended use case.
3. Implement one server-side adapter in a trusted backend; keep it disabled until all production gates pass.
4. Connect signed provider events to an idempotent payment state machine and reconciliation process.
5. Add one controlled pilot with transaction and exposure limits, monitoring and manual operations.
6. Expand corridor-by-corridor only after reconciliation, compliance and security sign-off.

## Not activated by this branch

No bank, wallet deposit, cash-out, remittance, card, FX execution, lending, investment, custody, stablecoin or crypto mainnet capability is activated. No customer funds are accepted or moved by these primitives. A successful GitHub build does not deploy Supabase migrations, configure provider credentials, establish partner contracts or grant regulatory authorization.
