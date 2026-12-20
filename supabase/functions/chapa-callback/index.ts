import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const txRef = new URL(req.url).searchParams.get("tx_ref");
  if (!txRef || !/^ORBIT-[0-9a-f-]{36}$/i.test(txRef)) return new Response("Invalid reference", { status: 400 });
  const url = Deno.env.get("SUPABASE_URL")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const secret = Deno.env.get("CHAPA_SECRET_KEY");
  if (!secret) return new Response("Payment provider not configured", { status: 503 });
  const admin = createClient(url, service);
  const { data: order, error } = await admin.from("orbit_payment_orders")
    .select("id,amount_etb,status").eq("tx_ref", txRef).single();
  if (error || !order) return new Response("Payment not found", { status: 404 });
  if (order.status === "paid") return new Response("Already verified", { status: 200 });
  const response = await fetch("https://api.chapa.co/v1/transaction/verify/" + encodeURIComponent(txRef), {
    headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" }
  });
  const result = await response.json();
  const payment = result?.data;
  const amount = Number(payment?.amount);
  const verified = response.ok && result?.status === "success" &&
    String(payment?.status).toLowerCase() === "success" &&
    String(payment?.currency).toUpperCase() === "ETB" &&
    Number.isFinite(amount) && Math.round(amount * 100) === Math.round(Number(order.amount_etb) * 100) &&
    payment?.tx_ref === txRef;
  if (!verified) return new Response("Payment not verified", { status: 202 });
  const { error: updateError } = await admin.from("orbit_payment_orders").update({
    status: "paid", provider_reference: String(payment.reference || "").slice(0, 120),
    verified_at: new Date().toISOString()
  }).eq("id", order.id).eq("status", "pending");
  if (updateError) return new Response("Could not record verification", { status: 500 });
  return new Response("Verified", { status: 200 });
});
