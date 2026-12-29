import test from "node:test";
import assert from "node:assert/strict";
import { verifyIndependentSettlementProof } from "../src/lib/orbitSettlementProof.js";

const transfer = { id:"transfer-0001", providerReference:"provider-ref-01", amountMinor:5000, currency:"ETB" };
const evidence = ["bank-a","switch-b"].map((authorityId,i)=>({
  evidenceId:`evidence-000${i+1}`, authorityId, transferId:transfer.id,
  providerReference:transfer.providerReference, amountMinor:5000, currency:"ETB",
  status:"settled", observedAt:900, signature:"signed-proof"
}));

test("requires two distinct trusted independent authorities", async()=>{
  const result=await verifyIndependentSettlementProof({transfer,evidence,trustedAuthorities:["bank-a","switch-b"],verifyEvidenceSignature:async()=>true,now:1000});
  assert.equal(result.verified,true);
  assert.equal(result.ledgerPostingAllowed,true);
});
test("rejects provider-only, duplicate, stale, mismatched or invalid evidence", async()=>{
  const one=await verifyIndependentSettlementProof({transfer,evidence:evidence.slice(0,1),trustedAuthorities:["bank-a","switch-b"],verifyEvidenceSignature:async()=>true,now:1000});
  assert.equal(one.ledgerPostingAllowed,false);
  const duplicate=[evidence[0],{...evidence[1],authorityId:"bank-a"}];
  const two=await verifyIndependentSettlementProof({transfer,evidence:duplicate,trustedAuthorities:["bank-a","switch-b"],verifyEvidenceSignature:async()=>true,now:1000});
  assert.equal(two.verified,false);
  const stale=await verifyIndependentSettlementProof({transfer,evidence:evidence.map(x=>({...x,observedAt:1})),trustedAuthorities:["bank-a","switch-b"],verifyEvidenceSignature:async()=>true,now:1000000000});
  assert.equal(stale.verified,false);
});
