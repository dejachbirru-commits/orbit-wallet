import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const secret = Deno.env.get("CHAPA_SECRET_KEY");
    if (!secret) return reply({ error: "Chapa is not configured." }, 503);
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({ error: "Sign in is required." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return reply({ error: "Your ORBIT session is invalid or expired." }, 401);
    const { tx_ref } = await req.json();
    if (typeof tx_ref !== "string" || !/^ORBIT-[0-9a-f-]{36}$/i.test(tx_ref))
      return reply({ error: "Invalid payment reference." }, 400);

    const admin = createClient(url, service);
    const { data: order, error: orderError } = await admin.from("orbit_payment_orders")
      .select("id,owner_id,amount_etb,currency_code,status,provider_reference,tx_ref")
      .eq("tx_ref", tx_ref).eq("owner_id", user.id).single();
    if (orderError || !order) return reply({ error: "Payment not found." }, 404);
    if (order.status === "paid") return reply({ status: "paid", tx_ref, already_verified: true });

    const response = await fetch("https://api.chapa.co/v1/transaction/verify/" + encodeURIComponent(tx_ref), {
      headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" }
    });
    const result = await response.json();
    const payment = result?.data;
    const verifiedAmount = Number(payment?.amount);
    const isPaid = response.ok && result?.status === "success" &&
      String(payment?.status).toLowerCase() === "success" &&
      String(payment?.currency).toUpperCase() === "ETB" &&
      Number.isFinite(verifiedAmount) && Math.round(verifiedAmount * 100) === Math.round(Number(order.amount_etb) * 100) &&
      payment?.tx_ref === tx_ref;
    if (!isPaid) {
      return reply({ status: String(payment?.status || "pending").toLowerCase(), tx_ref,
        message: "Payment is not verified as successful. No ORBIT balance has been credited." });
    }
    const { error: updateError } = await admin.from("orbit_payment_orders").update({
      status: "paid", provider_reference: String(payment.reference || "").slice(0, 120), verified_at: new Date().toISOString()
    }).eq("id", order.id).eq("status", "pending");
    if (updateError) throw updateError;
    return reply({ status: "paid", tx_ref, amount: verifiedAmount, currency: "ETB",
      message: "Chapa payment verified. This is a merchant payment receipt, not a wallet deposit." });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Payment verification failed." }, 500);
  }
});
