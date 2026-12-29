import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCryptoMigration } from "../src/lib/orbitPostQuantumReadiness.js";

test("requires verified hybrid classical and post-quantum controls",()=>{
 const profile={signingAlgorithms:["Ed25519","ML-DSA-65"],kemAlgorithms:["X25519","ML-KEM-768"],keyVersion:"key-v2",dualSignatureVerified:true,verifierReady:true,hsmBacked:true};
 assert.equal(evaluateCryptoMigration(profile).productionMigrationAllowed,true);
});
test("does not claim readiness from algorithm names alone",()=>{
 const result=evaluateCryptoMigration({signingAlgorithms:["Ed25519","ML-DSA-65"],kemAlgorithms:["X25519","ML-KEM-768"],keyVersion:"key-v2"});
 assert.equal(result.ready,false);
 assert.equal(result.productionMigrationAllowed,false);
});
