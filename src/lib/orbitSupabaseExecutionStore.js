/**
 * Server-only Supabase persistence adapter for ORBIT distributed execution.
 *
 * IMPORTANT: construct this with a Supabase client initialized using the
 * service-role key inside a trusted Edge Function/server process only.
 * Never import this module into browser code or expose the service key.
 */
export function createOrbitSupabaseExecutionStore(serviceClient, { now = Date.now } = {}) {
  if (!serviceClient || typeof serviceClient.rpc !== "function" || typeof serviceClient.from !== "function") {
    throw new Error("supabase_service_client_required");
  }

  return Object.freeze({
    async createExecution({ ownerId, idempotencyKey }) {
      if (!ownerId || typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
        throw new Error("execution_creation_arguments_invalid");
      }
      const { data, error } = await serviceClient.rpc("orbit_create_execution", {
        p_owner_id: ownerId,
        p_idempotency_key: idempotencyKey
      });
      if (error) throw new Error(error.code || "execution_create_failed");
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.execution_id) throw new Error("execution_create_result_invalid");
      return Object.freeze({
        executionId: row.execution_id,
        state: row.state,
        version: Number(row.version),
        created: row.created === true
      });
    },

    async acquireLease({ executionId, workerId, leaseUntil }) {
      if (!executionId || !workerId || !Number.isFinite(leaseUntil)) throw new Error("execution_lease_arguments_invalid");
      const currentTime = now();
      if (!Number.isSafeInteger(currentTime)) throw new Error("execution_clock_invalid");
      const leaseMs = Math.max(1000, Math.min(120000, Math.floor(leaseUntil - currentTime)));
      const { data, error } = await serviceClient.rpc("orbit_claim_execution_lease", {
        p_execution_id: executionId,
        p_worker_id: workerId,
        p_lease_ms: leaseMs
      });
      if (error) throw new Error(error.code || "execution_lease_rpc_failed");
      const row = Array.isArray(data) ? data[0] : data;
      return Object.freeze({
        acquired: row?.acquired === true,
        fencingToken: row?.fencing_token == null ? null : Number(row.fencing_token),
        leaseUntil: row?.lease_until || null
      });
    },

    async appendEvent({ executionId, workerId, fencingToken, expectedState, nextState, eventId, payload = {} }) {
      const { data, error } = await serviceClient.rpc("orbit_append_execution_event", {
        p_execution_id: executionId,
        p_worker_id: workerId,
        p_fencing_token: fencingToken,
        p_expected_state: expectedState,
        p_next_state: nextState,
        p_event_id: eventId,
        p_payload: payload
      });
      if (error) throw new Error(error.code || "execution_event_rpc_failed");
      const row = Array.isArray(data) ? data[0] : data;
      return Object.freeze({
        committed: row?.committed === true,
        eventSequence: row?.event_sequence == null ? null : Number(row.event_sequence),
        reason: row?.reason || null
      });
    },

    async readExecution({ executionId }) {
      const { data: execution, error } = await serviceClient
        .from("orbit_execution_coordinations")
        .select("execution_id,owner_id,idempotency_key,state,lease_owner,lease_until,fencing_token,version,created_at,updated_at")
        .eq("execution_id", executionId)
        .maybeSingle();
      if (error) throw new Error(error.code || "execution_read_failed");
      if (!execution) return null;
      const { data: events, error: eventError } = await serviceClient
        .from("orbit_execution_events")
        .select("event_sequence,event_id,worker_id,fencing_token,expected_state,next_state,payload,occurred_at")
        .eq("execution_id", executionId)
        .order("event_sequence", { ascending: true });
      if (eventError) throw new Error(eventError.code || "execution_events_read_failed");
      return Object.freeze({
        executionId: execution.execution_id,
        state: execution.state,
        version: Number(execution.version),
        fencingToken: Number(execution.fencing_token),
        events: Object.freeze((events || []).map(event => Object.freeze({
          sequence: Number(event.event_sequence),
          eventId: event.event_id,
          workerId: event.worker_id,
          fencingToken: Number(event.fencing_token),
          expectedState: event.expected_state,
          nextState: event.next_state,
          payload: event.payload,
          occurredAt: event.occurred_at
        })))
      });
    }
  });
}
