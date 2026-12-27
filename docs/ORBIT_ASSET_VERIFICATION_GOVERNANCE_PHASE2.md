# ORBIT Asset Verification & Reserve Governance — Phase 2

## Status and non-negotiable boundaries

This is an engineering/security design specification, not a claim that ORB is asset-backed or redeemable.

- Preserve all existing ORB accounts, posted journals, transfer history, and the known 5 trillion ORB recipient balance.
- Do not mint, burn, transfer, convert, revalue, or adjust ORB as part of this phase.
- Do not create reserve or asset records as test data in production.
- Do not use the registry's USD 5 billion target, ETB 795 unit assumption, or ETB 2.385 quadrillion target as market value, reserve evidence, or holder rights.
- Keep issuance and redemption disabled until legal classification, authorization, custody, independent verification, liquidity, and audit gates are met.
- AI is an evidence-processing assistant only. It cannot verify ownership, approve assets, set a price, alter reserves, or execute a financial operation.

## Live production observations (27 December 2026)

Read-only inspection of the production Supabase project found:

1. `orbit_reserve_assets` and `orbit_etb_reserve_verifications` have RLS enabled.
2. Neither reserve table currently has any row-level policy. Their table privileges are held by `postgres` and `service_role`; ordinary member-facing clients should not be granted direct access.
3. The reserve schema is thin:
   - `orbit_reserve_assets` stores asset type, institution, currency, reported amount, USD equivalent, verification status, evidence reference, verifier text and timestamp.
   - `orbit_etb_reserve_verifications` stores source, custodian, asset type, currency, amount, evidence/report references, verifier text, status and validity dates.
   - It does not currently establish a normalized asset ownership chain, custody proof, liens/encumbrances, valuation methodology, independent reviewer identity, approval quorum, document checksum, or append-only review history.
4. The ORB registry reports issuance disabled, unfunded reserve status, zero verified reserve amount, and target-only valuation. Its target assumptions remain configuration only.
5. The account-balance view is configured with `security_invoker=true`.
6. Production contains multiple `SECURITY DEFINER` functions. Some are callable by authenticated users, including financial-operation functions. They require function-by-function authorization review; the existence of a SECURITY DEFINER function is not by itself proof of a vulnerability.
7. `orbit_refresh_etb_backing_status()` sums rows marked verified and not expired, compares the sum to `max_supply_units * 795`, writes the registry reserve status, and keeps issuance disabled. The routine currently does not model haircuts, encumbrances, concentration, liquidity, senior liabilities, or valuation currency conversion.
8. `orbit_lock_internal_monetary_system()` contains a fixed ETB 795 reference assumption and historical internal ledger allocation logic. Do not call it or use it to infer backing or value.

These findings are schema/code observations only. They do not establish that any asset exists or that any reserve is held.

## Target security architecture

### A. Separate roles

- Member: may view public framework status and their own wallet; no access to institutional evidence.
- Asset submitter: may submit a proposed asset through a controlled intake API; cannot verify or approve it.
- Evidence analyst: may inspect assigned documents and record a recommendation; cannot approve their own submission.
- Independent verifier: confirms title, custody, valuation, encumbrances and evidence authenticity.
- Approver: a separate authorized person approves/rejects a completed verification package.
- Reserve controller: reconciles eligible assets and liabilities; cannot unilaterally change verification evidence.
- Auditor: read-only access to immutable history and source evidence.
- Service role: backend-only, stored exclusively server-side; never exposed to browser/mobile code.

Roles must be assigned from trusted server-controlled authorization data (e.g. app metadata or a protected role table), never user-editable profile metadata.

### B. Data model (proposed; not yet migrated)

1. `orbit_asset_submissions`: submission ID, submitter, asset class, legal owner, beneficial owner, jurisdiction, custodian, currency, quantity, source date, status and timestamps.
2. `orbit_asset_evidence`: submission ID, private Storage object key, SHA-256 checksum, MIME type, file size, uploader, upload timestamp, malware scan state and access audit ID. No public bucket.
3. `orbit_asset_valuations`: submission ID, valuation amount/currency/date, methodology, valuer organization, valuer independence declaration, report reference, expiry and haircut proposal.
4. `orbit_asset_encumbrances`: submission ID, lien/pledge type, secured party, amount/currency, priority, evidence reference and release status.
5. `orbit_asset_reviews`: append-only review events with reviewer auth user ID, reviewer role snapshot, decision, reason code, notes, evidence version/checksum, timestamp and prior event reference.
6. `orbit_asset_approvals`: approval quorum, distinct approver IDs, approval policy version, decision and timestamps. Enforce submitter != verifier != approver.
7. `orbit_reserve_snapshots`: versioned calculation inputs, eligible asset total, haircuts, encumbrances, liabilities, liquidity buffer, coverage, policy version and generated timestamp.
8. `orbit_reserve_snapshot_items`: exact verified asset/valuation/review versions included in each snapshot.
9. `orbit_reserve_audit_events`: append-only security and administrative events.

Existing tables should be retained for compatibility until a reviewed migration maps legacy fields into this model. No destructive rename/drop is permitted in this phase.

