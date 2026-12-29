/**
 * Post-quantum migration readiness policy (not a cryptographic implementation).
 * Actual ML-DSA/ML-KEM operations must use vetted libraries/HSMs and be
 * independently validated before production activation.
 */
const SIGNATURE_ALGORITHMS = new Set(["Ed25519", "ML-DSA-65", "ML-DSA-87"]);
const KEM_ALGORITHMS = new Set(["X25519", "ML-KEM-768", "ML-KEM-1024"]);

export function evaluateCryptoMigration({ signingAlgorithms = [], kemAlgorithms = [], keyVersion,
  dualSignatureVerified = false, verifierReady = false, hsmBacked = false }) {
  const signatures = [...new Set(signingAlgorithms)];
  const kems = [...new Set(kemAlgorithms)];
  if (!keyVersion || !signatures.length || !kems.length ||
      signatures.some(x => !SIGNATURE_ALGORITHMS.has(x)) || kems.some(x => !KEM_ALGORITHMS.has(x))) {
    return Object.freeze({ ready: false, productionMigrationAllowed: false, reason: "crypto_profile_unsupported_or_incomplete" });
  }
  const classical = signatures.includes("Ed25519") && kems.includes("X25519");
  const postQuantum = signatures.some(x => x.startsWith("ML-DSA-")) && kems.some(x => x.startsWith("ML-KEM-"));
  if (!classical || !postQuantum) return Object.freeze({
    ready: false, productionMigrationAllowed: false, reason: "hybrid_classical_post_quantum_profile_required"
  });
  const ready = dualSignatureVerified === true && verifierReady === true && hsmBacked === true;
  return Object.freeze({
    ready, productionMigrationAllowed: ready,
    reason: ready ? "hybrid_crypto_controls_verified" : "dual_signature_verifier_and_hsm_validation_required",
    keyVersion, signingAlgorithms: Object.freeze(signatures.sort()), kemAlgorithms: Object.freeze(kems.sort()),
    requiresKeyRotationPlan: true, requiresOldKeyRevocationPlan: true
  });
}
