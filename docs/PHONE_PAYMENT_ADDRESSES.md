# ORBIT phone-number payment addresses

## Scope
ORBIT accepts Ethiopian mobile numbers as a payment-address format in the Phone payments workspace. Numbers are normalized to E.164 (+2519… or +2517…). The UI is an integration-ready workflow only: it does not initiate or simulate money movement.

## Provider activation
- Telebirr: apply through the official Ethio telecom developer portal and obtain approved merchant/API access. Merchant collection and outbound disbursement are separate capabilities; outbound transfers require an explicit approved contract and permissions.
- Banks and other mobile-money providers: use a direct bank agreement or an NBE-authorized/appropriately licensed interoperability or payment-switch partner. Confirm that the contract explicitly permits the intended P2P or disbursement use case.
- Do not scrape consumer banking apps or ask customers for bank/mobile-money PINs.

## Required production flow
1. User registers a phone alias and gives explicit consent.
2. Verify phone ownership using OTP.
3. Bind the alias to an approved provider destination token/reference (never a PIN or password).
4. Resolve the recipient through the provider/switch and display the provider-verified beneficiary name.
5. Obtain sender confirmation and required strong customer authentication.
6. Initiate server-side using a unique idempotency key.
7. Verify provider status server-side; process signed webhooks, reconcile, and retain immutable audit evidence.
8. Apply provider limits, AML/sanctions controls, fraud checks, dispute and reversal handling.

## Database
Migration `202612210006_orbit_phone_payment_addresses.sql` creates private owner-scoped alias and payment-event records. Client access is read-only; registration, alias resolution, payment initiation and state changes must be implemented as authenticated server-side functions after provider contracts and credentials are available. Provider credentials belong only in Supabase Edge Function secrets.

## Provider onboarding references
- Telebirr developer portal: https://developer.ethiotelecom.et/user/product
- National Bank of Ethiopia licensed payment issuers and system operators: https://nbe.gov.et/payment-instrument-issuers-system-operators/
- WeBirr: https://www.webirr.com/ (validate licensing, bank agreements, and outbound-transfer scope before selecting)
