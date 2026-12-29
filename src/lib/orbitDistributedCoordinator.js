/**
 * Distributed execution coordinator over an atomic persistence adapter.
 * The store must implement compare-and-set lease acquisition and append-only
 * event writes transactionally (e.g. Postgres RPC). In-memory locks are not
 * a production substitute. Fencing tokens prevent stale workers from acting.
 */
const TERMINAL = new Set(["settled", "failed", "cancelled"]);
const TRANSITIONS = Object.freeze({
  created: new Set(["quoted", "cancelled"]),
  quoted: new Set(["authorized", "cancelled"]),
  authorized: new Set(["submitting", "cancelled"]),
  submitting: new Set(["submitted_pending_verification", "unknown", "failed"]),
  unknown: new Set(["submitted_pending_verification", "failed"]),
  submitted_pending_verification: new Set(["proof_pending", "failed"]),
  proof_pending: new Set(["settled", "failed"])
});

export function validateCoordinatorStore(store) {
  for (const method of ["acquireLease", "appendEvent", "readExecution"]) {
    if (typeof store?.[method] !== "function") throw new Error("atomic_execution_store_required");
  }
  return true;
}

export async function acquireExecutionLease({ store, executionId, workerId, now = Date.now(), leaseMs = 15000 }) {
  validateCoordinatorStore(store);
  if (!executionId || !workerId || !Number.isSafeInteger(now) || !Number.isSafeInteger(leaseMs) || leaseMs < 1000) {
    throw new Error("execution_lease_arguments_invalid");
  }
  const lease = await store.acquireLease({ executionId, workerId, now, leaseUntil: now + leaseMs });
  if (!lease?.acquired || !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken <= 0) {
    return Object.freeze({ acquired: false, reason: "lease_unavailable" });
  }
  return Object.freeze({ acquired: true, executionId, workerId, fencingToken: lease.fencingToken, leaseUntil: now + leaseMs });
}

export async function appendExecutionTransition({ store, lease, expectedState, nextState, eventId, payload = {}, now = Date.now() }) {
  validateCoordinatorStore(store);
  if (!lease?.acquired || !Number.isSafeInteger(lease.fencingToken)) throw new Error("valid_fenced_lease_required");
  if (!TRANSITIONS[expectedState]?.has(nextState)) throw new Error("execution_state_transition_invalid");
  if (TERMINAL.has(expectedState) || !eventId || !Number.isSafeInteger(now)) throw new Error("execution_event_invalid");
  // Store must atomically enforce current lease owner/fencing token, expected
  // state, event id uniqueness, and append-only event persistence.
  const result = await store.appendEvent({
    executionId: lease.executionId, workerId: lease.workerId, fencingToken: lease.fencingToken,
    expectedState, nextState, eventId, payload, occurredAt: now
  });
  if (!result?.committed) throw new Error(result?.reason || "execution_event_not_committed");
  return Object.freeze({ committed: true, executionId: lease.executionId, state: nextState, eventSequence: result.eventSequence });
}

export async function readExecutionSnapshot({ store, executionId }) {
  validateCoordinatorStore(store);
  const snapshot = await store.readExecution({ executionId });
  if (!snapshot || snapshot.executionId !== executionId || !Array.isArray(snapshot.events)) {
    throw new Error("execution_snapshot_invalid");
  }
  return Object.freeze({ ...snapshot, events: Object.freeze([...snapshot.events]) });
}
