# ORBIT customer receiving accounts — partner-first implementation

## Product decision

Selected product: individual customers receive funds into accounts issued/held by a licensed bank or payment-instrument issuer. ORBIT is the app and integration layer; ORBIT is not the issuer, deposit-taker, remittance agent, custodian or holder of customer funds at this stage.

Company status: registration is planned. Therefore direct licensing and production onboarding are not assumed. The initial model must be a documented program/technology partnership with an NBE-authorized Ethiopian bank or payment-instrument issuer, and an authorized remittance representative for inward international transfers. The partner must approve the customer-facing ORBIT program in writing.

## Candidate partner categories (verify at contracting)

- Banks: sponsor account, settlement, safeguarding/segregation where required, account opening, statements, reconciliation and local transfer rails.
- Payment-instrument issuers: partner-issued customer electronic-money accounts and permitted local cash-in/cash-out or transfers, within the issuer's license and product permissions.
- Payment system operators/gateways: collection rails for approved use cases; gateway merchant collection alone does not mean it can issue customer accounts or hold balances.
- Authorized remittance service representatives and international money transfer providers: inward remittance distribution, using approved representative/bank settlement arrangements and country corridors.

The NBE register lists commercialized issuers including Telebirr, Kacha, M-PESA and Yaya; it separately lists payment system operators including Chapa, SantimPay, Ethswitch and others. Some newer entries are only in pilot phase. The register status must be rechecked immediately before outreach/contracting. A payment gateway listing is not a license to issue personal accounts.

## Receiving capabilities to build

1. Partner-sponsored customer onboarding: customer is redirected/embedded into the partner's approved KYC flow. ORBIT stores only the partner's opaque customer token and status; the partner remains authoritative for identity verification and eligibility.
2. Partner-issued receiving account/alias: display masked account or wallet identifier, country, currency and enabled rails. The account number and account contract remain with the partner; avoid storing raw bank/card/mobile-money credentials in ORBIT.
3. Source rails: domestic bank transfer, partner mobile-money wallet, card collection only where contract permits, and inward international remittance through an authorized remittance route.
4. Inbound intent and status: create provider-specific payment intent, show provider-hosted instructions, verify callback signatures/authenticity, verify amount/currency/recipient/reference, deduplicate events, and reconcile to provider/bank settlement files.
5. Customer balance: only reflect a liability/balance supplied by the account-issuing partner or posted after a verified and reconciled settlement event. A checkout receipt, pending transfer, browser redirect, or unverified webhook must never credit the balance.
6. Disputes and safety: clear fee/FX disclosures, transfer limits, receipt, status, failed/returned payment handling, complaints, fraud controls, and support escalation.

## Repository foundation

- Migration 202612210011_orbit_inbound_payment_intents.sql records inbound collection intents and deduplicated provider events. It is in the separate universal-inbound-receiving pull request.
- Migration 202612210012_orbit_partner_customer_receiving_accounts.sql records opaque partner customer/account references and display-safe metadata.
- Customer browser access is read-only and owner-scoped. Provider/account writes must be performed only by trusted backend functions after partner authentication and authorization.
- The schema intentionally does not store raw bank account numbers, card PAN/CVV, mobile-money PINs, passwords, identity documents or provider secrets.
- These migrations do not create an account or activate any payment rail. Provider routes remain disabled pending executed agreements, regulatory permissions, production credentials, partner tests and security approval.

## Ethiopia legal and operating gates

- The NBE states that only NBE-licensed financial institutions may provide money remittance services, and warns that unlicensed remittance is illegal.
- The NBE payment-instrument issuer directive says no person may issue a payment instrument without a license or written authorization. Inward international remittances for an issuer require written NBE approval and an appropriate arrangement with a licensed financial institution.
- Foreign-exchange rules describe international remittance through banks and other authorized remittance service representatives in association with international providers, including partner-bank correspondent account arrangements and NBE approval of relevant contracts.
- ORBIT must obtain Ethiopian legal advice on the exact partner program, role allocation, branding, outsourcing, customer terms, data protection, AML/CFT, safeguarding, agent/sub-agent permissions and complaint handling before launch.

## First delivery milestones

### Milestone 1 — partner discovery (no customer money)
Identify one bank or commercialized payment-instrument issuer willing to sponsor ORBIT's customer accounts and one authorized remittance representative/provider for inward remittance. Request written confirmation of program eligibility, API documentation, sandbox, supported source countries/currencies, fees, limits, settlement model, KYC ownership and production approval requirements.

### Milestone 2 — sandbox integration
Implement the partner's official APIs only after receiving its docs and sandbox credentials. Test create customer, KYC status, account/alias issue, bank transfer instruction, inbound transfer notification, duplicate callback, out-of-order callback, reversal, return, timeout, reconciliation and account closure.

### Milestone 3 — controlled production pilot
Only after company registration, legal sign-off, executed contracts, written NBE approvals/permissions where required, KYC/AML operations, settlement account verification, security review and provider production approval. Launch one corridor with low limits and manual reconciliation.

### Milestone 4 — expand
Add other Ethiopian issuers and international corridors one at a time. 'Any source' is a coverage objective, not a promise that every source is supported from day one.

## Partner outreach contact references

Use the NBE's current public registers to identify current commercialized status and official partner contact details. Do not treat a listing alone as evidence of API access, program approval or permission for ORBIT's intended product.

- NBE payment instrument issuers and system operators: https://nbe.gov.et/payment-instrument-issuers-system-operators/
- NBE authorized money transfer agencies: https://nbe.gov.et/mta/
- NBE contact and complaint office: complaintoffice@nbe.gov.et / 6230.

Never place provider credentials, customer PII, bank identifiers, identity documents, seed phrases or service-role keys in GitHub or client-side application code.