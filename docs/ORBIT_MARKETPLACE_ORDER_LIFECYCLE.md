# ORBIT Marketplace Order Lifecycle

## Purpose

The marketplace must continue after a seller accepts a purchase request and the buyer's ORB transfer is posted. This layer records what happens after payment without conflating payment with delivery or completion.

## Order lifecycle

1. **Paid** — the existing marketplace settlement RPC has posted the buyer-to-seller ORB journal transfer. The same database transaction creates an order and a `payment_settled` event.
2. **Fulfilled** — the seller records that the item or service has been provided. The seller may attach a short fulfilment note.
3. **Completed** — the buyer confirms receipt or completion.
4. **Disputed** — the buyer records a reason if the order is not satisfactory. The record is visible to both participants.

The order is distinct from the original workflow request. The workflow's legacy `completed` state means payment settlement completed; the order state tracks fulfilment separately.

## Security and accounting

- Only the buyer and seller can read an order or its event history.
- Only the seller can mark an order fulfilled.
- Only the buyer can confirm completion or open a dispute.
- Each state transition locks the order row and validates its current state.
- Event writes occur inside the same transaction as each state change.
- No client can insert or update order rows or event rows directly.
- This migration does not issue, burn, revalue, transfer, or refund ORB beyond the existing purchase settlement call.
- A dispute does not automatically reverse payment. A refund flow must be designed as a separate, auditable, balanced ledger operation before any refund can be represented as paid.

## Deployment boundary

This is a new migration and RPC layer only. It is not applied to production by this change. Apply it first to an isolated test database, then test buyer/seller permissions, concurrent state transitions, idempotent payment retries, and unchanged historical ledger balances before production rollout.
