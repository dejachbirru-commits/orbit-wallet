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
    if (!secret) return reply({ error: "Chapa is not configured. Add CHAPA_SECRET_KEY to Supabase Edge Function secrets." }, 503);
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({ error: "Sign in is required." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return reply({ error: "Your ORBIT session is invalid or expired." }, 401);

    const body = await req.json();
    const amount = Number(body.amount);
    const firstName = String(body.first_name || "").trim().slice(0, 80);
    const lastName = String(body.last_name || "").trim().slice(0, 80);
    const email = String(body.email || user.email || "").trim().slice(0, 180);
    const phone = String(body.phone_number || "").trim();
    if (!Number.isFinite(amount) || amount < 1 || amount > 1000000 || Math.round(amount * 100) !== amount * 100)
      return reply({ error: "Enter an ETB amount from 1.00 to 1,000,000.00 with at most two decimals." }, 400);
    if (!firstName || !lastName || !/^\S+@\S+\.\S+$/.test(email))
      return reply({ error: "Enter your first name, last name and a valid email address." }, 400);
    if (phone && !/^(09|07)\d{8}$/.test(phone))
      return reply({ error: "Use an Ethiopian mobile number in 09xxxxxxxx or 07xxxxxxxx format." }, 400);

    const txRef = "ORBIT-" + crypto.randomUUID();
    const publicUrl = Deno.env.get("ORBIT_PUBLIC_URL") || req.headers.get("origin") || "";
    const callbackUrl = Deno.env.get("ORBIT_CHAPA_CALLBACK_URL") ||
      (url + "/functions/v1/chapa-callback?tx_ref=" + encodeURIComponent(txRef));
    const returnUrl = (Deno.env.get("ORBIT_RETURN_URL") || publicUrl) +
      (Deno.env.get("ORBIT_RETURN_URL") || publicUrl ? "?payment_ref=" + encodeURIComponent(txRef) : "");
    const admin = createClient(url, service);
    const { error: insertError } = await admin.from("orbit_payment_orders").insert({
      owner_id: user.id, tx_ref: txRef, amount_etb: amount, currency_code: "ETB", status: "pending"
    });
    if (insertError) throw insertError;

    const response = await fetch("https://api.chapa.co/v1/transaction/initialize", {
      method: "POST",
      headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amount.toFixed(2), currency: "ETB", email, first_name: firstName,
        last_name: lastName, phone_number: phone || undefined, tx_ref: txRef,
        callback_url: callbackUrl, return_url: returnUrl,
        customization: { title: "ORBIT payment", description: "Ethiopian Birr payment checkout" }
      })
    });
    const result = await response.json();
    const checkoutUrl = result?.data?.checkout_url;
    if (!response.ok || result?.status !== "success" || !checkoutUrl) {
      await admin.from("orbit_payment_orders").update({ status: "failed" }).eq("tx_ref", txRef);
      return reply({ error: result?.message || "Chapa could not initialize this payment." }, 502);
    }
    await admin.from("orbit_payment_orders").update({ checkout_url: checkoutUrl }).eq("tx_ref", txRef);
    return reply({ tx_ref: txRef, checkout_url: checkoutUrl, status: "pending" });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Payment initialization failed." }, 500);
  }
});
