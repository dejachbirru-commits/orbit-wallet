# ORBIT Asset & Reserve Centre

## Purpose

Build a controlled, evidence-led asset and reserve management capability around the existing ORBIT ledger. The initial release is read-only and informational. It must not change balances, issue ORB, promise redemption, or imply that an internal ledger unit is cash or an externally settled asset.

## Verified starting state (27 December 2026)

The production Supabase project currently contains:

- `orbit_reserve_assets`: table exists, RLS enabled, zero rows.
- `orbit_etb_reserve_verifications`: table exists, RLS enabled, zero rows.
- `orbit_currency_registry`: one ORB row, RLS enabled and publicly readable.
- `orbit_treasury_issuances`: table exists, RLS enabled, zero rows.
- The ORB registry reports `issuance_enabled = false`, `circulating_supply_units = 0`, `reserve_status = unfunded`, `verified_reserve_amount = 0`, `valuation_status = target_only`, and `backing_policy_status = verification_pending`.
- The two reserve-detail tables currently have no row-level policies. A normal authenticated member cannot be assumed to have access to their records.

The configured target valuation and unit backing fields are planning/configuration values only. The current row contains a USD 5 billion target valuation, an ETB 795 per-unit backing target, and an ETB 2.385 quadrillion reserve target. These are hard-coded assumptions, not market prices, legal claims, verified reserves, or evidence of assets. They must not be presented as ORB value or as evidence that the 5 trillion internal balance is backed. The assumptions require independent review; this release does not change them.

The known 5 trillion ORB recipient balance consists of posted internal ledger credits. This plan leaves those records untouched. The internal balance is not automatically an asset, a deposit, a claim on a reserve, ETB, TON, or redeemable money.

## Product scope — first release

### Member-facing, read-only centre

- Show ORB registry status and whether issuance is disabled.
- Show registry-reported reserve amount only with an explicit warning that the value is unverified until supported by independent evidence.
- Show counts only when the underlying query is authorized; distinguish inaccessible records from a genuine zero.
- Display asset-evidence requirements and issuance/redemption gates.
- Do not provide asset creation, reserve approval, valuation editing, minting, burning, transfers, or redemption actions in this release.

### Institutional asset register (future privileged workflow)

Each asset record should capture:

- Unique asset identifier and asset class.
- Legal owner, beneficial owner where applicable, and jurisdiction.
- Custodian / institution and custody account reference (never public account credentials).
- Asset currency, reported quantity/value, valuation currency/value, valuation date and methodology.
- Independent valuer, report reference, verification status and expiry.
- Encumbrance / lien status, concentration limits, liquidity class and haircut.
- Evidence document references in private storage, with checksum and access audit.
- Review history, reviewer identity and timestamps.

### Verification workflow

1. Submit evidence; status begins as pending.
2. Independent reviewer checks ownership, custody, valuation, liens and liquidity.
3. A second authorized reviewer approves or rejects.
4. Verified records expire automatically at `valid_until`; expired or suspended assets do not count toward backing.
5. Corrections are append-only review events; do not overwrite historical verification evidence.

### Reserve calculation

Only eligible, current, independently verified assets can contribute:

`Eligible backing = sum(verified asset value × approved haircut) - encumbrances`

`Net reserve = eligible backing - senior liabilities - required liquidity buffer`

`Coverage ratio = net reserve / legally recognized outstanding redeemable claims`

Do not include the internal ORB ledger balance in liabilities or outstanding redeemable claims unless a separate legally approved instrument explicitly creates that holder right. Do not calculate an ORB price from a target valuation.

### Issuance / redemption gates

All of the following must be true before any production issuance or redemption feature is enabled:

- Written legal classification and required Ethiopian regulatory authorization.
- Approved issuer/custodian structure and enforceable holder terms.
- Independently verified reserve assets and liabilities.
- Liquidity and redemption stress tests.
- Dual-control approvals, immutable audit trail and incident procedures.
- Independent audit and successful end-to-end tests with regulated partners.

AI may classify documents, identify discrepancies, summarize risk and prepare reports. AI must not approve assets, set prices, change balances, issue units, promise redemption, or submit transfers.

## Security model

- Keep reserve tables inaccessible to ordinary members by default.
- Do not add broad `authenticated USING (true)` policies.
- Use a dedicated institutional role / trusted server-side workflow for submissions and approvals.
- Keep evidence files in private Storage buckets with per-record authorization and signed, short-lived access.
- Separate submitter, verifier and final approver duties.
- Use append-only audit events; no user-supplied metadata or client-side role claims for authorization.
- Prefer invoker-rights views and least-privilege grants. Check both table grants and RLS policies.
- Do not expose service-role credentials in the browser.

## Existing implementation notes

The current schema is an initial reserve framework, not yet a complete asset governance system. Existing `orbit_reserve_assets` fields are limited to asset type, institution, currency, reported amount, USD equivalent, verification status and basic evidence metadata. It does not yet model legal ownership, valuation methodology/date, encumbrances, liquidity, haircuts, custody evidence, document checksums, or append-only review events.

The current `orbit_etb_reserve_verifications` table is limited to ETB bank deposits, cash equivalents and government securities. It should not be treated as a complete general-purpose asset register.

A future migration should be prepared only after reviewing the complete existing migration history and designing institutional authorization. Do not apply schema changes directly to production from this first UI release.

## Acceptance criteria

- The member UI is read-only.
- It clearly distinguishes target/configuration fields from verified facts.
- Inaccessible reserve data is shown as restricted/unavailable, not as zero assets.
- Issuance remains disabled.
- Existing ORB account balances, journal entries and transfers remain unchanged.
- Automated tests cover loading, permission-denied, empty, and populated states.
- No public asset valuation, ORB price, or redemption promise is shown.
