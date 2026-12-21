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

Without valid project configuration and applied migrations, database-backed workspaces will not operate. Third-party payment rails, bank transfers, live FX execution, lending disbursement, custody, and external approvals require separately authorized provider integrations; screens or requests in ORBIT do not themselves move money or constitute approval.

## Current capabilities and safety

This project is under active development and is **not audited or approved for production financial use**. Sepolia and other blockchain testnets are excluded from the current ORBIT release scope. No bank, mobile-money, remittance, cash-payout, or stored-value provider is currently connected. Manual fiat entries are records, not bank balances or transferable money. Internal receive, conversion, lending, borrowing, aid, and exchange workflows are requests/offers, not settled transactions. Do not deposit or transfer real funds based on this prototype.

Before any production launch, ORBIT requires independent security review, secure key management and recovery validation, end-to-end payment-provider integrations, compliance and licensing review, monitoring, reconciliation, and comprehensive testing.
