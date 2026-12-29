/**
 * Independent settlement proof gate.
 * Signature verification is delegated to a trusted server-side verifier/HSM.
 * This module never interprets a provider's own status as settlement proof.
 */
const SAFE_ID = /^[A-Za-z0-9._:-]{8,160}$/;

export async function verifyIndependentSettlementProof({
  transfer, evidence = [], trustedAuthorities = [], minimumQuorum = 2,
  verifyEvidenceSignature, now = Date.now(), maxEvidenceAgeMs = 7 * 24 * 60 * 60 * 1000
}) {
  const deny = (reason) => Object.freeze({ verified: false, ledgerPostingAllowed: false, reason });
  if (!transfer?.id || !Number.isSafeInteger(transfer.amountMinor) || transfer.amountMinor <= 0 ||
      !transfer.currency || !transfer.providerReference) return deny("transfer_binding_incomplete");
  if (!Array.isArray(trustedAuthorities) || !Number.isInteger(minimumQuorum) ||
      minimumQuorum < 2 || minimumQuorum > trustedAuthorities.length ||
      typeof verifyEvidenceSignature !== "function") return deny("proof_verifier_configuration_invalid");

  const trusted = new Set(trustedAuthorities);
  const accepted = new Map();
  for (const item of evidence) {
    if (!item || !SAFE_ID.test(String(item.evidenceId || "")) ||
        !trusted.has(item.authorityId) || accepted.has(item.authorityId)) continue;
    if (item.transferId !== transfer.id || item.providerReference !== transfer.providerReference ||
        item.amountMinor !== transfer.amountMinor || item.currency !== transfer.currency ||
        item.status !== "settled" || !Number.isFinite(item.observedAt) ||
        item.observedAt > now || now - item.observedAt > maxEvidenceAgeMs ||
        typeof item.signature !== "string" || !item.signature) continue;
    let signatureValid = false;
    try { signatureValid = await verifyEvidenceSignature(item); } catch { signatureValid = false; }
    if (signatureValid === true) accepted.set(item.authorityId, item.evidenceId);
  }
  if (accepted.size < minimumQuorum) return Object.freeze({
    verified: false, ledgerPostingAllowed: false, reason: "independent_evidence_quorum_not_met",
    validAuthorityCount: accepted.size, requiredAuthorityCount: minimumQuorum
  });
  return Object.freeze({
    verified: true, ledgerPostingAllowed: true, reason: "independent_settlement_quorum_verified",
    evidenceAuthorityIds: Object.freeze([...accepted.keys()].sort()),
    evidenceIds: Object.freeze([...accepted.values()].sort()),
    transferId: transfer.id, amountMinor: transfer.amountMinor, currency: transfer.currency
  });
}
