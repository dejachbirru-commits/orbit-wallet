# ORBIT Wallet

Android self-custody wallet prototype with a Bitcoin mainnet wallet and a separate Ethereum Sepolia test wallet.

## Bitcoin mainnet
- Create a 12-word BIP39 wallet or restore one.
- Derive the first BIP84 native-SegWit receiving address (`bc1q`).
- Encrypt the recovery phrase with PBKDF2-SHA256 (310,000 iterations) and AES-256-GCM; store the encrypted vault using Android secure storage.
- Query Bitcoin mainnet balance and transaction history through mempool.space.
- Prepare, review, sign, and broadcast a Bitcoin mainnet payment to a native-SegWit `bc1q` address. Only confirmed UTXOs are selected.
- The send flow is irreversible. Verify the recipient address, amount, and fee on the review screen.

## Ethereum
- The Ethereum wallet is configured for Sepolia testnet only. ETH balances and sends in that section are testnet funds, not real mainnet ETH.

## Supabase account connection
The app supports Supabase email/password sign-up and sign-in. To enable it for a local build:

1. Create a Supabase project.
2. In the Supabase dashboard, open **Project Settings → API** (or the API keys page).
3. Copy the **Project URL** and the **publishable key** (or legacy **anon** key).
4. Copy `.env.example` to `.env.local` and fill in:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Run `npm install` and `npm run dev`.

The public publishable/anon key is intended for client applications and must be protected by correct Row Level Security policies. **Never put a Supabase service-role or secret key in a browser or Android app.** Configure email confirmation and authentication security in Supabase. If the environment variables are absent, the prototype displays a setup notice and leaves the local wallet accessible.

The current account gate authenticates users only. It does not yet connect treasury screens, staff roles, approvals, or ledger writes to the database. Do not treat a signed-in account as an authorized finance officer.

## Build and test
- Node.js 20+
- `npm install`
- `npm test`
- `npm run build`
- Android debug APK is built by the GitHub Actions workflow.

## Important safety status
This is an unaudited prototype, not production financial software. A passing build and mocked transaction tests do **not** prove a live mainnet transfer works safely. Before storing meaningful funds, independently review the transaction construction and signing code, test backup and restore on a second device, verify a small real mainnet receive and send, and obtain an independent security audit. Do not deposit significant BTC.

The app depends on the public mempool.space API for balance, UTXOs, fee estimates, transaction history, and broadcast. Explorer availability and privacy are external dependencies. Bitcoin support currently covers BIP84 native-SegWit v0 addresses only; it does not support legacy, nested-SegWit, Taproot, or arbitrary script types.

The 12-word recovery phrase is the ultimate wallet backup. Anyone who obtains it can spend the funds. Store it offline and never share it. Password loss cannot be recovered without the phrase.

## Multi-user treasury and ORB reserve-gated issuance foundation

A Supabase/PostgreSQL schema has been added at `supabase/migrations/202612210001_orbit_ledger.sql`. It provides:
- Per-user profiles and owner, finance-manager, project-manager and auditor roles.
- Row-level security for project, ledger, reserve and audit records.
- Credit/debit records and period reconciliation RPC.
- Reserve approval fields and an ORB mint RPC that caps issuance against approved USD-denominated reserve attestations.
- Audit log triggers for project, ledger and reserve record changes.

### Setup still required
1. Create a Supabase project owned by the organization and apply the migration using the Supabase CLI.
2. Configure authentication, verified email/phone, MFA for finance roles, backups and monitoring.
3. Bootstrap the first owner securely through a trusted server-side administrative process. Never make client-side signup an owner.
4. Have an independent finance/legal team verify reserve custody, evidence and applicable licensing before enabling any ORB minting or exchange.
5. Complete server-side approval workflows, receipt storage, idempotency, immutable external audit exports and actual payment-rail integrations before production.

**Critical limitations:** The migration is a backend schema foundation, not a deployed backend or a complete accounting control system. Reserve attestations are human-entered evidence; SQL cannot prove that funds exist or are unencumbered. ORB has no established value, redemption promise or convertibility. No fiat/crypto exchange, bank connection or money movement is implemented. Do not represent ORB as money or sell/distribute it until qualified legal, compliance, custody and security review is complete. The local developer ledger remains a separate simulation.
