# ORBIT Jetton Testnet Implementation Runbook

## Scope and safety

This work creates a **testnet-only ORBIT demonstration Jetton**. It is not TON, is not backed by TON, is not redeemable for TON, and must never be presented as a native TON balance or a claim on the ORB ledger.

The existing 970,000,000,000 ORB ledger balance is out of scope: do not debit it, reserve it, convert it, or mint a matching token supply during this testnet phase.

## Proposed test asset

- Display name: ORBIT Test Token
- Symbol: ORBJ (distinct from the internal ORB ledger unit)
- Network: TON testnet only
- Decimals: 9
- Initial test mint: 1,000 ORBJ to the test wallet
- Admin: a dedicated testnet wallet controlled by the project owner
- Minting: enabled for testing; admin key must be protected and never placed in browser code
- Metadata: clearly label as TESTNET / NO VALUE / NOT TON

## Implementation sequence

1. Create a dedicated TON testnet wallet. Never reuse a mainnet seed phrase and never paste a mnemonic into GitHub, ORBIT, chat, or frontend environment variables.
2. Use the official TON Acton Jetton template and pin the toolchain version. Set the metadata above and ensure the admin is the dedicated testnet wallet.
3. Build contracts and run the template test suite locally. Do not deploy if tests fail.
4. Deploy the minter to TON testnet using TON Connect or a local testnet wallet, then inspect the minter with a testnet explorer.
5. Verify `get_jetton_data()`: mintable status, zero initial supply before mint, correct admin, metadata, and wallet code.
6. Mint only 1,000 ORBJ to the user's testnet wallet. Verify total supply and recipient Jetton wallet balance on a testnet explorer.
7. Integrate a testnet-only display in ORBIT. The UI must show the network, minter address, token symbol, decimals, supply, recipient, and explorer links. Disable mainnet actions.
8. Add tests that reject mainnet network IDs, unknown minter addresses, wrong decimals, and any attempt to treat ORBJ as TON or ORB.
9. Only after testnet verification, separately review whether any mainnet deployment is appropriate. Mainnet requires explicit review and wallet approval.

## Hard prohibitions for this phase

- No mainnet deployment or minting.
- No request for, storage of, or transmission of wallet mnemonics/private keys.
- No transfer of the existing 970 billion ORB balance.
- No claim that ORBJ is native TON, backed by TON, or redeemable.
- No automatic issuance based on the internal 1 ORB = 0.005 TON reference rate.

## Official references

- TON Jetton creation and testnet deployment: https://docs.ton.org/contracts/standard/tokens/jettons/create
- TON Jetton minting: https://docs.ton.org/contracts/standard/tokens/jettons/mint
- Jetton architecture and mint message behavior: https://docs.ton.org/contracts/standard/tokens/jettons/how-it-works
- TON reference Jetton contract: https://github.com/ton-blockchain/jetton-contract
