# ORBIT Wallet

An early self-custody Ethereum wallet prototype with a manual multi-currency tracker.

## Run locally
- Node.js 20+
- `npm install`
- `npm run dev`
- `npm run build`

## Included
- Generate an Ethereum wallet and encrypt its keystore with a password.
- Import encrypted JSON keystores and unlock in-browser.
- View ETH balance and receive address on Ethereum Sepolia testnet.
- Send Sepolia test transactions.
- Manually track ETB, USD, EUR, GBP, and AED balances.

## Supabase ledger migrations
Apply the SQL migrations in filename order:
1. `202612210001_orbit_universal_ledger.sql` — owner-scoped accounts, journal headers, ledger lines and read policies.
2. `202612210002_orbit_atomic_ledger_posting.sql` — authenticated atomic posting with owner, active-account and currency checks; direct ledger-line writes are revoked.
3. `202612210003_orbit_account_identity_guard.sql` — prevents changing an account's owner or currency after creation, preserving historical ledger meaning.

The ledger modules and migrations are a backend foundation; the current React wallet UI does not yet authenticate to Supabase or use these tables. Do not treat manual fiat tracker entries as ledger-backed money.

## Safety and limitations
This is an unaudited prototype, not production financial software. Crypto transactions target Sepolia testnet only; do not send real funds. Fiat entries are manual local records, not connected bank accounts or transferable money. The encrypted keystore is stored in browser local storage; clearing browser data can remove it. Back up your recovery phrase and encrypted keystore securely. Never share recovery phrases or passwords.

Before any mainnet launch: independent security audit, tested recovery flow, transaction simulation, fee estimation, formal tests, chain/network selection safeguards, and production infrastructure are required. The deployment workflow is approval-gated and currently a placeholder because no hosting provider is configured.
