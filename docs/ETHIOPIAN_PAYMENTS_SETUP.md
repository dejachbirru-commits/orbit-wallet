# ORBIT Ethiopian payments — activation

ORBIT now includes a server-side Chapa hosted-checkout adapter. It is deliberately a **merchant payment checkout**, not a stored-value wallet deposit or bank account. A successful Chapa receipt must not be credited to an ORBIT wallet balance unless the provider contract and applicable regulatory approvals explicitly authorize that product.

## 1. Provider onboarding

1. Register ORBIT's legal operating entity with Chapa and complete merchant verification.
2. Start with Chapa test credentials. Request production approval and live credentials only after Chapa approves the business and use case.
3. Confirm in writing that the intended ORBIT payment use case is permitted. Chapa's merchant agreement describes payment gateway / aggregation and merchant payout services; it does not itself authorize ORBIT to operate a deposit-taking wallet.

Official docs: https://developer.chapa.co/integrations/accept-payments
Merchant agreement: https://www.chapa.global/merchant-agreement

## 2. Configure Supabase

Link the Supabase project used by ORBIT, then apply the migration and deploy the functions:

```bash
supabase link --project-ref YOUR_SUPABASE_PROJECT_REF
supabase db push
supabase secrets set CHAPA_SECRET_KEY=YOUR_CHAPA_TEST_OR_LIVE_SECRET
supabase secrets set ORBIT_PUBLIC_URL=https://dejachbirru-commits.github.io
supabase secrets set ORBIT_RETURN_URL=https://dejachbirru-commits.github.io/orbit-wallet/
supabase functions deploy chapa-checkout
supabase functions deploy chapa-verify
supabase functions deploy chapa-callback
```

The callback function is configured with JWT verification disabled because the provider calls it server-to-server. It is safe to expose only because it does not trust callback parameters: it verifies the transaction against Chapa's API using the server-held secret before changing the order status.

Keep `CHAPA_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in Supabase Edge Function secrets only. Never put either in Vite variables, GitHub Pages, the Android app, or source control. Configure the existing Vite public Supabase URL and anon key in the GitHub Actions build environment.

## 3. What this integration does

- Authenticated ORBIT users can initialize an ETB hosted checkout.
- Amounts and transaction references are validated on the server.
- Chapa secrets never reach the browser or APK.
- Payment status is verified server-to-server; a browser redirect alone is not proof of payment.
- Orders are owner-scoped by Supabase RLS and stored separately from ledger balances.
- The callback and user-initiated verification paths are idempotent for already-paid orders.

## 4. What remains before real wallet balances

This does not create an ORBIT bank account, customer deposit, wallet top-up, stored-value liability, or general-purpose payout service. Those require a regulated partner contract and approval for the exact wallet model, safeguarded settlement accounts, verified KYC/AML controls, reconciliation, dispute/refund operations, and authorized payout rails. Do not credit customer balances from a merchant checkout receipt.

For Ethiopia, the National Bank's current register lists licensed mobile-money issuers and payment-system operators, including Ethio telecom / telebirr, Safaricom Ethiopia / M-PESA, Chapa, SantimPay and Ethswitch: https://nbe.gov.et/payment-instrument-issuers-system-operators/
