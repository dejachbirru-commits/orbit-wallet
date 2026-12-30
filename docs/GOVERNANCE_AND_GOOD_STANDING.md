# ORBIT Governance and Good-Standing Controls

Policy: ORBIT-GOV-SELF-ASSESS-1

ORBIT maintains an internal governance register and repeatable self-assessment for operational controls. The register covers:

- legal entity and regulatory authority;
- reserve custody and independent attestation;
- customer-fund segregation;
- AML, KYC and sanctions controls;
- provider contracts and live settlement routes;
- security and access governance;
- financial reporting and reconciliation;
- consumer protection and complaints;
- business continuity and incident response.

## Decision semantics

- `not_ready`: one or more required controls lack current independent evidence, or verified reserves are zero.
- `control_ready`: every registered control has current independent evidence and the reserve check is positive. This is an internal control result only.
- `legal_standing` remains `not_determined` unless established by the competent external authority. The self-assessment never issues a licence, regulatory approval, reserve attestation, or settlement proof.

## Authorization boundary

The existing ORBIT self-authorizer may authorize eligible internal ledger transfers only after authenticated ownership, one-use signed authorization, quote binding, balance, account-state and idempotency checks. It cannot authorize a regulated activity, create reserve assets, approve an external payout route, or manufacture independent settlement evidence.

## Evidence discipline

Evidence is marked independently verified only when an evidence reference, verifier identity and verification timestamp are recorded. Expired evidence is not current. Reserve balances are counted only from currently valid records in `orbit_etb_reserve_verifications` whose status is `verified`.

## Current implementation

The database migration `orbit_governance_self_assessment_v1` creates the control register and append-only assessment history, restricts writes and assessment execution to `service_role`, and exposes the assessment function only to that role. Re-run `public.orbit_run_governance_self_assessment()` after evidence is updated.
