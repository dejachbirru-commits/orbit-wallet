import { createClient } from "npm:@supabase/supabase-js@2.50.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET" && req.method !== "POST") return response({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return response({ error: "Server configuration is incomplete" }, 503);
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return response({ error: "Sign-in required" }, 401);
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  const user = authData?.user;
  if (authError || !user) return response({ error: "Invalid or expired session" }, 401);

  if (req.method === "GET") {
    const [control, request] = await Promise.all([
      admin.from("orbit_issuance_control").select("workflow_enabled,execution_enabled,maximum_lifetime_issuance_units,one_time_executed,required_independent_approvals").eq("control_key", "ORB_INITIAL_ISSUANCE").maybeSingle(),
      admin.from("orbit_issuance_requests").select("id,requested_units,purpose,request_status,created_at,reviewed_at,executed_at").eq("request_key", "ORB_INITIAL_ISSUANCE").maybeSingle(),
    ]);
    if (control.error || request.error) return response({ error: "Unable to load issuance status" }, 500);
    let approvals: unknown[] = [];
    if (request.data?.id) {
      const result = await admin.from("orbit_issuance_approvals").select("approver_id,decision,created_at").eq("request_id", request.data.id);
      if (result.error) return response({ error: "Unable to load approval status" }, 500);
      approvals = result.data ?? [];
    }
    return response({ control: control.data, request: request.data, approvals });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return response({ error: "Invalid JSON body" }, 400); }
  if (body.action === "submit") {
    const units = Number(body.requested_units);
    const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
    if (!Number.isSafeInteger(units) || units <= 0 || units > 5_000_000_000) return response({ error: "requested_units must be a positive whole number not exceeding 5 billion" }, 400);
    if (purpose.length < 20 || purpose.length > 2000) return response({ error: "Purpose must be between 20 and 2,000 characters" }, 400);
    const { data: control, error: controlError } = await admin.from("orbit_issuance_control").select("workflow_enabled,maximum_lifetime_issuance_units,one_time_executed").eq("control_key", "ORB_INITIAL_ISSUANCE").single();
    if (controlError || !control?.workflow_enabled || control.one_time_executed) return response({ error: "Initial issuance workflow is unavailable or already used" }, 409);
    const { data: registry, error: registryError } = await admin.from("orbit_currency_registry").select("max_supply_units,circulating_supply_units").eq("currency_code", "ORB").single();
    if (registryError || units > Number(registry.max_supply_units) - Number(registry.circulating_supply_units)) return response({ error: "Requested units exceed the remaining ORB supply cap" }, 409);
    const { data, error } = await admin.from("orbit_issuance_requests").insert({
      request_key: "ORB_INITIAL_ISSUANCE", currency_code: "ORB", requested_units: units, purpose,
      legal_evidence_reference: typeof body.legal_evidence_reference === "string" ? body.legal_evidence_reference.trim() || null : null,
      reserve_evidence_reference: typeof body.reserve_evidence_reference === "string" ? body.reserve_evidence_reference.trim() || null : null,
      requested_by: user.id, request_status: "pending",
    }).select("id,requested_units,request_status,created_at").single();
    if (error) return response({ error: error.code === "23505" ? "An initial issuance request already exists" : "Unable to submit issuance request" }, error.code === "23505" ? 409 : 500);
    await admin.from("orbit_issuance_audit").insert({ request_id: data.id, event_type: "request_submitted", actor_id: user.id, event_data: { requested_units: units } });
    return response({ request: data, message: "Request submitted. No ORB has been issued." }, 201);
  }

  if (body.action === "approve" || body.action === "reject") {
    if (user.app_metadata?.orbit_issuance_role !== "approver") return response({ error: "This account is not designated as an independent issuance approver" }, 403);
    const requestId = typeof body.request_id === "string" ? body.request_id : "";
    const legalRef = typeof body.legal_approval_reference === "string" ? body.legal_approval_reference.trim() : "";
    const reserveRef = typeof body.reserve_verification_reference === "string" ? body.reserve_verification_reference.trim() : "";
    if (!requestId || !legalRef || !reserveRef) return response({ error: "Request ID, legal approval reference, and reserve verification reference are required" }, 400);
    const { data: request, error: requestError } = await admin.from("orbit_issuance_requests").select("id,requested_by,request_status").eq("id", requestId).single();
    if (requestError || request.request_status !== "pending") return response({ error: "Request not found or no longer pending" }, 404);
    if (request.requested_by === user.id) return response({ error: "The requester cannot approve their own issuance request" }, 403);
    if (body.action === "approve") {
      const { data: reserve, error: reserveError } = await admin.from("orbit_reserve_assets").select("id").eq("evidence_reference", reserveRef).eq("verification_status", "verified").maybeSingle();
      if (reserveError || !reserve) return response({ error: "The referenced reserve evidence is not independently verified in ORBIT's reserve register" }, 409);
    }
    const { error: approvalError } = await admin.from("orbit_issuance_approvals").insert({
      request_id: requestId, approver_id: user.id, decision: body.action,
      legal_approval_reference: legalRef, reserve_verification_reference: reserveRef,
      notes: typeof body.notes === "string" ? body.notes.slice(0, 1000) : null,
    });
    if (approvalError) return response({ error: approvalError.code === "23505" ? "This approver has already recorded a decision" : "Unable to record approval" }, approvalError.code === "23505" ? 409 : 500);
    const { data: approvals, error: approvalsError } = await admin.from("orbit_issuance_approvals").select("approver_id,decision").eq("request_id", requestId);
    if (approvalsError) return response({ error: "Decision recorded, but quorum status could not be refreshed" }, 500);
    const rejected = approvals.some((a) => a.decision === "reject");
    const approvingIds = new Set(approvals.filter((a) => a.decision === "approve").map((a) => a.approver_id));
    const nextStatus = rejected ? "rejected" : approvingIds.size >= 2 ? "approved" : "pending";
    if (nextStatus !== "pending") await admin.from("orbit_issuance_requests").update({ request_status: nextStatus, reviewed_at: new Date().toISOString() }).eq("id", requestId).eq("request_status", "pending");
    await admin.from("orbit_issuance_audit").insert({ request_id: requestId, event_type: "approval_recorded", actor_id: user.id, event_data: { decision: body.action, approval_count: approvals.length, request_status: nextStatus } });
    return response({ request_status: nextStatus, approval_count: approvals.length, required_independent_approvals: 2, issuance_executed: false, message: "Decision recorded. This workflow does not execute or mint ORB." });
  }
  return response({ error: "Unsupported action" }, 400);
});
