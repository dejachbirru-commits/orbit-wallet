# ORBIT Universal Payment Protocol (OUPP) v1.0

## Purpose
OUPP is ORBIT's provider-neutral instruction, authorization, routing, and settlement-evidence contract. ORBIT owns the protocol and gateway orchestration. Each external network remains its own operator; adapters must use published interfaces, credentials, certificates, and onboarding granted to ORBIT.

## Architecture
1. Intent API: converts a user request into a typed ETB payment instruction.
2. Policy and authorization service: authenticates the user, validates ownership, checks available spendable funds, limits, sanctions/fraud controls, and records transaction-specific authorization.
3. Capability registry: stores provider, rail, corridor, environment, amount limits, and independent readiness evidence.
4. Adapter runtime: one isolated adapter per provider/rail. No adapter may claim a provider affiliation or access private core-banking interfaces without a contract and credentials.
5. Orchestrator: idempotency, route selection, timeout handling, retry policy, and state transitions.
6. Settlement proof service: queries the provider through its official status/statement interface and matches provider reference, amount, currency, beneficiary, and final state.
7. Ledger posting: internal reservation and balanced journal transitions are performed only by trusted database procedures after the correct provider event/proof. An HTTP success response is not settlement.

## Provider readiness
A production route is usable only when all are true: production environment; route enabled; signed/verified contract or participation; regulatory and compliance status verified; security review passed; settlement proof method verified; live credentials provisioned server-side; corridor and limits configured; conformance tests passed.

## State machine
DRAFT -> VALIDATED -> AUTHORIZED -> ROUTED -> SUBMITTED -> PROVIDER_ACCEPTED -> SETTLED.
Timeouts enter UNKNOWN and require status reconciliation. A timeout must never trigger a blind second payment. Reversal is a separate state with a provider reference and ledger reversal; settled entries are never edited.

## Provider-neutral interface
Adapters implement beneficiary validation, quote, submit, and settlement verification. All monetary values are integer minor units represented as decimal strings. ETB minor units are santim. The idempotency key must be stable across retries and bound server-side to the exact instruction digest.

## Security
- No service-role key or provider secret in browser/mobile bundles.
- Verify webhook signatures and timestamps; deduplicate event IDs.
- Sign canonical instruction digests; rotate keys and retain key IDs.
- Bind authorization to owner, source account, beneficiary, amount, currency, fee ceiling, quote, expiry, and idempotency key.
- Enforce spendable-minus-reserved checks atomically in the ledger database.
- Separate provider acceptance from settlement proof.
- Record immutable audit events; never overwrite posted journals.
- Do not store full PAN, passwords, OTPs, or provider secrets in logs.

## Scope and limits
OUPP creates an ORBIT-owned protocol and gateway. It does not create membership in a bank, mobile-money, card, or international settlement network. Production execution requires an authorized endpoint and credentials for each route. Where no provider rail exists, OUPP can still validate, reserve, and queue an instruction, but must show it as not submitted—not paid.

## Current implementation
The TypeScript contract and deterministic validators live in `src/orbit-universal-payment-protocol.ts`. They are a protocol foundation, not a live provider connector. Existing gateway and route-readiness endpoints must be migrated to this contract before any production payment route is declared ready.
