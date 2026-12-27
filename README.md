# ORBIT Wallet

ORBIT is an evolving wallet and financial-workspace project. The Android package is built automatically by GitHub Actions.

## Install ORBIT as a web app (Android)

After the latest GitHub Pages deployment succeeds, open [ORBIT Wallet](https://dejachbirru-commits.github.io/orbit-wallet/) in **Chrome on Android**. Tap **Install ORBIT** in the page, or open Chrome's menu (⋮) and choose **Install app** / **Add to Home screen**. The installed web app opens in a standalone window. On iPhone or iPad, open the site in Safari, tap **Share**, then **Add to Home Screen**.

The web app caches its application shell for offline startup, but blockchain balances, transactions, and connected services still require an internet connection. Do not assume offline financial data is current.

## Install the Android APK

**No Android Studio, coding, or command line is required.**

1. Open the [latest ORBIT Android release](https://github.com/dejachbirru-commits/orbit-wallet/releases/latest).
2. Under **Assets**, download `app-debug.apk`.
3. Open the downloaded APK on your Android phone.
4. If Android asks, allow **Install unknown apps** for the browser or file manager you used.
5. Tap **Install**, then open ORBIT.

Only install APKs published by this repository. Android may display an unknown-source warning because this is a directly distributed test build.

### If no release is available yet

Open [Actions → Build ORBIT Android APK](https://github.com/dejachbirru-commits/orbit-wallet/actions/workflows/android-apk.yml), select **Run workflow**, and wait for the run to finish successfully. Open the completed run and download the **ORBIT-Wallet-Android** artifact. GitHub stores workflow artifacts for 30 days. A version tag beginning with `v` also publishes the APK on the Releases page automatically.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm ci
npm run dev
npm test
npm run build
```

## Android build

The GitHub Actions workflow builds a debug APK, verifies that the APK exists, and uploads it as an artifact. Push a version tag (for example `v0.3.0`) to publish a downloadable GitHub Release:

```bash
git tag v0.3.0
git push origin v0.3.0
```

## Supabase setup

For the authenticated ORBIT workspace, configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build-time environment variables. Apply the SQL migrations in `supabase/migrations/` in filename order in the Supabase SQL Editor. Never put a Supabase service-role key in the browser or GitHub repository.

Without valid project configuration and applied migrations, database-backed workspaces will not operate.

## Current capabilities and safety

- **Internal ledger and member transfers:** ORBIT uses posted double-entry journals and participant-scoped wallet transfers.
- **Member-to-member currency exchange:** The Exchange Desk supports participant-authored offers between two different currencies. Acceptance rechecks both participants' wallet balances and posts both currency journals atomically. Trades move existing balances; they do not mint either currency.
- **Marketplace:** Orders support seller fulfilment, buyer confirmation and dispute tracking.
- **Redemption requests:** Authenticated members can submit and cancel redemption requests. Requests are balance-checked, owner-scoped and recorded without debiting the wallet. ORB requests remain pending until reserve backing is verified; all requests require a fully verified production payout route and manual treasury review before settlement.
- **Cash and external payouts:** No live bank, mobile-money, remittance or cash-payout provider is connected in this build. No request in the current deployment can be paid externally. A displayed request or provider reference is not proof of a completed external payment.
- **Reserve and issuance records:** Reserve evidence and issuance controls are separate from internal wallet accounting. An internal ledger balance or reference rate is not proof of cash backing or a guaranteed redemption amount.
- **Other workflows:** Lending, borrowing, aid, and external conversion may represent requests or offers until a complete settlement path is connected and verified.

This project is under active development and is **not audited or approved for production financial use**. Sepolia and other blockchain testnets are excluded from the current ORBIT release scope. Manual fiat entries are records, not bank balances or transferable money. Do not deposit or transfer real funds based on an unverified provider connection.

Before production use, ORBIT requires independent security review, secure key management and recovery validation, end-to-end payment-provider integrations, applicable compliance review, monitoring, reconciliation, and comprehensive testing.


### Chapa payout adapter (deployed, not yet enabled for live payouts)

The Supabase Edge Function `orbit-chapa-payout` is deployed with its own treasury-secret gate (`verify_jwt=false`; the function authenticates using `x-orbit-treasury-key`). It supports:

- `action: "submit"`: accepts only an ORBIT redemption already marked `approved_for_settlement`, requires a fully verified production Chapa route, creates one unique payout-attempt record, and submits an ETB payout using Chapa V2.
- `action: "verify"`: checks the stored Chapa payout reference and records the provider's asynchronous status.
- It never debits the ORBIT wallet or marks the redemption `settled`. Provider-reported success is only an external status; a separate, audited treasury reconciliation must confirm the actual settlement and post the appropriate ORBIT journal.

Before enabling this adapter, set these secrets in **Supabase Dashboard → Edge Functions → Secrets** (or with the Supabase CLI):

- `CHAPA_SECRET_KEY`: the private key from the Chapa merchant account, kept server-side only.
- `ORBIT_TREASURY_EXECUTION_SECRET`: a long, random secret used only by the trusted treasury operator/service.

Supabase injects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` into Edge Functions. Never place any of these secrets in the web app, Android app, GitHub, or chat.

The payout route table must contain a real production route with enabled status, active contract, approved regulatory/compliance/security states, verified settlement, and matching ETB destination/method. These values must be supported by actual provider onboarding and settlement evidence; do not create a route merely to bypass the gate. The Chapa merchant account must have payout capability and sufficient cleared ETB funds. Chapa documents amounts in integer cents (minimum 100), requires an idempotency key, and treats payout creation as asynchronous; verification is required before reconciliation.

**Current deployment check (2026-12-27):** zero payout routes are configured, zero payout attempts exist, and ORB reserve status is `unfunded` with valuation status `target_only`. Therefore no live payout can currently be submitted. No wallet balance has been debited and no external payment has been made.