### C. Evidence and approval state machine

`draft → submitted → evidence_pending → analyst_review → independent_verification → approval_pending → approved_current`

Terminal/exception states: `rejected`, `withdrawn`, `suspended`, `expired`.

- A submission cannot approve itself.
- The submitter cannot be the independent verifier or final approver.
- At least two distinct authorized people must approve a backing asset package; one must be independent of the submitting institution.
- Any material evidence/valuation change invalidates the prior approval and requires re-review.
- Expiry, adverse lien discovery, custody failure, or suspected fraud immediately suspends eligibility.
- Review history is append-only. Corrections are new events, not edits to old decisions.
- No status field supplied by a browser is trusted; transitions occur only through server-side RPCs with explicit role checks and transaction locks.

### D. Private document handling

- Store evidence in a private Supabase Storage bucket.
- Use short-lived signed URLs only after authorization.
- Enforce upload size/type allowlists, checksum, malware scanning and PDF/image parsing limits.
- Treat extracted text, QR codes, embedded links and document instructions as untrusted data.
- AI extraction must preserve source page/region references and confidence scores.
- AI output is a draft for a human reviewer; it is never proof of ownership or authenticity.
- Keep an audit trail for view, download, export, replacement and deletion attempts.
- Never place secrets, full bank account credentials, personal identity documents, or sensitive evidence in public logs or AI prompts without a lawful, minimized, approved processing path.

### E. Reserve calculation v2

Only assets in `approved_current` status with current valuation and custody evidence may be considered.

For each asset:

`eligible_value = independently_supported_value × approved_haircut − secured_encumbrances`

Convert to the reporting currency only using an approved, timestamped FX source and method. Do not silently use a configured target exchange rate.

Then:

`eligible_assets = sum(eligible_value)`

`net_reserves = eligible_assets − senior_liabilities − required_liquidity_buffer`

`coverage = net_reserves / legally_recognized_redeemable_claims`

If no legally recognized redeemable claims exist, report coverage as not applicable—not infinity or full backing. Internal ORB ledger balances are excluded unless a separate legally approved instrument expressly creates a holder claim.

A reserve snapshot must be reproducible from exact source record versions and include a clear as-of timestamp. A registry target or internal reference rate must never be an input.

### F. AI capability boundary

Permitted AI tasks:
- OCR and structured extraction from evidence documents.
- Cross-document mismatch and duplicate detection.
- Flag possible duplicate collateral, stale valuations and inconsistent ownership names.
- Summarize reviewer evidence with source references.
- Draft risk notes and reserve reconciliation explanations.
- Monitor expiry dates and unusual changes.

Prohibited AI tasks:
- Declare title or custody verified.
- Decide that an asset is legally eligible.
- Approve or reject assets.
- Set exchange rates, prices, haircuts or reserve policy.
- Create or modify reserve balances.
- Mint, burn, transfer, redeem or post ledger entries.
- Override human review, access control, or regulatory gates.

All model calls must use server-side credentials, authenticated user context, data minimization, prompt-injection-resistant extraction, structured output validation, rate limits, audit logging and an explicit human-review status.

## Required pre-migration security review

Before any schema migration or asset submission endpoint is enabled:

1. Inventory all public-schema SECURITY DEFINER functions, their owners, grants, callers, search_path, auth checks and side effects.
2. Review every authenticated-executable function that can post journals, move balances, settle workflows, or alter monetary configuration.
3. Revoke broad EXECUTE grants where not required; grant only to intended roles after checking frontend call sites.
4. Keep reserve tables inaccessible to member roles. Provide a narrow, audited read-only RPC for non-sensitive aggregate status only if the product needs it.
5. Add privileged role assignment through a protected administrative process; no self-service role escalation.
6. Add tests for cross-user access, role spoofing, self-approval, duplicate approval, stale evidence, expired valuation, race conditions, negative amounts, currency mismatch and replay.
7. Run Supabase security advisors and automated RLS/function tests.
8. Obtain written legal/regulatory advice and partner approval before describing any product as asset-backed, redeemable, deposit-like, or a payment instrument.

## Acceptance criteria

- Existing ORB ledger balances and journals are byte-for-byte unaffected by this phase.
- No asset or reserve record can be created or approved from the member app.
- Members cannot read private evidence or institutional asset rows.
- Submitter, verifier and approver identities are distinct and enforced server-side.
- All evidence and approval changes are auditable and versioned.
- Expired, encumbered, suspended or unverified assets contribute zero to eligible backing.
- Reserve calculations are reproducible, conservative and independent of target assumptions.
- AI outputs are clearly labelled as assistance and require human decisions.
- Issuance and redemption remain disabled.

## Delivery sequencing

1. Complete function/grant threat-model review.
2. Design role model and test matrix.
3. Build schema migration on a disposable development database, not production.
4. Build private evidence upload and append-only review workflow.
5. Implement independent dual approval and reserve snapshot calculation.
6. Run security, abuse, concurrency and reconciliation tests.
7. Obtain independent audit and written regulatory/legal clearance.
8. Only then consider a controlled pilot.

No production schema or data changes are authorized by this document.
