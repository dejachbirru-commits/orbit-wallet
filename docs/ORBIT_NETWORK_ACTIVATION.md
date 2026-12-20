# ORBIT Network activation

The Messages, Approvals, Lending Market and Community modules now use Supabase-backed records instead of page-session demo data.

## Required database setup

Apply the migrations in order to the Supabase project already configured for ORBIT:

- `202612210007_orbit_network_workflows.sql`
- `202612210008_orbit_network_write_hardening.sql`

Open the [Supabase SQL Editor](https://supabase.com/dashboard/project/yreldfrbqpocgymszoif/sql/new), paste and run each migration in order. Do not run migration 008 before 007.

## How the workflows work

- **Messages:** authenticated users send direct messages to another ORBIT user's UUID. Only sender and recipient can read the thread.
- **Approvals:** a requester submits an approval to an approver's ORBIT UUID. Only the assigned owner can decide. Decisions are recorded by a restricted database function and never release money.
- **Lending market:** authenticated users can publish and discover ETB financing listings. Listings are not offers, credit approvals or disbursements.
- **Community:** authenticated members publish posts and like/unlike posts. Private identity and financial details should never be posted.

## Account access

The Network module shares the Supabase Auth session with ORBIT Ledger and ORBIT Payments. A member must create/confirm an ORBIT account and sign in. To contact another member, the sender needs that member's ORBIT user UUID; public email addresses are not exposed as a directory.

## Still external / not activated

Applying migrations is a database operation and is not performed by the GitHub build. Live bank/mobile-money transfers, Telebirr disbursements, cards, FX execution, lending contracts, investment execution, KYC verification and regulated stored-value balances require approved provider/regulated-partner agreements, production credentials, compliance controls and server-side services. ORBIT does not represent these as live.
