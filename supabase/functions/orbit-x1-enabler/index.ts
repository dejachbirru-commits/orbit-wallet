import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const enc = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
const dec = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
const bytes = (value: string) => new TextEncoder().encode(value);
const canonical = (value: unknown) => JSON.stringify(value);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const auth = req.headers.get("Authorization") || "";
  const token = (auth.startsWith("Bearer ") ? auth.slice(7) : auth);
  if (!token) return reply(401, { error: "authentication_required" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const privateJwkText = Deno.env.get("ORBIT_X1_PRIVATE_JWK");
  const keyId = Deno.env.get("ORBIT_X1_KEY_ID") || "ORBIT-X1-ED25519-01";
  if (!url || !anon || !service || !privateJwkText) {
    return reply(503, { error: "x1_signing_key_not_configured", required_secret: "ORBIT_X1_PRIVATE_JWK", note: "The signing key must be configured as a server-side Edge Function secret. No key material is accepted from the browser." });
  }

  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "invalid_session" });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  let privateJwk: JsonWebKey;
  try { privateJwk = JSON.parse(privateJwkText); } catch { return reply(503, { error: "invalid_server_signing_key" }); }
  if (privateJwk.kty !== "OKP" || privateJwk.crv !== "Ed25519" || !privateJwk.d || !privateJwk.x) {
    return reply(503, { error: "invalid_server_signing_key", expected: "Ed25519 private JWK" });
  }

  try {
    const signingKey = await crypto.subtle.importKey("jwk", privateJwk, { name: "Ed25519" }, false, ["sign"]);
    const publicJwk: JsonWebKey = { kty: "OKP", crv: "Ed25519", x: privateJwk.x, ext: true };
    const verifyKey = await crypto.subtle.importKey("jwk", publicJwk, { name: "Ed25519" }, false, ["verify"]);

    if (input.action === "create") {
      const scope = typeof input.scope === "string" ? input.scope : "transfer_intent";
      if (!["transfer_intent", "identity_proof", "message_authentication"].includes(scope)) {
        return reply(400, { error: "unsupported_scope" });
      }
      const amountMinor = input.amountMinor;
      if (scope === "transfer_intent" && (!Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0)) {
        return reply(400, { error: "amount_minor_must_be_positive_integer" });
      }
      const currency = typeof input.currency === "string" ? input.currency.toUpperCase() : "ETB";
      if (scope === "transfer_intent" && currency !== "ETB") return reply(400, { error: "unsupported_currency_for_initial_x1", supported: ["ETB"] });
      const requiredBinding = ["sourceAccountId", "quoteId", "quoteFingerprint", "idempotencyKey", "recipientFingerprint"];
      if (scope === "transfer_intent" && (input.senderConfirmed !== true ||
          requiredBinding.some(key => typeof input[key] !== "string" || input[key].length < 8 || input[key].length > 160))) {
        return reply(400, { error: "explicit_confirmation_and_complete_transfer_binding_required" });
      }
      if (scope === "transfer_intent") {
        const { data: quote, error: quoteError } = await admin
          .from("orbit_transfer_quotes")
          .select("id,owner_id,source_account_id,recipient_account_id,currency_code,amount_minor,fee_minor,recipient_fingerprint,quote_fingerprint,idempotency_key,status,expires_at")
          .eq("id", input.quoteId)
          .eq("owner_id", userData.user.id)
          .eq("status", "issued")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle();
        if (quoteError) return reply(503, { error: "trusted_quote_lookup_unavailable" });
        if (!quote || quote.source_account_id !== input.sourceAccountId ||
            quote.currency_code !== currency || Number(quote.amount_minor) !== Number(amountMinor) ||
            quote.quote_fingerprint !== input.quoteFingerprint ||
            quote.recipient_fingerprint !== input.recipientFingerprint ||
            quote.idempotency_key !== input.idempotencyKey || Number(quote.fee_minor) < 0) {
          return reply(409, { error: "quote_missing_expired_or_binding_mismatch" });
        }
        const { data: sourceAccount, error: accountError } = await admin
          .from("orbit_accounts")
          .select("id,owner_id,currency_code,status")
          .eq("id", quote.source_account_id)
          .maybeSingle();
        if (accountError) return reply(503, { error: "source_account_check_unavailable" });
        if (!sourceAccount || sourceAccount.owner_id !== userData.user.id ||
            sourceAccount.currency_code !== "ETB" || sourceAccount.status !== "active") {
          return reply(403, { error: "active_owned_etb_source_account_required" });
        }
      }
      const now = Math.floor(Date.now() / 1000);
      const payload = {
        protocol: "ORBIT-X1",
        version: 1,
        keyId,
        jti: crypto.randomUUID(),
        subject: userData.user.id,
        scope,
        currency: scope === "transfer_intent" ? currency : null,
        amountMinor: scope === "transfer_intent" ? amountMinor : null,
        sourceAccountId: scope === "transfer_intent" ? input.sourceAccountId : null,
        quoteId: scope === "transfer_intent" ? input.quoteId : null,
        quoteFingerprint: scope === "transfer_intent" ? input.quoteFingerprint : null,
        idempotencyKey: scope === "transfer_intent" ? input.idempotencyKey : null,
        recipientFingerprint: scope === "transfer_intent" ? input.recipientFingerprint : null,
        recipientReference: typeof input.recipientReference === "string" ? input.recipientReference.slice(0, 160) : null,
        issuedAt: now,
        expiresAt: now + 300,
        environment: "test",
        settlement: "not_submitted",
      };
      const protectedHeader = { alg: "EdDSA", typ: "ORBIT-X1", kid: keyId };
      const signingInput = enc(bytes(canonical(protectedHeader))) + "." + enc(bytes(canonical(payload)));
      const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", signingKey, bytes(signingInput)));
      return reply(200, {
        protocol: "ORBIT-X1",
        envelope: signingInput + "." + enc(signature),
        payload,
        publicKey: publicJwk,
        verification: "signature_generated",
        moneyMovement: false,
        note: "This is a signed test authorization envelope. It does not debit a wallet, create funds, or submit an external payout."
      });
    }

    if (input.action === "verify") {
      if (typeof input.envelope !== "string") return reply(400, { error: "envelope_required" });
      const parts = input.envelope.split(".");
      if (parts.length !== 3) return reply(400, { error: "malformed_envelope" });
      let header: Record<string, unknown>, payload: Record<string, unknown>;
      try {
        header = JSON.parse(new TextDecoder().decode(dec(parts[0])));
        payload = JSON.parse(new TextDecoder().decode(dec(parts[1])));
      } catch { return reply(400, { error: "malformed_envelope" }); }
      const now = Math.floor(Date.now() / 1000);
      const allowedScopes = ["transfer_intent", "identity_proof", "message_authentication"];
      const issuedAt = Number(payload.issuedAt);
      const expiresAt = Number(payload.expiresAt);
      const validJti = typeof payload.jti === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.jti);
      const bindingFields = ["sourceAccountId", "quoteId", "quoteFingerprint", "idempotencyKey", "recipientFingerprint"];
      const validTransfer = payload.scope !== "transfer_intent" ||
        (payload.currency === "ETB" && Number.isSafeInteger(payload.amountMinor) &&
          Number(payload.amountMinor) > 0 &&
          bindingFields.every(key => typeof payload[key] === "string" && payload[key].length >= 8 && payload[key].length <= 160) &&
          (payload.recipientReference === null ||
            (typeof payload.recipientReference === "string" && payload.recipientReference.length <= 160)));
      if (header.alg !== "EdDSA" || header.typ !== "ORBIT-X1" || header.kid !== keyId ||
          payload.protocol !== "ORBIT-X1" || payload.version !== 1 || payload.keyId !== keyId ||
          payload.subject !== userData.user.id || !validJti ||
          !allowedScopes.includes(String(payload.scope)) || payload.environment !== "test" ||
          payload.settlement !== "not_submitted" ||
          !Number.isInteger(issuedAt) || !Number.isInteger(expiresAt) ||
          issuedAt > now + 30 || expiresAt <= now || expiresAt <= issuedAt ||
          expiresAt - issuedAt > 300 || !validTransfer) {
        return reply(400, { valid: false, error: "envelope_claims_invalid_or_expired" });
      }
      const signingInput = parts[0] + "." + parts[1];
      const valid = await crypto.subtle.verify("Ed25519", verifyKey, dec(parts[2]), bytes(signingInput));
      if (!valid) return reply(400, { valid: false, error: "signature_invalid" });
      let authorizationRecordId: string | null = null;
      if (payload.scope === "transfer_intent") {
        const { data: recordId, error: consumeError } = await admin.rpc("orbit_x1_consume_transfer_authorization", {
          p_nonce: payload.jti,
          p_key_id: keyId,
          p_subject_id: userData.user.id,
          p_expires_at: new Date(Number(payload.expiresAt) * 1000).toISOString(),
          p_source_account_id: payload.sourceAccountId,
          p_currency_code: payload.currency,
          p_amount_minor: payload.amountMinor,
          p_quote_id: payload.quoteId,
          p_quote_fingerprint: payload.quoteFingerprint,
          p_idempotency_key: payload.idempotencyKey,
          p_recipient_fingerprint: payload.recipientFingerprint,
          p_issued_at: new Date(Number(payload.issuedAt) * 1000).toISOString()
        });
        if (consumeError) {
          if (consumeError.code === "23505") return reply(409, { valid: false, error: "replay_or_duplicate_idempotency_key" });
          return reply(503, { valid: false, error: "authorization_record_unavailable" });
        }
        authorizationRecordId = recordId;
      } else {
        const { error: nonceError } = await admin.from("orbit_x1_nonces").insert({
          nonce: payload.jti, key_id: keyId, subject_id: userData.user.id,
          expires_at: new Date(Number(payload.expiresAt) * 1000).toISOString()
        });
        if (nonceError) {
          if (nonceError.code === "23505") return reply(409, { valid: false, error: "replay_detected" });
          return reply(503, { valid: false, error: "replay_protection_unavailable" });
        }
      }
      return reply(200, {
        valid: true, protocol: "ORBIT-X1", scope: payload.scope,
        payload, authorizationRecordId, environment: payload.environment, replayProtected: true,
        moneyMovement: false,
        note: "Signature and ownership verified; authorization evidence is durably consumed. This does not prove funds, settlement, or external network acceptance."
      });
    }
    return reply(400, { error: "action_must_be_create_or_verify" });
  } catch {
    return reply(500, { error: "x1_protocol_operation_failed" });
  }
});