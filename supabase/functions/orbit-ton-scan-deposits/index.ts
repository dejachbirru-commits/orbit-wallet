import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TREASURY = "UQCa9-qxIxHNihV97visfhyYNQr5ANvrUR3TPfLXEBpBrFwi";
const USDT_MASTER = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function rawAddress(value: string): string {
  if (/^-?\d:[0-9a-f]{64}$/i.test(value)) return value.toLowerCase();
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  if (decoded.length !== 36) throw new Error("Invalid TON address encoding.");
  const wcByte = decoded.charCodeAt(1);
  const wc = wcByte > 127 ? wcByte - 256 : wcByte;
  const hash = Array.from(decoded.slice(2, 34)).map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return wc + ":" + hash;
}
function sameAddress(a: unknown, b: string): boolean {
  if (typeof a !== "string") return false;
  try { return rawAddress(a) === rawAddress(b); } catch { return false; }
}
function displayAmount(atomic: string, decimals: number): string {
  const n = BigInt(atomic);
  const base = 10n ** BigInt(decimals);
  const whole = n / base;
  const fraction = (n % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}
function validHash(value: unknown): value is string {
  return typeof value === "string" && value.length >= 32 && value.length <= 128;
}


async function fetchAllPages(baseUrl: URL, arrayKey: string, headers: Record<string,string>) {
  const pageSize = 1000;
  const maxPages = 20;
  const all: any[] = [];
  for (let page = 0; page < maxPages; page++) {
    const pageUrl = new URL(baseUrl.toString());
    pageUrl.searchParams.set("limit", String(pageSize));
    pageUrl.searchParams.set("offset", String(page * pageSize));
    const response = await fetch(pageUrl, { headers });
    if (!response.ok) return { ok: false as const, status: response.status, rows: all, complete: false };
    const payload = await response.json();
    const rows = Array.isArray(payload?.[arrayKey]) ? payload[arrayKey] : [];
    all.push(...rows);
    if (rows.length < pageSize) return { ok: true as const, rows: all, complete: true };
  }
  return { ok: true as const, rows: all, complete: false };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply({ error: "ORBIT server configuration is incomplete." }, 503);
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in is required." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return reply({ error: "Your ORBIT session is invalid or expired." }, 401);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: config, error: configError } = await admin.from("orbit_ton_treasury_config")
      .select("network,treasury_address,status").eq("owner_id", user.id).single();
    if (configError || !config || config.status !== "active" || config.network !== "-239" || !sameAddress(config.treasury_address, TREASURY)) {
      return reply({ error: "No active ORBIT Mainnet treasury is configured for this account." }, 409);
    }

    const now = Math.floor(Date.now() / 1000);
    const start = now - 7 * 24 * 60 * 60;
    const apiKey = Deno.env.get("TONCENTER_API_KEY");
    const headers: Record<string,string> = {};
    if (apiKey) headers["X-API-Key"] = apiKey;

    const tonUrl = new URL("https://toncenter.com/api/v3/transactions");
    tonUrl.searchParams.set("account", TREASURY);
    tonUrl.searchParams.set("start_utime", String(start));
    tonUrl.searchParams.set("end_utime", String(now));
    tonUrl.searchParams.set("limit", "1000");
    tonUrl.searchParams.set("sort", "desc");
    const tonPage = await fetchAllPages(tonUrl, "transactions", headers);
    if (!tonPage.ok) return reply({ error: "TON Mainnet transaction index is temporarily unavailable.", provider_status: tonPage.status }, 502);
    const tonRows = tonPage.rows;

    let scanned = 0;
    let inserted = 0;
    for (const tx of tonRows) {
      scanned++;
      const msg = tx?.in_msg;
      if (!msg || tx.description?.aborted !== false || !sameAddress(tx.account, TREASURY) ||
          !sameAddress(msg.destination, TREASURY) || !validHash(tx.hash) || !tx.lt) continue;
      const atomic = String(msg.value ?? "");
      if (!/^[1-9][0-9]*$/.test(atomic)) continue;
      const row = {
        owner_id: user.id, network: "-239", asset_code: "TON", jetton_master: null,
        treasury_address: TREASURY, sender_address: typeof msg.source === "string" ? msg.source : null,
        amount_atomic: atomic, amount_display: displayAmount(atomic, 9),
        transaction_hash: tx.hash, transaction_lt: String(tx.lt),
        transaction_utime: Number(tx.utime) || null, chain_success: true,
        status: "detected_unsettled", raw_event: tx
      };
      const { data, error } = await admin.from("orbit_ton_deposit_events").upsert(row, {
        onConflict: "network,asset_code,transaction_hash,transaction_lt", ignoreDuplicates: true
      }).select("id");
      if (error) throw error;
      inserted += data?.length || 0;
    }

    const jettonUrl = new URL("https://toncenter.com/api/v3/jetton/transfers");
    jettonUrl.searchParams.set("owner_address", TREASURY);
    jettonUrl.searchParams.set("direction", "in");
    jettonUrl.searchParams.set("jetton_master", USDT_MASTER);
    jettonUrl.searchParams.set("start_utime", String(start));
    jettonUrl.searchParams.set("end_utime", String(now));
    jettonUrl.searchParams.set("limit", "1000");
    jettonUrl.searchParams.set("sort", "desc");
    const jettonPage = await fetchAllPages(jettonUrl, "jetton_transfers", headers);
    if (!jettonPage.ok) return reply({ error: "TON USDT transfer index is temporarily unavailable.", provider_status: jettonPage.status, ton_scanned: scanned, ton_inserted: inserted }, 502);
    const jettonRows = jettonPage.rows;

    let usdtScanned = 0;
    let usdtInserted = 0;
    for (const transfer of jettonRows) {
      usdtScanned++;
      if (transfer.transaction_aborted !== false ||
          !sameAddress(transfer.destination, TREASURY) ||
          !sameAddress(transfer.jetton_master, USDT_MASTER) ||
          !validHash(transfer.transaction_hash) || !transfer.transaction_lt) continue;
      const atomic = String(transfer.amount ?? "");
      if (!/^[1-9][0-9]*$/.test(atomic)) continue;
      const row = {
        owner_id: user.id, network: "-239", asset_code: "USDT", jetton_master: USDT_MASTER,
        treasury_address: TREASURY, sender_address: typeof transfer.source === "string" ? transfer.source : null,
        amount_atomic: atomic, amount_display: displayAmount(atomic, 6),
        transaction_hash: transfer.transaction_hash, transaction_lt: String(transfer.transaction_lt),
        transaction_utime: Number(transfer.transaction_utime) || null, chain_success: true,
        status: "detected_unsettled", raw_event: transfer
      };
      const { data, error } = await admin.from("orbit_ton_deposit_events").upsert(row, {
        onConflict: "network,asset_code,transaction_hash,transaction_lt", ignoreDuplicates: true
      }).select("id");
      if (error) throw error;
      usdtInserted += data?.length || 0;
    }

    return reply({
      treasury_address: TREASURY, network: "TON Mainnet",
      lookback_seconds: 7 * 24 * 60 * 60,
      pagination: { page_size: 1000, max_pages_per_asset: 20, ton_complete: tonPage.complete, usdt_complete: jettonPage.complete },
      ton: { scanned, newly_detected: inserted },
      usdt: { scanned: usdtScanned, newly_detected: usdtInserted },
      settlement: "Not performed. Deposits are recorded as detected_unsettled pending ledger-account mapping and explicit settlement controls.",
      warning: (!tonPage.complete || !jettonPage.complete) ? "The 20-page safety ceiling was reached; run another scan after narrowing the time window or configure a durable cursor." : null
    });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Deposit scan failed." }, 500);
  }
});