import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
async function getBinance() {
  const symbols = ["BTCUSDT", "ETHUSDT", "TONUSDT"];
  const response = await fetch("https://api.binance.com/api/v3/ticker/24hr?symbols=" + encodeURIComponent(JSON.stringify(symbols)), { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("Binance HTTP " + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 3) throw new Error("Binance returned an incomplete ticker set.");
  return rows.map((t: any) => ({
    symbol: String(t.symbol).replace("USDT", ""), pair: String(t.symbol),
    price_usd: Number(t.lastPrice), change_24h_pct: Number(t.priceChangePercent),
    quote_volume_usd_24h: Number(t.quoteVolume), source: "Binance spot public ticker",
  }));
}
async function getCoinGecko() {
  const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,the-open-network&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true", { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("CoinGecko HTTP " + response.status);
  const d = await response.json();
  const pairs = [["BTC",d.bitcoin],["ETH",d.ethereum],["TON",d["the-open-network"]]];
  if (pairs.some(([,v]) => !v || !Number.isFinite(Number(v.usd)))) throw new Error("CoinGecko returned incomplete quotes.");
  return pairs.map(([symbol,v]: any) => ({
    symbol, pair: symbol + "/USD", price_usd: Number(v.usd),
    change_24h_pct: Number(v.usd_24h_change || 0),
    quote_volume_usd_24h: Number(v.usd_24h_vol || 0),
    source: "CoinGecko public spot API (fallback)",
  }));
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "GET") return json({ error: "GET required" }, 405);
  try {
    const [fxResponse, primary] = await Promise.all([
      fetch("https://open.er-api.com/v6/latest/USD", { headers: { "Accept": "application/json" } }),
      getBinance().catch(() => getCoinGecko()),
    ]);
    if (!fxResponse.ok) throw new Error("FX provider HTTP " + fxResponse.status);
    const fx = await fxResponse.json();
    const etb = Number(fx?.rates?.ETB);
    if (fx?.result !== "success" || !Number.isFinite(etb) || etb <= 0) throw new Error("USD/ETB reference rate unavailable.");
    const quotes = primary.map((q: any) => {
      if (![q.price_usd,q.change_24h_pct,q.quote_volume_usd_24h].every(Number.isFinite) || q.price_usd <= 0) throw new Error("Invalid market quote.");
      return { ...q, price_etb: q.price_usd * etb };
    });
    return json({
      status: "live", quotes,
      fx: { pair: "USD/ETB", rate: etb, source: "ExchangeRate-API open endpoint", provider_updated_at: fx.time_last_update_utc || null },
      generated_at: new Date().toISOString(),
      disclaimer: "Indicative public spot-market data only. These quotes are not ORBIT order execution prices, ETB bank rates, or a promise of liquidity.",
    });
  } catch (error) {
    return json({ status: "unavailable", error: error instanceof Error ? error.message : "Market data unavailable", generated_at: new Date().toISOString() }, 502);
  }
});