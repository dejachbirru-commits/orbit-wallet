import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const apiToken = Deno.env.get("AFROMESSAGE_TOKEN");
  const sender = Deno.env.get("AFROMESSAGE_SENDER");
  const identifierId = Deno.env.get("AFROMESSAGE_IDENTIFIER_ID");

  if (!hookSecret || !apiToken || !sender) {
    console.error("AfroMessage SMS hook configuration is incomplete");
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
    const payload: Record<string, string> = {
      sender,
      to: phone,
      message: `Your ORBIT verification code is: ${otp}. Do not share this code with anyone.`,
    };
    if (identifierId) payload.from = identifierId;

    const response = await fetch("https://api.afromessage.com/api/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.acknowledge !== "success") {
      console.error("AfroMessage rejected an OTP request", { httpStatus: response.status });
      return json({ error: "SMS provider could not accept the message" }, 502);
    }

    return json({});
  } catch (error) {
    console.error("AfroMessage request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "SMS delivery request failed" }, 502);
  }
});
