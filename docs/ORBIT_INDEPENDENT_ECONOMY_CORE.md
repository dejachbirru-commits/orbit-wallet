# ORBIT Independent Internal Economy — Core Operating Model

## Purpose

Build ORBIT as a self-governed member economy. ORBIT sets its own product rules, account structure, marketplace standards, community priorities, and internal accounting policies. External integrations are optional extensions, not the foundation of the internal network.

This document defines product and engineering behavior. It does not declare ORB to be national currency, external cash, a bank deposit, or a redeemable claim.

## Non-negotiable ledger protection

- Preserve all existing posted ORB journals, account balances, transfer history, and the known 5 trillion ORB recipient balance.
- Do not mint, burn, transfer, revalue, convert, or adjust ORB while implementing this phase.
- Do not turn a displayed balance or internal reference rate into a promise of purchasing power.
- Every new financial workflow must state whether it is a draft, request, accepted agreement, or posted ledger transaction.
- No client-side shortcut may bypass the authoritative double-entry posting functions.

## Internal value model

ORB's initial role is an internal accounting and coordination unit. Its practical utility is created only when the network has functioning member services and willing counterparties.

The economy is organized around five value channels:

1. **Trade and marketplace:** members and enrolled merchants publish goods and services, agree on terms, fulfil orders, and record completed internal settlements.
2. **Work and contribution:** members may offer verified work, skills, content, logistics, or community services. Any reward program must have published rules, a funded budget, fraud controls, and a separate approval before ORB is credited.
3. **Projects and community funds:** members create purpose-bound projects, publish budgets, record contributions, and report actual use. A project request is not a funded balance.
4. **Member-to-member transfers:** internal transfers use the existing balanced ledger, clear confirmation, idempotency, and an auditable receipt.
5. **Knowledge and network services:** members may exchange education, business promotion, professional services, access, and other defined benefits under transparent terms.

No channel may claim guaranteed value, guaranteed demand, profit, yield, or external convertibility.

## ORBIT self-governance

ORBIT's internal rules are maintained in a versioned policy register:

- Membership and account rules.
- Marketplace and merchant participation rules.
- Transaction limits and fee disclosures.
- Project-fund eligibility and reporting.
- Reward and contribution schedules.
- Disputes, reversals, refunds, and member appeals.
- Security, privacy, and incident response.

Policy changes must be published with a version, effective date, change summary, and accountable decision record. Material changes must not be applied retroactively to completed transactions.

A governance council can be introduced as the member network grows. Until that mechanism is implemented, administrative powers must be explicitly assigned, logged, and separated from ordinary member accounts. No member can grant themselves privileged roles.

## Transaction lifecycle

Every economic activity must use a clear state model:

- Listing or proposal: no balance movement.
- Agreement or accepted request: records consent; no balance movement unless a defined settlement action follows.
- Settlement: a server-authorized, atomic, balanced double-entry posting.
- Reversal or refund: a new compensating entry; never silently edit posted history.
- Dispute: freezes only the disputed workflow where supported; it must not rewrite unrelated balances.

Every settlement must validate ownership, available balance, account status, currency, amount precision, counterparty, idempotency key, and authorization on the server.

## Community benefit model

Community benefits must come from a separately identified and funded pool. The system must show:

- Opening allocation and source.
- Contributions actually received.
- Approved project commitments.
- Disbursements actually completed.
- Remaining available amount.
- Beneficiary and project reporting, with privacy protections.

Unfunded promises and the nominal size of member ORB balances are not community revenue.

## Value and reserve separation

The product must display three distinct concepts:

- **Internal ORB ledger balance:** a record in ORBIT's own accounting system.
- **Operating resources:** actual goods, services, cash, equipment, or other resources controlled by ORBIT and recorded with evidence.
- **External settlement assets:** assets held in an external account or network and independently reconciled.

These categories must never be added together or presented as interchangeable. Internal ORB does not become external money merely because ORBIT adopts an internal policy.

## Implementation sequence

### Step 1 — Protect and map the existing economy
Inventory ledger posting functions, account ownership, marketplace settlement, refunds, workflow states, and permissions. Add regression tests proving the existing 5 trillion ORB recipient balance and historical journals are unchanged.

### Step 2 — Connect real internal utility
Complete the marketplace order lifecycle: seller acceptance, buyer confirmation, atomic settlement, fulfilment status, cancellation, refund, and dispute records. Make every screen distinguish requests from completed settlement.

### Step 3 — Add contribution and project accounting
Build budgeted contribution programs and project sub-ledgers. Rewards may be posted only against a funded, approved program budget with duplicate and abuse controls.

### Step 4 — Publish governance and member reporting
Expose policy versions, transaction receipts, project reports, and transparent aggregate activity. Keep private member and institutional data access-controlled.

### Step 5 — Optional external bridges
Treat bank, mobile-money, card, and blockchain connections as separate adapters. They must never be simulated by internal ORB journal entries.

## Acceptance tests

- The known 5 trillion ORB balance and all historical posted journals remain unchanged.
- No new ORB is created or removed by this phase.
- A draft, listing, request, or accepted agreement cannot be mistaken for a settled payment.
- Every completed internal purchase has balanced debit and credit entries and an immutable receipt.
- Duplicate settlement requests cannot post twice.
- Refunds use compensating entries.
- A project cannot spend more than its actually funded and available budget.
- Ordinary members cannot assign privileged roles or access another member's private records.
- No UI or API describes ORB as external cash or promises redemption.

## Delivery boundary

This phase establishes ORBIT's internal product and governance model. It does not change the production database, create asset claims, execute transfers, or alter any member balance. Database implementation must follow a reviewed migration and automated tests on an isolated test database; the production database is not a test environment.
