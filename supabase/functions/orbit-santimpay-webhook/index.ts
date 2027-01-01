import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const json = (status:number, body:Record<string,unknown>) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type":"application/json", "Cache-Control":"no-store" }
});
function decodePart(s:string): Uint8Array {
  const normalized=s.replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(normalized+"=".repeat((4-normalized.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
function pemBytes(pem:string): Uint8Array {
  const body=pem.replace(/-----BEGIN [^-]+-----/g,"").replace(/-----END [^-]+-----/g,"").replace(/\s/g,"");
  const raw=atob(body); return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function verifiedClaims(token:string, publicPem:string):Promise<Record<string,unknown>> {
  const parts=token.split(".");
  if(parts.length!==3) throw new Error("invalid_signed_token");
  const header=JSON.parse(new TextDecoder().decode(decodePart(parts[0])));
  if(header.alg!=="ES256") throw new Error("unsupported_callback_signature_algorithm");
  const key=await crypto.subtle.importKey("spki",pemBytes(publicPem),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  const ok=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,decodePart(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
  if(!ok) throw new Error("invalid_callback_signature");
  return JSON.parse(new TextDecoder().decode(decodePart(parts[1])));
}
async function sha(value:unknown) {
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async(req:Request)=>{
  if(req.method!=="POST") return json(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  const merchant=Deno.env.get("SANTIMPAY_MERCHANT_ID")||"";
  const callbackKey=Deno.env.get("SANTIMPAY_CALLBACK_PUBLIC_KEY_PEM")||"";
  if(!url||!service||!merchant||!callbackKey) return json(503,{error:"callback_verification_not_configured"});
  const signed=req.headers.get("Signed-Token")||"";
  if(!signed) return json(401,{error:"signed_token_required"});
  let body:Record<string,unknown>;
  try {
    const raw=await req.text(); if(raw.length>24000) return json(413,{error:"payload_too_large"});
    body=JSON.parse(raw);
  } catch { return json(400,{error:"invalid_json"}); }
  try {
    const claims=await verifiedClaims(signed,callbackKey);
    const get=(k:string)=>String(claims[k]??"");
    const status=String(claims.Status??claims.status??"").toUpperCase();
    const txnId=String(claims.txnId??"");
    const thirdPartyId=String(claims.thirdPartyId??"");
    if(get("merId")!==merchant || String(body.merId??"")!==merchant) return json(401,{error:"merchant_identity_mismatch"});
    if(!txnId || String(body.txnId??"")!==txnId || !thirdPartyId || String(body.thirdPartyId??"")!==thirdPartyId) return json(401,{error:"callback_claim_mismatch"});
    if(String(claims.currency??"ETB")!=="ETB" || String(body.currency??"ETB")!=="ETB") return json(422,{error:"unsupported_callback_currency"});
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:order,error}=await admin.from("orbit_external_transfer_orders").select("id,owner_id,provider_transaction_id,merchant_reference,source_amount_minor,payout_method").eq("provider_code","santimpay").eq("provider_transaction_id",thirdPartyId).maybeSingle();
    if(error||!order) return json(404,{error:"matching_orbit_payout_not_found"});
    const amount=Number(claims.amount);
    const expected=Number(order.source_amount_minor)/100;
    if(!Number.isFinite(amount)||Math.abs(amount-expected)>0.000001) return json(409,{error:"callback_amount_mismatch"});
    const evidence=await sha(claims);
    const {data:finalState,error:finalError}=await admin.rpc("orbit_oupp_finalize_santimpay_payout",{
      p_owner_id:order.owner_id,p_transfer_id:order.id,p_provider_reference:txnId,p_provider_status:status,p_evidence_digest:evidence
    });
    if(finalError) return json(202,{ok:false,accepted:false,error:"settlement_reconciliation_required"});
    if(finalState?.status==="paid") {
      const proofDigest=await sha({
        provider:"santimpay",transferId:order.id,txnId,payoutMethod:order.payout_method,
        callbackClaims:claims,settlementJournalId:finalState.journal_id||null
      });
      const now=Date.now();
      for(const item of [
        {evidence_type:"provider_capability",ttl:24*60*60_000},
        {evidence_type:"callback_signature",ttl:30*24*60*60_000},
        {evidence_type:"settlement_proof",ttl:30*24*60*60_000}
      ]) {
        const {error:evidenceError}=await admin.from("orbit_oaee_route_evidence").upsert({
          provider_code:"santimpay",payout_method:order.payout_method,
          evidence_type:item.evidence_type,verified:true,
          source:"verified_signed_santimpay_settlement_callback",
          evidence_digest:proofDigest,observed_at:new Date().toISOString(),
          expires_at:new Date(now+item.ttl).toISOString(),
          metadata:{transfer_id:order.id,settlement_journal_id:finalState.journal_id||null}
        },{onConflict:"provider_code,payout_method,evidence_type"});
        if(evidenceError) return json(503,{ok:false,accepted:false,error:"settlement_verified_but_route_evidence_write_pending"});
      }
    }
    return json(200,{ok:true,accepted:true,status:finalState?.status||"processing"});
  } catch(e) {
    return json(401,{error:e instanceof Error?e.message:"callback_verification_failed"});
  }
});