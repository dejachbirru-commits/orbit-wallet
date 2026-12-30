# ORBIT TON Jetton launch scaffold

This directory defines the proposed TON Jetton representation of ORB. It is a launch scaffold, **not a deployed token** and not proof of ETB backing, redemption, or external settlement.

## Fixed supply arithmetic

- Whole-token supply: **6,000,000,000,000 ORB**
- Decimals: **9**
- Initial atomic supply: **6,000,000,000,000,000,000,000**
- Standard: TON Jetton (TEP-74)
- Target network: TON Mainnet, only after local and testnet validation.

The atomic amount is 6,000,000,000,000 × 10^9. The verifier script checks the exact integer amount.

## Build sequence

1. Install Acton 1.2+ in Linux/macOS or WSL.
2. From the repository root, run `bash scripts/bootstrap-orbit-ton-jetton.sh`. This creates a separate `orbit-jetton/` Acton project from the official Jetton template; it does not overwrite ORBIT's Vite app.
3. Review generated minter, wallet, deployment and mint scripts. Set metadata and admin address only after confirming the intended treasury wallet is controlled by the ORBIT operator.
4. Run `node scripts/verify-orbit-jetton-supply.mjs`, then `cd orbit-jetton && acton build && acton test && acton run deploy-emulation`.
5. Deploy to TON Testnet using a dedicated test wallet. Verify minter address, metadata, admin, total supply, wallet balances, transfer notifications, and duplicate handling.
6. Only after testnet validation, conduct a separate production review and use TON Connect to submit mainnet deployment/mint transactions. The connected wallet owner must inspect and sign each transaction.

Official workflow: https://docs.ton.org/contracts/standard/tokens/jettons/create

## Supply and custody controls

- This is a proposed new on-chain token supply. It does **not** automatically convert existing ORBIT database entries into TON assets.
- Do not mint the full supply until treasury control, allocation records, reconciliation, and distribution policy are approved and tested.
- A Jetton remains mintable while its admin can mint. Do not describe supply as immutable until mint authority has been irreversibly relinquished and on-chain state independently verified.
- Never commit seed phrases, private keys, API secrets, or wallet backup material.
- Do not set the existing ORBIT treasury address as admin merely because it appears in application source; verify control through wallet signing first.
- TON transferability does not establish a fiat redemption right. ORBIT reserve and payout controls remain separate. A reference exchange rate is not a funded promise.

## Current status

This commit adds a reproducible scaffold and supply verifier only. The Acton contract has not yet been generated, compiled, tested, deployed, or minted by this commit. No mainnet transaction has been submitted.
