/**
 * ORBIT multi-provider orchestration coordinator.
 * Quotes may fan out in parallel. A submit is single-route and is never
 * automatically replayed to another provider after an ambiguous response.
 */
import { createTransferQuote, submitQuotedTransfer, verifyProviderTransfer } from "./orbitTransferEngine.js";
import { verifyIndependentSettlementProof } from "./orbitSettlementProof.js";

export async function collectProviderQuotes({ registry, routes, intent, now = Date.now() }) {
  if (!Array.isArray(routes) || routes.length === 0) return Object.freeze({ quotes: [], failures: [] });
  const settled = await Promise.all(routes.map(async (route) => {
    try {
      const quote = await createTransferQuote({ registry, route, intent, now });
      return { ok: true, route, quote };
    } catch (error) {
      return { ok: false, providerCode: route?.provider_code || "unknown", reason: error?.message || "quote_failed" };
    }
  }));
  const quotes = settled.filter(x => x.ok).map(x => x.quote)
    .sort((a, b) => a.destinationAmountMinor - b.destinationAmountMinor || a.feeAmountMinor - b.feeAmountMinor);
  const failures = settled.filter(x => !x.ok).map(x => Object.freeze({ providerCode: x.providerCode, reason: x.reason }));
  return Object.freeze({ quotes: Object.freeze(quotes), failures: Object.freeze(failures) });
}

export async function submitSelectedProviderQuote({ registry, route, intent, quote, authorization, now = Date.now() }) {
  // Deliberately no cross-provider retry here: timeout/unknown submit outcomes
  // must be reconciled against the original provider before any new attempt.
  return submitQuotedTransfer({ registry, route, intent, quote, authorization, now });
}

export async function reconcileProviderExecution({ registry, providerCode, providerReference }) {
  const verification = await verifyProviderTransfer({ registry, providerCode, providerReference });
  return Object.freeze({
    ...verification,
    settlementProofRequired: verification.status === "succeeded",
    ledgerPostingAllowed: false
  });
}

/**
 * Verifies settlement with independent authorities after provider verification.
 * A positive result is eligibility evidence only; ledger posting must still be
 * performed by the server's atomic, balanced-ledger RPC.
 */
export async function verifySettlementForLedger({ transfer, evidence, trustedAuthorities, minimumQuorum = 2, verifyEvidenceSignature, now = Date.now() }) {
  const proof = await verifyIndependentSettlementProof({
    transfer, evidence, trustedAuthorities, minimumQuorum, verifyEvidenceSignature, now
  });
  return Object.freeze({
    ...proof,
    ledgerPostingEligible: proof.verified === true,
    ledgerPostingPerformed: false
  });
}
