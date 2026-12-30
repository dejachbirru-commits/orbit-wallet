# ORB Testnet launch console

The ORBIT app now exposes an **ORB Testnet** workspace using a dedicated TON Connect UI provider.

## Wallet connection

1. Open ORBIT and select **ORB Testnet** from More services.
2. Connect a wallet that is configured for TON Testnet (chain ID `-3`).
3. If the wallet restores an existing Mainnet session, use **Disconnect and select Testnet**, then reconnect with a Testnet wallet.
4. Copy the displayed public Testnet address and provide it to the operator for the launch record.

The console never asks for a seed phrase or private key. It does not silently switch a connected wallet's network. TON Connect network selection is configured before the user opens the wallet picker.

## Current capabilities and gates

- Displays the connected Testnet wallet address and network.
- Keeps this workspace separate from the existing TON Mainnet + USDT transfer screen.
- Does not submit a deployment, mint, or transfer transaction yet.
- Does not make the 6 trillion ORB supply Mainnet-issued or externally transferable.

## Next operator action

After a Testnet wallet is connected, record its public address and verify wallet control with a wallet-signed challenge. Then generate/review the Acton Jetton contract artifacts and submit a small Testnet deployment/mint transaction through TON Connect. Verify the master address, metadata, supply, and a wallet-to-wallet transfer independently before any Mainnet release.

Never request or store wallet recovery phrases or private keys. A Testnet success is not Mainnet deployment, fiat backing, or redemption.
