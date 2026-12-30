import test from "node:test";
import assert from "node:assert/strict";
import { createOrbitSupabaseExecutionStore } from "../src/lib/orbitSupabaseExecutionStore.js";

test("requires a Supabase service client", () => {
  assert.throws(() => createOrbitSupabaseExecutionStore({}), /service_client_required/);
});

test("creates executions through the idempotent service RPC", async () => {
  let call;
  const client = {
    rpc: async (name, args) => {
      call = { name, args };
      return { data: [{ execution_id: "exec-1", state: "created", version: 0, created: true }], error: null };
    },
    from: () => { throw new Error("unexpected_table_access"); }
  };
  const store = createOrbitSupabaseExecutionStore(client);
  const result = await store.createExecution({ ownerId: "owner-1", idempotencyKey: "idempotency-key-0001" });
  assert.equal(call.name, "orbit_create_execution");
  assert.equal(result.executionId, "exec-1");
  assert.equal(result.created, true);
});

test("maps durable lease and event RPC responses", async () => {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === "orbit_claim_execution_lease") return { data: [{ acquired: true, fencing_token: 7, lease_until: "2026-12-30T07:00:00Z" }], error: null };
      return { data: [{ committed: true, event_sequence: 12, reason: null }], error: null };
    },
    from: () => { throw new Error("unexpected_table_access"); }
  };
  const store = createOrbitSupabaseExecutionStore(client);
  const lease = await store.acquireLease({ executionId: "exec-1", workerId: "worker-a", leaseUntil: Date.now() + 10000 });
  assert.equal(lease.acquired, true);
  assert.equal(lease.fencingToken, 7);
  const event = await store.appendEvent({
    executionId: "exec-1", workerId: "worker-a", fencingToken: 7,
    expectedState: "created", nextState: "quoted", eventId: "event-0001", payload: {}
  });
  assert.equal(event.committed, true);
  assert.equal(event.eventSequence, 12);
  assert.equal(calls.length, 2);
});


test("uses the coordinator clock when converting lease expiry to a duration", async () => {
  let call;
  const client = {
    rpc: async (name, args) => {
      call = { name, args };
      return { data: [{ acquired: true, fencing_token: 3, lease_until: "2026-12-30T07:00:10Z" }], error: null };
    },
    from: () => { throw new Error("unexpected_table_access"); }
  };
  const store = createOrbitSupabaseExecutionStore(client, { now: () => 100000 });
  await store.acquireLease({ executionId: "exec-1", workerId: "worker-a", leaseUntil: 110000 });
  assert.equal(call.name, "orbit_claim_execution_lease");
  assert.equal(call.args.p_lease_ms, 10000);
});

test("propagates database errors instead of reporting success", async () => {
  const client = {
    rpc: async () => ({ data: null, error: { code: "42501" } }),
    from: () => { throw new Error("unexpected_table_access"); }
  };
  const store = createOrbitSupabaseExecutionStore(client);
  await assert.rejects(() => store.acquireLease({
    executionId: "exec-1", workerId: "worker-a", leaseUntil: Date.now() + 10000
  }), /42501/);
});
