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
