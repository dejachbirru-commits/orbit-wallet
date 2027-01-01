# ORBIT Adaptive Enablement Engine (OAEE)

## Runtime

OAEE has two coordinated loops:

1. **Interactive provider supervisor** — `orbit-route-supervisor` v5 runs when the signed-in External ETB Payments screen refreshes. With a Chapa v2 live key and webhook secret configured, it probes the live ETB balance and payout destination catalogue, records the provider snapshot, reconciles the provider ledger balance into the owner's dedicated Chapa clearing asset against a separate float-equity account, then checks fresh available liquidity. The reconciliation is a new, balanced provider-float journal; it never edits an existing posted journal or credits a customer wallet.
2. **Continuous database safety sweep** — the Supabase `pg_cron` job `orbit-oaee-safety-sweep` runs once per minute. It checks every production route and automatically disables an enabled route if contract, regulatory, compliance, security, settlement, provider-capability, or independent-settlement evidence is absent or expired. It records every run in `orbit_oaee_supervisor_runs`.

## Evidence policy

Evidence is stored in `orbit_oaee_route_evidence`, keyed by provider, payout method, and evidence type. Each record has a verification flag, source, digest, observation time, expiry, and metadata.

The supervisor never treats API reachability as proof that a provider has enabled payouts. Chapa's live balance and destination probes establish API and liquidity observations only. A route is eligible for automatic activation only when the route registry is production-approved and current evidence exists for:

- provider payout capability;
- signed callback verification;
- status polling and recovery;
- adapter conformance;
- independent settlement proof;
- fresh cash-backed provider liquidity.

A successful Chapa payout is independently re-queried at the provider before the ledger is finalized. Only after the verified paid result and posted settlement journal exist does the callback handler write lifecycle evidence for the corresponding payout method.

## Safety invariants

- The supervisor never submits customer payouts.
- It does not alter customer wallet balances or rewrite posted journals.
- Provider float is never inferred from ORBIT's valuation or wallet balances.
- Unknown, stale, or missing evidence fails closed.
- The scheduled sweep disables new submissions on unsafe routes; existing transfer orders remain available for provider verification and settlement/reversal handling.
- SantimPay payout execution still requires its live merchant credentials, activated payout capability, registered static egress, signed callbacks, verified status polling, and cash-backed float.

## Deployment

- `orbit-route-supervisor`: Supabase Edge Function v5 (ACTIVE).
- `orbit-chapa-webhook`: Supabase Edge Function v2 (ACTIVE).
- `orbit-santimpay-webhook`: Supabase Edge Function v2 (ACTIVE).\n- `orbit-oupp-gateway`: Supabase Edge Function v15 (ACTIVE).\n- `orbit-oaee-safety-sweep`: active every-minute `pg_cron` job.
- Database audit/evidence tables: `orbit_oaee_supervisor_runs`, `orbit_oaee_route_evidence`.

The scheduled database loop is continuously active. Provider API probing is performed by the authenticated supervisor when the External ETB Payments screen refreshes; it is not yet an unattended provider-probe loop. The one-minute database sweep is verified active and successful, but it only evaluates stored evidence and disables unsafe routes. A separate scheduler-to-Edge-Function credential path is still needed for unattended external API probes; no service-role key is placed in SQL or browser code. This separation avoids placing a Supabase service-role credential in the database HTTP request queue. To enable unattended provider probing, use a separately secured scheduler credential path rather than exposing the service-role key to `pg_net`.
