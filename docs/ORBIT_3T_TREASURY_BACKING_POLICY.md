# ORBIT 3T ORB treasury-backing policy

## Fixed internal monetary parameters

- Fixed ORB supply ceiling: 3,000,000,000,000 ORB.
- Intended internal reference denomination: ETB 795 per ORB.
- Required full-supply backing: ETB 2,385,000,000,000,000 (ETB 2.385 quadrillion).
- Scope: private ORBIT internal ledger; no public trading or external circulation is enabled by this policy.

## What the software enforces

Migration `20261224040000_orbit_require_full_3t_reserve_backing.sql` changes reserve calculations to compare valid verified reserves against the **entire 3 trillion ORB supply**, not only the circulating amount. It adds a database trigger that blocks insertion of the immutable 3T owner-allocation record unless currently valid, independently verified ETB reserve evidence covers the full requirement.

Reserve evidence must identify the custodian, asset type, amount, evidence reference, independent verifier, verification report, and validity period. Only evidence with status `verified`, a verification timestamp, and an unexpired validity period counts. The reserve evidence table remains service-role-only.

The refresh function always leaves issuance disabled. The backing gate does not create assets, verify bank balances by itself, or make an internal reference rate into a redeemable promise.

## Activation status

The migration must be applied to the connected Supabase project. No verified reserve evidence or custodian statements have been supplied in this repository, so the 3T ORB owner allocation remains blocked until actual reserves meet the requirement and independent verification is recorded by the authorized reserve-control service.

Do not treat the planned supply, ledger control accounts, indicative ETB reference, or UI display as cash, wealth, or withdrawable funds.
