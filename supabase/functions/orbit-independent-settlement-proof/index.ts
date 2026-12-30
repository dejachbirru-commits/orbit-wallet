import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const enc=new TextEncoder();
function fromB64Url(v:string):Uint8Array{if(!/^[A-Za-z0-9_-]+$/.test(v))throw new Error("Invalid signature encoding.");const s=v.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-v.length%4)%4);return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function toHex(b:Uint8Array){return Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");}
async function hash(s:string){return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));}
function canonical(p:Record<string,unknown>){return JSON.stringify({signer_code:p.signer_code,proof_id:p.proof_id,redemption_request_id:p.redemption_request_id,payout_attempt_id:p.payout_attempt_id,provider_code:p.provider_code,provider_reference:p.provider_reference,amount_minor:p.amount_minor,currency_code:p.currency_code,beneficiary_fingerprint:p.beneficiary_fingerprint,issued_at:p.issued_at,settlement_status:p.settlement_status});}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json({error:"POST required."},405);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json({error:"Server configuration unavailable."},503);
 try{
  const raw=await req.text();if(raw.length>24000)return json({error:"Proof payload too large."},413);
  const p=JSON.parse(raw),fields=["signer_code","proof_id","redemption_request_id","payout_attempt_id","provider_code","provider_reference","amount_minor","currency_code","beneficiary_fingerprint","issued_at","settlement_status","signature"];
  if(!p||typeof p!=="object"||fields.some(k=>p[k]===undefined))return json({error:"Signed settlement proof is incomplete."},400);
  if(typeof p.signer_code!=="string"||!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(p.signer_code)||typeof p.proof_id!=="string"||p.proof_id.length<8||p.proof_id.length>160||!/^[0-9a-f-]{36}$/i.test(p.redemption_request_id)||!/^[0-9a-f-]{36}$/i.test(p.payout_attempt_id)||typeof p.provider_code!=="string"||typeof p.provider_reference!=="string"||p.provider_reference.length<4||p.provider_reference.length>180||!Number.isSafeInteger(p.amount_minor)||p.amount_minor<=0||p.currency_code!=="ETB"||p.settlement_status!=="SETTLED"||typeof p.beneficiary_fingerprint!=="string"||!/^[a-f0-9]{64}$/.test(p.beneficiary_fingerprint)||typeof p.issued_at!=="string"||typeof p.signature!=="string")return json({error:"Settlement proof fields are invalid."},422);
  const dt=new Date(p.issued_at);if(!Number.isFinite(dt.getTime())||dt.toISOString()!==p.issued_at||dt.getTime()>Date.now()+120000||dt.getTime()<Date.now()-7*86400000)return json({error:"Proof timestamp is invalid or outside the seven-day window."},422);
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:signer,error:se}=await admin.from("orbit_settlement_proof_signers").select("signer_code,public_key_jwk,enabled,independent_of_payout_provider,source_type").eq("signer_code",p.signer_code).eq("enabled",true).eq("independent_of_payout_provider",true).single();
  if(se||!signer)return json({error:"Issuer is not registered as an enabled independent signer."},403);
  const jwk=signer.public_key_jwk;if(!jwk||jwk.kty!=="OKP"||jwk.crv!=="Ed25519"||typeof jwk.x!=="string"||jwk.d!==undefined)return json({error:"Signer key is not a public Ed25519 key."},503);
  const {data:r,error:re}=await admin.from("orbit_redemption_requests").select("id,amount_minor,currency_code,beneficiary_reference,status").eq("id",p.redemption_request_id).single();
  if(re||!r)return json({error:"Redemption request not found."},404);
  const {data:a,error:ae}=await admin.from("orbit_payout_execution_attempts").select("id,redemption_request_id,provider_code,provider_reference,amount_minor,currency_code,status").eq("id",p.payout_attempt_id).single();
  if(ae||!a)return json({error:"Payout attempt not found."},404);
  if(await hash(r.beneficiary_reference.trim())!==p.beneficiary_fingerprint)return json({error:"Beneficiary fingerprint mismatch."},409);
  if(r.status!=="approved_for_settlement"||r.currency_code!==p.currency_code||Number(r.amount_minor)!==p.amount_minor||a.redemption_request_id!==r.id||a.provider_code!==p.provider_code||a.provider_reference!==p.provider_reference||Number(a.amount_minor)!==p.amount_minor||a.currency_code!==p.currency_code||a.status!=="provider_success"||p.signer_code===p.provider_code)return json({error:"Proof does not match an approved, provider-confirmed payout and independent issuer."},409);
  const body=canonical(p),digest=await hash(body),pub=await crypto.subtle.importKey("jwk",jwk,{name:"Ed25519"},false,["verify"]);
  if(!await crypto.subtle.verify({name:"Ed25519"},pub,fromB64Url(p.signature),enc.encode(body)))return json({error:"Independent settlement signature verification failed."},401);
  const {data:result,error:rpcError}=await admin.rpc("orbit_record_independent_settlement_proof",{p_signer_code:p.signer_code,p_proof_id:p.proof_id,p_redemption_request_id:p.redemption_request_id,p_payout_attempt_id:p.payout_attempt_id,p_provider_code:p.provider_code,p_provider_reference:p.provider_reference,p_amount_minor:p.amount_minor,p_currency_code:p.currency_code,p_beneficiary_fingerprint:p.beneficiary_fingerprint,p_issued_at:p.issued_at,p_signature_base64url:p.signature,p_canonical_payload_sha256:digest,p_signed_payload:{...JSON.parse(body),signature:p.signature}});
  if(rpcError){if(rpcError.code==="23505")return json({error:"Proof replay or duplicate settlement reference rejected."},409);return json({error:"Cryptographic proof accepted but database authorization rejected it.",detail:rpcError.message},409);}
  return json({...result,signature_verified:true,independent_source_type:signer.source_type,automatic_authorization:"proof_accepted",ledger_posted:false});
 }catch(e){return json({error:e instanceof Error?e.message:"Settlement proof verification failed."},400);}
});