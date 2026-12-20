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

## Safety and limitations
This is an unaudited prototype, not production financial software. Crypto transactions target Sepolia testnet only; do not send real funds. Fiat entries are manual local records, not connected bank accounts or transferable money. The encrypted keystore is stored in browser local storage; clearing browser data can remove it. Back up your recovery phrase and encrypted keystore securely. Never share recovery phrases or passwords.

Before any mainnet launch: independent security audit, tested recovery flow, transaction simulation, fee estimation, formal tests, chain/network selection safeguards, and production infrastructure are required. The deployment workflow is approval-gated and currently a placeholder because no hosting provider is configured.
