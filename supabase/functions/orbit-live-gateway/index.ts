import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const ORIGIN = new Set(["https://dejachbirru-commits.github.io","capacitor://localhost","http://localhost","http://localhost:5173"]);
const headers = (o:string) => ({ "Access-Control-Allow-Origin": ORIGIN.has(o) ? o : "https://dejachbirru-commits.github.io", "Vary":"Origin", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, idempotency-key, x-telegram-bot-api-secret-token", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json", "Cache-Control":"no-store" });
const out=(s:number,b:Record<string,unknown>,o:string)=>new Response(JSON.stringify(b),{status:s,headers:headers(o)});
const enc=new TextEncoder();
async function mac(secret:string,value:string){const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const h=await crypto.subtle.sign("HMAC",k,enc.encode(value));return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function phone(raw:string){const d=raw.trim().replace(/[^\d+]/g,"");let p=d;if(d.startsWith("09")||d.startsWith("07"))p="+251"+d.slice(1);else if(d.startsWith("251"))p="+"+d;if(!/^\+251[79]\d{8}$/.test(p))throw new Error("Unsupported Ethiopian mobile number");return p;}
const safeEqual=(a:string,b:string)=>a.length===b.length&&[...a].reduce((v,c,i)=>v|(c.charCodeAt(0)^b.charCodeAt(i)),0)===0;

Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin")||"";
 if(origin&&!ORIGIN.has(origin))return out(403,{error:"origin_not_allowed"},origin);
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});
 if(req.method!=="POST")return out(405,{error:"method_not_allowed"},origin);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>12000) return out(413,{error:"payload_too_large"},origin);body=JSON.parse(raw);if(!body||Array.isArray(body)||typeof body!=="object")throw 0;}catch{return out(400,{error:"invalid_json"},origin);}
 const action=body.action ?? (body.message || body.edited_message ? "telegram_webhook" : undefined);
 if(action==="telegram_webhook"){
  const secret=Deno.env.get("ORBIT_TELEGRAM_WEBHOOK_SECRET")||"";
  const supplied=req.headers.get("X-Telegram-Bot-Api-Secret-Token")||"";
  if(!secret||!supplied||!safeEqual(secret,supplied))return out(401,{error:"telegram_webhook_not_configured_or_invalid"},origin);
  const update=(body.update && typeof body.update==="object" ? body.update : body) as Record<string,unknown>;
  const msg=(update?.message||update?.edited_message||{}) as Record<string,unknown>;
  const from=(msg.from||{}) as Record<string,unknown>;
  const tg=from.id;
  if(!Number.isSafeInteger(tg)||Number(tg)<=0)return out(400,{error:"telegram_user_missing"},origin);
  const txt=typeof msg.text==="string"?msg.text:"";
  const parts=txt.trim().split(/\s+/);
  if(parts.length!==2||parts[0]!=="/start"||!parts[1].startsWith("link_"))return out(200,{ignored:true,reason:"link_start_required"},origin);
  const token=parts[1].slice(5),otpSecret=Deno.env.get("ORBIT_OTP_SECRET")||"";
  if(!otpSecret)return out(503,{error:"otp_secret_not_configured"},origin);
  const hash=await mac(otpSecret,token);
  const {data:ch,error:ce}=await admin.from("orbit_wallet_link_challenges").select("id,link_id,owner_id,expires_at,consumed_at").eq("telegram_code_hash",hash).is("consumed_at",null).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(ce||!ch||new Date(ch.expires_at).getTime()<=Date.now())return out(403,{error:"telegram_link_token_invalid_or_expired"},origin);
  const {data:link,error:le}=await admin.from("orbit_wallet_links").select("id,phone_e164").eq("id",ch.link_id).eq("owner_id",ch.owner_id).maybeSingle();
  if(le||!link)return out(403,{error:"wallet_link_not_found"},origin);
  // Require Telegram's native "share my contact" payload. A /start token proves
  // possession of the link, but by itself does not prove control of the linked phone.
  const contact=(msg.contact||{}) as Record<string,unknown>;
  const contactPhone=contact.phone_number;
  const contactUserId=contact.user_id;
  if(typeof contactPhone!=="string"||!Number.isSafeInteger(contactUserId)||Number(contactUserId)!==Number(tg)){
   return out(403,{error:"telegram_self_contact_required"},origin);
  }
  let normalizedContact="";
  try{normalizedContact=phone(contactPhone)}catch{return out(403,{error:"telegram_contact_invalid"},origin)}
  if(normalizedContact!==link.phone_e164)return out(403,{error:"telegram_contact_mismatch"},origin);
  const {data:consumed,error:consumeError}=await admin.rpc("orbit_consume_wallet_link_telegram_token",{p_owner_id:ch.owner_id,p_token_hash:hash,p_telegram_user_id:Number(tg)});
  if(consumeError)return out(500,{error:"telegram_link_atomic_consume_failed"},origin);
  if(!consumed?.ok)return out(403,{error:consumed?.reason||"telegram_link_token_invalid_or_expired"},origin);
  return out(200,{status:"TELEGRAM_VERIFIED",account_link_id:link.id},origin);
 }
 const auth=req.headers.get("Authorization")||"",jwt=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!jwt)return out(401,{error:"authenticated_session_required"},origin);
 const userClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+jwt}}});
 const {data:ud,error:ae}=await userClient.auth.getUser();
 if(ae||!ud.user)return out(401,{error:"invalid_session"},origin);
 const owner=ud.user.id,now=new Date().toISOString();

 if(action==="inspect"){
  const {data,error}=await admin.from("orbit_wallet_links").select("id,account_id,phone_e164,telegram_user_id,status,direction_policy,phone_verified_at,telegram_verified_at,verified_at").eq("owner_id",owner);
  if(error)return out(500,{error:"inspect_failed"},origin);
  return out(200,{links:data||[],settlement_live:false},origin);
 }
 if(action==="start_link"){
  const account=body.accountId,raw=body.phone;
  if(typeof account!=="string"||typeof raw!=="string")return out(400,{error:"account_and_phone_required"},origin);
  let normalized:string;try{normalized=phone(raw)}catch{return out(400,{error:"invalid_ethiopian_phone"},origin);}
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(account))return out(400,{error:"invalid_account_id"},origin);
  const {data:ownedAccount,error:accountError}=await admin.from("orbit_accounts").select("id,status").eq("id",account).eq("owner_id",owner).maybeSingle();
  if(accountError||!ownedAccount||ownedAccount.status!=="active")return out(403,{error:"active_owned_orbit_account_required"},origin);
  const otpSecret=Deno.env.get("ORBIT_OTP_SECRET")||"",smsUrl=Deno.env.get("ORBIT_SMS_API_URL")||"",smsKey=Deno.env.get("ORBIT_SMS_API_KEY")||"",bot=Deno.env.get("ORBIT_TELEGRAM_BOT_USERNAME")||"";
  if(!otpSecret||!smsUrl||!smsKey||!bot)return out(503,{error:"verification_provider_secrets_not_configured",required:["ORBIT_OTP_SECRET","ORBIT_SMS_API_URL","ORBIT_SMS_API_KEY","ORBIT_TELEGRAM_BOT_USERNAME"]},origin);
  const otp=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0"),token=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,"0")).join("");
  const {data:existing,error:qe}=await admin.from("orbit_wallet_links").select("id").eq("owner_id",owner).eq("account_id",account).maybeSingle();
  if(qe)return out(500,{error:"link_lookup_failed"},origin);
  let linkId:string;
  if(existing){linkId=existing.id;const {error}=await admin.from("orbit_wallet_links").update({phone_e164:normalized,status:"PENDING",phone_verified_at:null,telegram_verified_at:null,verified_at:null,telegram_user_id:null,updated_at:now}).eq("id",linkId).eq("owner_id",owner);if(error)return out(409,{error:"link_update_failed"},origin);}
  else{const {data,error}=await admin.from("orbit_wallet_links").insert({owner_id:owner,account_id:account,phone_e164:normalized,status:"PENDING",direction_policy:"ORBIT_DEBIT_ONLY"}).select("id").single();if(error)return out(409,{error:"link_create_failed",detail:error.message},origin);linkId=data.id;}
  const expires=new Date(Date.now()+10*60*1000).toISOString();
  const {error:staleError}=await admin.from("orbit_wallet_link_challenges").update({consumed_at:now}).eq("link_id",linkId).eq("owner_id",owner).is("consumed_at",null);
  if(staleError)return out(500,{error:"previous_challenge_retirement_failed"},origin);
  const {error:ce}=await admin.from("orbit_wallet_link_challenges").insert({link_id:linkId,owner_id:owner,phone_code_hash:await mac(otpSecret,owner+":"+linkId+":"+otp),telegram_code_hash:await mac(otpSecret,token),attempts:0,expires_at:expires});
  if(ce)return out(500,{error:"challenge_create_failed"},origin);
  const smsBody={to:normalized,sender:Deno.env.get("ORBIT_SMS_SENDER_ID")||"ORBIT",message:"Your ORBIT verification code is "+otp+". Expires in 10 minutes."};
  let sms:Response;
  try{sms=await fetch(smsUrl,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+smsKey},body:JSON.stringify(smsBody),signal:AbortSignal.timeout(12000)});}
  catch{await admin.from("orbit_wallet_link_challenges").update({consumed_at:new Date().toISOString()}).eq("link_id",linkId).eq("owner_id",owner).is("consumed_at",null);await admin.from("orbit_wallet_links").update({status:"REVOKED",updated_at:new Date().toISOString()}).eq("id",linkId).eq("owner_id",owner);return out(502,{error:"sms_provider_delivery_unknown",link_status:"REVOKED"},origin);}
  if(!sms.ok){await admin.from("orbit_wallet_link_challenges").update({consumed_at:new Date().toISOString()}).eq("link_id",linkId).eq("owner_id",owner).is("consumed_at",null);await admin.from("orbit_wallet_links").update({status:"REVOKED",updated_at:new Date().toISOString()}).eq("id",linkId).eq("owner_id",owner);return out(502,{error:"sms_provider_rejected_request",provider_http_status:sms.status,link_status:"REVOKED"},origin);}
  return out(200,{status:"PENDING",link_id:linkId,phone:normalized,telegram_deep_link:"https://t.me/"+bot+"?start=link_"+token,expires_at:expires},origin);
 }
 if(action==="confirm_phone"){
  const linkId=body.linkId,otp=body.otp,otpSecret=Deno.env.get("ORBIT_OTP_SECRET")||"";
  if(typeof linkId!=="string"||typeof otp!=="string"||!/^d{6}$/.test(otp)||!otpSecret)return out(400,{error:"invalid_confirmation"},origin);
  const expected=await mac(otpSecret,owner+":"+linkId+":"+otp);
  const {data:result,error}=await admin.rpc("orbit_consume_wallet_link_phone_otp",{p_owner_id:owner,p_link_id:linkId,p_expected_hash:expected});
  if(error)return out(500,{error:"phone_otp_atomic_consume_failed"},origin);
  if(!result?.ok)return out(403,{error:result?.reason||"invalid_otp"},origin);
  return out(200,{status:"PHONE_VERIFIED",link_id:linkId},origin);
 }
 if(action==="allocate_spendable"){
  const account=body.accountId,amount=body.amountMinor,receipt=body.receiptRef,key=req.headers.get("Idempotency-Key")||body.idempotencyKey,version=body.expectedVersion??null;
  if(typeof account!=="string"||typeof amount!=="number"||!Number.isSafeInteger(amount)||amount<=0||typeof receipt!=="string"||receipt.length<4||typeof key!=="string"||key.length<16||key.length>128)return out(400,{error:"invalid_allocation_request"},origin);
  const {data:link}=await admin.from("orbit_wallet_links").select("status").eq("owner_id",owner).eq("account_id",account).maybeSingle();
  if(link?.status!=="VERIFIED")return out(403,{error:"verified_phone_and_telegram_link_required"},origin);
  const {data,error}=await admin.rpc("orbit_promote_posted_to_spendable",{p_owner_id:owner,p_account_id:account,p_amount_minor:amount,p_idempotency_key:key,p_external_receipt_ref:receipt,p_expected_version:version});
  if(error)return out(409,{error:"posted_to_spendable_allocation_denied",detail:error.message},origin);
  return out(200,{allocation:data,external_settlement:false,ledger_entry_unchanged:true},origin);
 }
 if(action==="pay"){
  const account=body.accountId,channel=typeof body.channel==="string"?body.channel.toUpperCase():"",rawRecipient=body.recipientRef;
  const amount=body.amountMinor,key=req.headers.get("Idempotency-Key")||body.idempotencyKey;
  if(typeof account!=="string"||!["PHONE","TELEGRAM"].includes(channel)||typeof rawRecipient!=="string"||
     typeof amount!=="number"||!Number.isSafeInteger(amount)||amount<=0||
     typeof key!=="string"||key.length<16||key.length>128)
    return out(400,{error:"invalid_payment_intent",expected:"accountId, channel, recipientRef, positive integer amountMinor, idempotencyKey"},origin);
  let recipient="";
  if(channel==="PHONE"){
   try{recipient=phone(rawRecipient)}catch{return out(400,{error:"invalid_ethiopian_phone_recipient"},origin)}
  }else{
   const raw=rawRecipient.trim();
   if(raw.startsWith("@")||!/^[1-9][0-9]{0,19}$/.test(raw))return out(400,{error:"telegram_numeric_user_id_required"},origin);
   recipient=raw;
  }
  const {data,error}=await admin.rpc("orbit_create_spendable_payment_intent",{
   p_owner_id:owner,p_account_id:account,p_idempotency_key:key,p_channel:channel,
   p_recipient_norm:recipient,p_amount_minor:amount
  });
  if(error){
   const msg=error.message||"payment_intent_rejected";
   const status=msg.includes("insufficient_available_spendable")?409:
    msg.includes("verified_owner_phone_and_telegram_link_required")?403:
    msg.includes("idempotency_conflict")?409:400;
   return out(status,{error:"payment_intent_rejected",detail:msg,balance_debited:false,external_settlement:false},origin);
  }
  return out(202,{...data,balance_debited:false,external_settlement:false,
    dispatch_status:"NOT_DISPATCHED",message:"Spendable funds are reserved for this payment intent. No ledger debit or external transfer has occurred."},origin);
 }
 if(action==="cancel_payment"){
  const key=req.headers.get("Idempotency-Key")||body.idempotencyKey;
  if(typeof key!=="string"||key.length<16||key.length>128)return out(400,{error:"valid_idempotency_key_required"},origin);
  const {data,error}=await admin.rpc("orbit_release_spendable_payment_intent",{
   p_owner_id:owner,p_idempotency_key:key,p_reason:typeof body.reason==="string"?body.reason.slice(0,300):"owner_cancelled"
  });
  if(error)return out(409,{error:"payment_release_rejected",detail:error.message},origin);
  return out(200,{...data,balance_debited:false,external_settlement:false},origin);
 }
 if(action==="debit"||action==="dispatch_payment"){
  return out(503,{error:"external_settlement_route_not_configured",debit_executed:false,ledger_posted:false,external_settlement:false},origin);
 }
 return out(400,{error:"unsupported_action",supported:["inspect","start_link","confirm_phone","telegram_webhook","allocate_spendable","pay","cancel_payment","debit"]},origin);
});