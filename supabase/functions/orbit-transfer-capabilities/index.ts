import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" });

  const authHeader = req.headers.get("Authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "authentication_required" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) {
    return json(503, { error: "server_configuration_incomplete" });
  }

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json(401, { error: "invalid_session" });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: routes, error: routeError } = await admin
    .from("orbit_payout_provider_routes")
    .select("id,provider_code,environment,source_country,destination_country,source_currency,destination_currency,payout_method,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,min_amount_minor,max_amount_minor")
    .limit(100);

  if (routeError) return json(503, { error: "route_catalog_unavailable" });

  const safeRoutes = (routes || []).map((r) => {
    const verified = r.route_status === "enabled"
      && r.contract_status === "verified"
      && r.regulatory_status === "verified"
      && r.compliance_status === "verified"
      && r.settlement_status === "verified"
      && r.security_status === "verified";
    return {
      id: r.id,
      provider: r.provider_code,
      environment: r.environment,
      corridor: {
        sourceCountry: r.source_country,
        destinationCountry: r.destination_country,
        sourceCurrency: r.source_currency,
        destinationCurrency: r.destination_currency,
        payoutMethod: r.payout_method,
      },
      status: verified ? "eligible_for_provider_quote_review" : "disabled_pending_verification",
      amountLimitsMinor: { min: r.min_amount_minor, max: r.max_amount_minor },
    };
  });

  const eligible = safeRoutes.filter((r) => r.status === "eligible_for_provider_quote_review");
  return json(200, {
    product: "ORBIT",
    capability: "external_transfer_route_readiness",
    authenticated: true,
    liveMoneyMovementEnabled: false,
    quoteAvailable: false,
    transferSubmissionAvailable: false,
    routeCount: safeRoutes.length,
    eligibleForProviderQuoteReview: eligible.length,
    routes: safeRoutes,
    note: "This endpoint is read-only. It never creates a quote, beneficiary, transfer, payment, or ledger entry. Live transfers require a contracted provider, regulator approval where applicable, verified beneficiary, server-side quote, and transaction-level user confirmation.",
  });
});
