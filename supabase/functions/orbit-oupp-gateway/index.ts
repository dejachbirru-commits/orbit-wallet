import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
const cors=(o:string)=>({"Access-Control-Allow-Origin":o==="https://dejachbirru-commits.github.io"?o:"https://dejachbirru-commits.github.io","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, idempotency-key","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"});
const reply=(s:number,b:Record<string,unknown>,o:string)=>new Response(JSON.stringify(b),{status:s,headers:cors(o)});
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;const INT=/^(0|[1-9][0-9]*)$/;
const ready=(r:Record<string,unknown>)=>r.environment==="production"&&r.route_status==="enabled"&&r.contract_status==="verified"&&r.regulatory_status==="verified"&&r.compliance_status==="verified"&&r.settlement_status==="verified"&&r.security_status==="verified";
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin")||"";
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"},origin);
 const url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return reply(503,{error:"gateway_configuration_incomplete"},origin);
 const bearer=req.headers.get("Authorization")||"";
 if(!bearer.startsWith("Bearer "))return reply(401,{error:"authenticated_session_required"},origin);
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:ud,error:ue}=await auth.auth.getUser(bearer.slice(7));
 if(ue||!ud.user)return reply(401,{error:"invalid_session"},origin);
 let body:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>16000)return reply(413,{error:"payload_too_large"},origin);body=JSON.parse(raw);if(!body||Array.isArray(body)||typeof body!=="object")throw new Error();}catch{return reply(400,{error:"invalid_json"},origin);}
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 if(body.action==="capabilities"){
  const {data,error}=await admin.from("orbit_payout_provider_routes").select("id,provider_code,environment,source_country,destination_country,source_currency,destination_currency,payout_method,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,min_amount_minor,max_amount_minor").limit(200);
  if(error)return reply(503,{error:"capability_registry_unavailable"},origin);
  const routes=(data||[]).map((r:Record<string,unknown>)=>({...r,production_ready:ready(r)}));
  return reply(200,{protocol:"OUPP/1.0",gateway:"ORBIT Universal Payment Gateway",owner:ud.user.id,route_count:routes.length,production_ready_count:routes.filter((r:Record<string,unknown>)=>r.production_ready).length,routes,execution_enabled:false,reason:"Production execution requires a contracted adapter, live credentials, beneficiary validation, quote, and settlement-proof conformance."},origin);
 }
 if(body.action==="validate_instruction"){
  const i=body.instruction as Record<string,unknown>|undefined;if(!i||typeof i!=="object")return reply(400,{error:"instruction_required"},origin);
  const errors:string[]=[];if(i.protocol!=="1.0")errors.push("unsupported_protocol_version");
  if(typeof i.instructionId!=="string"||!ID.test(i.instructionId))errors.push("invalid_instruction_id");
  const key=req.headers.get("Idempotency-Key")||i.idempotencyKey;if(typeof key!=="string"||!ID.test(key))errors.push("invalid_idempotency_key");
  if(typeof i.amountMinor!=="string"||!INT.test(i.amountMinor)||BigInt(typeof i.amountMinor==="string"&&INT.test(i.amountMinor)?i.amountMinor:"0")<=0n)errors.push("invalid_positive_minor_amount");
  if(i.currency!=="ETB")errors.push("only_etb_is_enabled");if(!["bank_transfer","mobile_money","cross_border"].includes(String(i.rail)))errors.push("unsupported_payment_rail");
  const b=i.beneficiary as Record<string,unknown>|undefined;if(!b||typeof b.name!=="string"||!b.name.trim()||typeof b.accountOrWalletRef!=="string"||!b.accountOrWalletRef.trim()||typeof b.country!=="string"||!/^[A-Z]{2}$/.test(b.country))errors.push("invalid_beneficiary");
  const ex=Date.parse(String(i.expiresAt||"")),cr=Date.parse(String(i.createdAt||""));if(!Number.isFinite(ex)||!Number.isFinite(cr)||ex<=cr||ex<=Date.now())errors.push("invalid_or_expired_time_window");
  return reply(errors.length?422:200,{protocol:"OUPP/1.0",valid:errors.length===0,errors,owner:ud.user.id,execution:"NOT_SUBMITTED",note:"Validation does not reserve funds or submit a payment."},origin);
 }
 if(body.action==="route_instruction")return reply(409,{protocol:"OUPP/1.0",state:"NOT_ROUTED",code:"provider_adapter_not_production_ready",message:"No provider payment was submitted. A production-ready contracted adapter, live quote, transaction-specific authorization, and independent settlement proof are required.",execution:false},origin);
 return reply(400,{error:"unsupported_action",supported_actions:["capabilities","validate_instruction","route_instruction"]},origin);
});
