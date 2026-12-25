# ORBIT Closed-Domain Economy

## Product direction

ORBIT is a privately operated digital community and commerce platform. Its closed-domain model is designed for voluntary members and participating merchants who agree to ORBIT's published membership and marketplace rules.

ORB is the platform's native internal accounting unit in this product concept. It is not represented as national legal tender, a claim on a government, a bank deposit, a cash-equivalent, or an asset redeemable for fiat. The product must not promise external exchange, cash redemption, investment return, or guaranteed purchasing power.

This product description is not a legal determination. Before ORB is issued, transferred, or accepted for goods and services, ORBIT must obtain jurisdiction-specific legal advice and any required regulatory authorization. A closed membership boundary does not by itself remove payment, stored-value, virtual-asset, consumer-protection, tax, AML/CFT, or data-protection obligations.

## Domain boundaries

- ORBIT controls member onboarding, account access, marketplace listings, internal records, moderation, and dispute workflows.
- Participation is voluntary and governed by clear terms accepted by each member.
- Merchants may be ORBIT-operated or independent businesses that separately apply, pass onboarding, and accept the marketplace terms. No merchant is treated as enrolled by default.
- No public exchange listing, external wallet transfer, blockchain bridge, cash-out, fiat conversion, or external settlement is part of this phase.
- No feature may imply that a displayed ledger amount is externally backed, legally issued, redeemable, or currently spendable unless that status has been independently established and approved.

## Product modules

1. **Member identity and access** — verified account ownership, MFA, account recovery, suspension, and consent records.
2. **Member wallet view** — available, pending, and historical ledger information with unambiguous status labels.
3. **Double-entry ledger** — immutable posted journal entries, balanced debit/credit lines, idempotency, audit metadata, and reconciliation.
4. **Marketplace** — merchant applications, listings, inventory, order records, cancellation/refund workflow, and dispute handling.
5. **Governance** — published membership terms, merchant rules, fee disclosure, complaints, moderation, and change history.
6. **Risk and oversight** — velocity limits, fraud monitoring, sanctions/AML assessment where applicable, administrator separation of duties, and incident response.

## Transaction lifecycle

A proposed internal purchase must move through explicit states:

- draft -> authorized -> posted -> reversed/refunded
- Draft orders do not change wallet balances.
- Authorization checks identity, account status, merchant eligibility, limits, risk rules, and the approved operating mode.
- Posting must be atomic and double-entry balanced.
- Reversals and refunds create compensating ledger entries; posted history is never silently edited or deleted.
- Every request uses an idempotency key and creates an auditable event.
- The user interface must distinguish a request, an authorization, and a completed posting.

## Current safety gates

The existing ORB issuance and transfer controls remain authoritative. Do not bypass them from the client, service role, or an alternate RPC.

Before enabling any member transfer or merchant purchase, the engineering team must:
- establish the legal classification and permitted operating scope in every launch jurisdiction;
- reconcile the authoritative ORB supply and account balances;
- implement server-side checks that enforce issuance/operating authorization on every posting path;
- define who may authorize issuance and require independent approvals;
- test concurrency, insufficient funds, duplicate requests, reversal/refund, account suspension, and audit trails;
- complete independent security review and obtain the required business/regulatory approvals.

## Existing balance preservation

This documentation does not create, issue, increase, reduce, reclassify, or authorize any ORB balance. Existing posted ledger records and historical sandbox records must remain intact. The displayed 3,000,000,000,000 ORB figure must not be silently changed; its status must be clearly distinguished from issued supply, spendable balance, or redeemable value until those facts are reconciled and approved.

## Delivery sequence

- **Phase 1 — Foundation:** member identity, wallet read views, ledger integrity, audit logs, marketplace catalogue, merchant application workflow.
- **Phase 2 — Controlled test mode:** non-monetary order simulations and automated ledger tests using clearly labelled test data.
- **Phase 3 — Authorization review:** legal classification, regulatory engagement, operational policies, consumer disclosures, and approval evidence.
- **Phase 4 — Restricted production pilot:** only the exact activities and limits approved for the pilot; monitoring and rollback procedures required.
- **Phase 5 — Expansion:** additional merchants and features only after review of pilot results and required approvals.

## Non-goals for this phase

No external crypto or bank transfers, exchange trading, fiat conversion, cash redemption, yield, lending disbursement, public token issuance, or claim of sovereign monetary authority.
