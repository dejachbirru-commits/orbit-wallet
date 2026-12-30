# ORB Jetton Testnet readiness

## Prepared configuration

- Token name: ORBIT
- Symbol: ORB
- Standard: TEP-74 Jetton with TEP-64 metadata
- Decimals: 9
- Proposed supply ceiling for initial issuance: 6,000,000,000,000 ORB
- Atomic amount: 6,000,000,000,000,000,000,000
- Staging network: TON Testnet

The metadata is descriptive. It does not establish value, reserves, redemption, or affiliation with any similarly named asset. Wallets and explorers must identify a Jetton by its master-contract address, not by its name or ticker alone.

## Required before Testnet deployment

1. Generate a dedicated TON Testnet wallet locally or in a trusted wallet.
2. Confirm the operator controls that wallet by signing a harmless challenge; never share a seed phrase or private key.
3. Set the Jetton admin address to that verified Testnet wallet.
4. Choose a small Testnet-only mint recipient and test amount. Do not mint the proposed 6T supply for a smoke test.
5. Generate and build the Acton Jetton project from the pinned official template.
6. Review the generated minter and wallet contract code, compiler output, and test results before deployment.

## Testnet acceptance checks

- Record the deployed master address and deployment transaction hash.
- Read back name, symbol, decimals, admin address, and total supply from the deployed contract.
- Confirm the first mint is reflected in the recipient's Jetton wallet.
- Transfer a small amount between two controlled Testnet wallets.
- Confirm sender debit, recipient credit, transfer notification, and resulting balances.
- Test insufficient balance, invalid destination, and duplicate/replayed application requests.
- Verify the same master address and transaction state independently through a TON explorer or a second read provider.
- Reconcile minted supply and wallet balances against the ORBIT issuance register.

## Mainnet gate

Testnet success is not Mainnet authorization. Mainnet requires a separate production review, a confirmed production admin/treasury wallet, a reviewed initial allocation, secure key custody, and an explicit TON Connect signature from the wallet owner for each deployment or mint transaction. The full proposed supply must not be minted merely because the arithmetic is valid.

No Mainnet deployment, mint, reserve backing, fiat redemption, or external payout is implied by this readiness document.
