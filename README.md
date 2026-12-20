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
- Manually track ETB, USD, EUR, GBP, and AED balances in the original local-only wallet.
- Optional authenticated ORBIT ledger workspace with Supabase email authentication, purpose-specific account creation, owner-scoped account lists, and atomic balanced journal posting.

## Supabase ledger migrations
Apply the SQL migrations in filename order:
1. `202612210001_orbit_universal_ledger.sql` — owner-scoped accounts, journal headers, ledger lines and read policies.
2. `202612210002_orbit_atomic_ledger_posting.sql` — authenticated atomic posting with owner, active-account and currency checks; direct ledger-line writes are revoked.
3. `202612210003_orbit_account_identity_guard.sql` — prevents changing an account's owner or currency after creation, preserving historical ledger meaning.
4. `202612210004_orbit_account_balances.sql` — exposes read-only, RLS-preserving account totals derived only from posted journal entries.

The ORBIT Ledger tab is wired to the Supabase schema when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured. Copy `.env.example` to `.env.local`, fill in the project URL and public anon key, and enable the desired email authentication policy in Supabase. Never put a service-role key in the browser. Without those environment values, the tab remains in setup mode. Do not treat manual fiat tracker entries as ledger-backed money.

## Safety and limitations
This is an unaudited prototype, not production financial software. Crypto transactions target Sepolia testnet only; do not send real funds. Fiat entries are manual local records, not connected bank accounts or transferable money. The encrypted keystore is stored in browser local storage; clearing browser data can remove it. Back up your recovery phrase and encrypted keystore securely. Never share recovery phrases or passwords.

Before any mainnet launch: independent security audit, tested recovery flow, transaction simulation, fee estimation, formal tests, chain/network selection safeguards, and production infrastructure are required. The deployment workflow is approval-gated and currently a placeholder because no hosting provider is configured.
