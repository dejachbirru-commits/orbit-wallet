# ORBIT expansion milestone

This feature branch adds the first universal financial foundation without changing the existing wallet UI or the main branch.

- Purpose-specific account model and validation.
- Balanced double-entry journal primitives.
- Integer-minor-unit amount handling.
- Supabase migration with owner-scoped Row Level Security.
- Automated unit tests for accounting invariants.

The existing wallet remains a Sepolia testnet prototype. Existing fiat tracker entries remain manual local records. This milestone does not connect bank accounts, move fiat, issue real money, or enable live lending.

See [docs/ORBIT-UNIVERSAL-FINANCIAL-ARCHITECTURE.md](docs/ORBIT-UNIVERSAL-FINANCIAL-ARCHITECTURE.md).

Before using real funds, implement and independently review server-side atomic posting, authorization, reconciliation, monitoring, backups and applicable regulatory controls.
