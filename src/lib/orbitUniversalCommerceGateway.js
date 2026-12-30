/**
 * ORBIT Universal Commerce & Settlement Gateway (OUCSG).
 *
 * Provider-neutral orchestration for merchant catalogues and external orders.
 * Adapters must be authorized server-side integrations. This module never
 * treats a submitted order or provider status as payment settlement.
 */
const SAFE_ID = /^[A-Za-z0-9._:-]{6,160}$/;
const CURRENCIES = new Set(["ETB","USD","EUR","GBP","KES","TON","USDT"]);
const ORDER_STATES = new Set(["accepted","pending","failed"]);

function requireSafeId(value, code) {
  if (typeof value !== "string" || !SAFE_ID.test(value)) throw new Error(code);
  return value;
}
function requireHttps(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("product_url_invalid"); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("product_url_must_be_https");
  return url.toString();
}
function requireMinor(value, code, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) throw new Error(code);
  return value;
}

export function createCommerceConnectorRegistry(adapters = []) {
  const map = new Map();
  for (const adapter of adapters) {
    if (!adapter || !SAFE_ID.test(String(adapter.providerCode || "")) ||
        typeof adapter.listProducts !== "function" ||
        typeof adapter.quoteOrder !== "function" ||
        typeof adapter.createOrder !== "function" ||
        typeof adapter.verifyOrder !== "function") throw new Error("commerce_adapter_contract_invalid");
    if (map.has(adapter.providerCode)) throw new Error("duplicate_commerce_provider");
    map.set(adapter.providerCode, adapter);
  }
  return Object.freeze({
    get(code) { return map.get(code) || null; },
    list() { return [...map.keys()]; }
  });
}

export function normalizeMerchantProduct(product, merchant) {
  if (!merchant || merchant.status !== "approved" || merchant.apiAccess !== "authorized") {
    throw new Error("merchant_not_authorized_for_catalog_sync");
  }
  requireSafeId(String(product?.externalProductId || ""), "external_product_id_invalid");
  if (typeof product?.name !== "string" || !product.name.trim() || product.name.length > 180) {
    throw new Error("product_name_invalid");
  }
  const currency = String(product.currency || "").toUpperCase();
  if (!CURRENCIES.has(currency)) throw new Error("product_currency_unsupported");
  requireMinor(product.priceMinor, "product_price_invalid", true);
  if (product.stock !== null && product.stock !== undefined) requireMinor(product.stock, "product_stock_invalid", true);
  return Object.freeze({
    merchantId: requireSafeId(String(merchant.id || ""), "merchant_id_invalid"),
    providerCode: merchant.providerCode,
    externalProductId: String(product.externalProductId),
    name: product.name.trim(),
    description: String(product.description || "").slice(0, 2000),
    currency,
    priceMinor: product.priceMinor,
    stock: product.stock ?? null,
    productUrl: product.productUrl ? requireHttps(product.productUrl) : null,
    syncedAt: Number.isFinite(product.syncedAt) ? product.syncedAt : Date.now()
  });
}

export async function syncMerchantCatalogue({ registry, merchant }) {
  if (!merchant || merchant.status !== "approved" || merchant.apiAccess !== "authorized") {
    throw new Error("merchant_not_authorized_for_catalog_sync");
  }
  const adapter = registry?.get(merchant.providerCode);
  if (!adapter) throw new Error("commerce_adapter_not_installed");
  const raw = await adapter.listProducts({ merchant });
  if (!Array.isArray(raw)) throw new Error("merchant_catalogue_response_invalid");
  const products = raw.map(item => normalizeMerchantProduct(item, merchant));
  const seen = new Set();
  for (const item of products) {
    if (seen.has(item.externalProductId)) throw new Error("duplicate_external_product_id");
    seen.add(item.externalProductId);
  }
  return Object.freeze({ merchantId: merchant.id, providerCode: merchant.providerCode,
    productCount: products.length, products: Object.freeze(products) });
}

export async function quoteCommerceOrder({ registry, merchant, items, buyerId, idempotencyKey, now = Date.now() }) {
  if (!merchant || merchant.status !== "approved" || merchant.apiAccess !== "authorized") throw new Error("merchant_not_authorized");
  requireSafeId(String(buyerId || ""), "buyer_id_invalid");
  requireSafeId(String(idempotencyKey || ""), "idempotency_key_invalid");
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) throw new Error("order_items_invalid");
  const adapter = registry?.get(merchant.providerCode);
  if (!adapter) throw new Error("commerce_adapter_not_installed");
  const normalized = items.map(item => ({
    externalProductId: requireSafeId(String(item.externalProductId || ""), "external_product_id_invalid"),
    quantity: requireMinor(item.quantity, "order_quantity_invalid")
  }));
  const quote = await adapter.quoteOrder({ merchant, items: normalized, buyerId, idempotencyKey });
  if (!quote || !SAFE_ID.test(String(quote.quoteId || "")) ||
      !Number.isSafeInteger(quote.totalMinor) || quote.totalMinor <= 0 ||
      !Number.isSafeInteger(quote.feeMinor) || quote.feeMinor < 0 ||
      !CURRENCIES.has(String(quote.currency || "").toUpperCase()) ||
      !Number.isFinite(quote.expiresAt) || quote.expiresAt <= now) throw new Error("commerce_quote_invalid");
  return Object.freeze({ quoteId: quote.quoteId, merchantId: merchant.id, providerCode: merchant.providerCode,
    buyerId, idempotencyKey, items: Object.freeze(normalized), totalMinor: quote.totalMinor,
    feeMinor: quote.feeMinor, currency: String(quote.currency).toUpperCase(), expiresAt: quote.expiresAt });
}

export async function submitAuthorizedCommerceOrder({ registry, merchant, quote, authorization, now = Date.now() }) {
  if (!quote || !authorization || authorization.confirmed !== true ||
      authorization.quoteId !== quote.quoteId || authorization.buyerId !== quote.buyerId ||
      authorization.idempotencyKey !== quote.idempotencyKey) throw new Error("explicit_order_quote_authorization_required");
  if (quote.merchantId !== merchant?.id || quote.providerCode !== merchant?.providerCode ||
      quote.expiresAt <= now) throw new Error("commerce_quote_expired_or_mismatched");
  const adapter = registry?.get(merchant.providerCode);
  if (!adapter) throw new Error("commerce_adapter_not_installed");
  const result = await adapter.createOrder({ merchant, quote, idempotencyKey: quote.idempotencyKey });
  if (!result || !SAFE_ID.test(String(result.providerOrderReference || "")) ||
      !ORDER_STATES.has(result.status)) throw new Error("commerce_provider_order_response_invalid");
  return Object.freeze({ providerCode: merchant.providerCode,
    providerOrderReference: result.providerOrderReference,
    status: result.status === "failed" ? "failed" : "submitted_pending_verification",
    paymentSettled: false, fulfillmentConfirmed: false });
}

export async function verifyCommerceOrder({ registry, providerCode, providerOrderReference }) {
  requireSafeId(String(providerOrderReference || ""), "provider_order_reference_required");
  const adapter = registry?.get(providerCode);
  if (!adapter) throw new Error("commerce_adapter_not_installed");
  const result = await adapter.verifyOrder({ providerOrderReference });
  const status = ["pending","paid","fulfilled","cancelled","refunded","failed","unknown"].includes(result?.status)
    ? result.status : "unknown";
  return Object.freeze({ providerCode, providerOrderReference, status,
    paymentSettled: false, fulfillmentConfirmed: false,
    requiresIndependentPaymentReconciliation: status === "paid" || status === "fulfilled" });
}
