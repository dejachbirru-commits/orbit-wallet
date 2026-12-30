import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply({error:"method_not_allowed"},405);try{
const key=Deno.env.get("SHOPIFY_API_KEY"),redirect=Deno.env.get("SHOPIFY_REDIRECT_URI"),url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if(!key||!redirect||!url||!anon||!service)return reply({error:"shopify_integration_secrets_not_configured"},503);
const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return reply({error:"authentication_required"},401);
const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user},error:ue}=await userClient.auth.getUser();if(ue||!user)return reply({error:"invalid_session"},401);
const body=await req.json(),merchantId=String(body.merchantId||""),shop=String(body.shop||"").trim().toLowerCase();
if(!/^[0-9a-f-]{36}$/i.test(merchantId))return reply({error:"merchant_id_invalid"},400);
if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop))return reply({error:"enter_valid_myshopify_domain"},400);
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:merchant,error:me}=await admin.from("orbit_commerce_merchants").select("id,owner_id,status").eq("id",merchantId).eq("owner_id",user.id).maybeSingle();if(me||!merchant)return reply({error:"merchant_not_found"},404);
const raw=crypto.randomUUID()+crypto.randomUUID(),state=await sha(raw);
const {error:se}=await admin.from("orbit_shopify_oauth_states").insert({state_hash:state,owner_id:user.id,merchant_id:merchantId,shop_domain:shop,expires_at:new Date(Date.now()+600000).toISOString()});if(se)return reply({error:"oauth_state_create_failed"},500);
const authUrl=new URL("https://"+shop+"/admin/oauth/authorize");authUrl.searchParams.set("client_id",key);authUrl.searchParams.set("scope",Deno.env.get("SHOPIFY_SCOPES")||"read_products,read_inventory");authUrl.searchParams.set("redirect_uri",redirect);authUrl.searchParams.set("state",raw);
return reply({authorizationUrl:authUrl.toString(),shop,merchantStatus:merchant.status});
}catch(e){return reply({error:e?.message||"shopify_connect_failed"},500);}});