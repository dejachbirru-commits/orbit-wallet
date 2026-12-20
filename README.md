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
- Append-oriented credit/debit records and period reconciliation RPC.
- Two-person reserve approval fields and an ORB mint RPC that caps issuance against approved USD-denominated reserve attestations.
- Audit log triggers for project, ledger and reserve record changes.

### Setup still required (not completed by this repository commit)
1. Create a Supabase project owned by the organization.
2. Install the Supabase CLI and run `supabase link` then `supabase db push`.
3. Configure authentication, verified email/phone, MFA for finance roles, backups and monitoring.
4. Bootstrap the first owner securely through a trusted server-side administrative process. Do not make a client-side signup an owner.
5. Have an independent finance/legal team verify reserve custody, evidence and applicable licensing before enabling any ORB minting or exchange.
6. Integrate the Android/web client with Supabase using only the public anon key and user sessions. Never ship a service-role key in the app.
7. Add server-side workflows for approvals, receipt storage, idempotency, immutable external audit exports and actual payment rails before production.

**Critical limitations:** This migration is a backend schema foundation, not a deployed backend or a complete accounting control system. Reserve attestations are human-entered evidence; SQL cannot prove that funds exist or are unencumbered. The ORB supply ceiling is therefore only as trustworthy as the independent verification process. ORB has no established value, redemption promise or convertibility. No fiat/crypto exchange, bank connection or money movement is implemented. Do not represent ORB as money or sell/distribute it until qualified legal, compliance, custody and security review is complete. The existing local developer ledger remains a separate simulation.
