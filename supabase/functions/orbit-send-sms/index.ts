import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const apiKey = Deno.env.get("SMS251_API_KEY");
  const senderId = Deno.env.get("SMS251_SENDER_ID");

  if (!hookSecret || !apiKey || !senderId) {
    console.error("SMS hook configuration is incomplete");
    return json({ error: "SMS service is not configured" }, 500);
  }

  let event: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    const rawBody = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const headers = Object.fromEntries(req.headers.entries());
    event = new Webhook(secret).verify(rawBody, headers) as typeof event;
  } catch {
    return json({ error: "Invalid hook signature or payload" }, 401);
  }

  const phone = event.user?.phone;
  const otp = event.sms?.otp;
  if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone) || !otp || !/^\d{4,10}$/.test(otp)) {
    return json({ error: "Invalid phone verification event" }, 400);
  }

  try {
    const response = await fetch("https://api.251sms.com/api/v3/sms/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        recipient: phone,
        sender_id: senderId,
        type: "plain",
        message: `Your ORBIT verification code is: ${otp}. Do not share this code with anyone.`,
      }),
      signal: AbortSignal.timeout(4000),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.status !== "success") {
      console.error("251SMS rejected an OTP request", { httpStatus: response.status });
      return json({ error: "SMS provider could not accept the message" }, 502);
    }

    return json({});
  } catch (error) {
    console.error("251SMS request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "SMS delivery request failed" }, 502);
  }
});
