const TREASURY = "UQCa9-qxIxHNihV97visfhyYNQr5ANvrUR3TPfLXEBpBrFwi";
const USDT_MASTER = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=15" },
  });

function rawAddress(value: string): string {
  if (/^-?\d:[0-9a-f]{64}$/i.test(value)) return value.toLowerCase();
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  if (decoded.length !== 36) throw new Error("Invalid TON address encoding");
  const wcByte = decoded.charCodeAt(1);
  const wc = wcByte > 127 ? wcByte - 256 : wcByte;
  const hash = Array.from(decoded.slice(2, 34)).map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return wc + ":" + hash;
}
function sameAddress(a: unknown, b: string): boolean {
  if (typeof a !== "string") return false;
  try { return rawAddress(a) === rawAddress(b); } catch { return false; }
}
function decimal(atomic: string, places: number): string {
  const n = BigInt(atomic);
  const base = 10n ** BigInt(places);
  const whole = n / base;
  const fraction = (n % base).toString().padStart(places, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return reply({ error: "Method not allowed" }, 405);
  try {
    const apiKey = Deno.env.get("TONCENTER_API_KEY");
    const headers: Record<string, string> = {};
    if (apiKey) headers["X-API-Key"] = apiKey;
    const accountUrl = new URL("https://toncenter.com/api/v3/accountStates");
    accountUrl.searchParams.set("address", TREASURY);
    const jettonUrl = new URL("https://toncenter.com/api/v3/jetton/wallets");
    jettonUrl.searchParams.set("owner_address", TREASURY);
    jettonUrl.searchParams.set("jetton_address", USDT_MASTER);
    jettonUrl.searchParams.set("limit", "10");
    const [accountResponse, jettonResponse] = await Promise.all([
      fetch(accountUrl, { headers }), fetch(jettonUrl, { headers })
    ]);
    if (!accountResponse.ok) return reply({ error: "TON account-state provider unavailable", provider_status: accountResponse.status }, 502);
    if (!jettonResponse.ok) return reply({ error: "TON USDT balance provider unavailable", provider_status: jettonResponse.status }, 502);
    const [accountPayload, jettonPayload] = await Promise.all([accountResponse.json(), jettonResponse.json()]);
    const accounts = Array.isArray(accountPayload?.accounts) ? accountPayload.accounts : [];
    const account = accounts.find((row: any) => sameAddress(row?.address, TREASURY) || sameAddress(row?.account, TREASURY));
    if (!account) return reply({ error: "Treasury account was not returned by the TON indexer" }, 502);
    const nano = String(account.balance ?? "");
    if (!/^[0-9]+$/.test(nano)) return reply({ error: "TON indexer returned an invalid native balance" }, 502);
    const wallets = Array.isArray(jettonPayload?.jetton_wallets) ? jettonPayload.jetton_wallets : [];
    const usdtWallets = wallets.filter((row: any) =>
      sameAddress(row?.owner, TREASURY) && sameAddress(row?.jetton, USDT_MASTER) && /^[0-9]+$/.test(String(row?.balance ?? ""))
    );
    const usdtAtomic = usdtWallets.reduce((sum: bigint, row: any) => sum + BigInt(String(row.balance)), 0n);
    return reply({
      network: "TON Mainnet", treasury_address: TREASURY, source: "TON Center API v3",
      observed_at: new Date().toISOString(),
      native_ton: { atomic_nano: nano, amount: decimal(nano, 9) },
      usdt_ton: { jetton_master: USDT_MASTER, atomic: usdtAtomic.toString(), decimals: 6, amount: decimal(usdtAtomic.toString(), 6), jetton_wallet_count: usdtWallets.length },
      note: "Read-only on-chain snapshot. It does not prove treasury key ownership, reserve eligibility, ORB backing, or redemption capacity."
    });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Treasury status lookup failed" }, 500);
  }
});