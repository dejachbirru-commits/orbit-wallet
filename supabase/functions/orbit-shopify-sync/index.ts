import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function decryptToken(value,secret){const raw=decode(secret);if(raw.length!==32)throw new Error("encryption_key_invalid");const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);const data=decode(value);return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12)},key,data.slice(12)));}
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply({error:"method_not_allowed"},405);try{
const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),enc=Deno.env.get("ORBIT_SHOPIFY_TOKEN_ENCRYPTION_KEY");if(!url||!anon||!service||!enc)return reply({error:"shopify_server_not_configured"},503);
const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return reply({error:"authentication_required"},401);
const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user},error:ue}=await userClient.auth.getUser();if(ue||!user)return reply({error:"invalid_session"},401);
const {merchantId,action="sync"}=await req.json();if(!/^[0-9a-f-]{36}$/i.test(String(merchantId||"")))return reply({error:"merchant_id_invalid"},400);
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:merchant,error:me}=await admin.from("orbit_commerce_merchants").select("id,owner_id,status").eq("id",merchantId).eq("owner_id",user.id).maybeSingle();if(me||!merchant)return reply({error:"merchant_not_found"},404);
const {data:integration,error:ie}=await admin.from("orbit_shopify_integrations").select("shop_domain,access_token_ciphertext,scopes,status,last_synced_at,last_sync_count").eq("merchant_id",merchantId).eq("owner_id",user.id).maybeSingle();if(ie)return reply({error:"integration_lookup_failed"},500);
if(action==="status")return reply({connected:!!integration&&integration.status==="connected",shop:integration?.shop_domain||null,lastSyncedAt:integration?.last_synced_at||null,lastSyncCount:integration?.last_sync_count||0,merchantStatus:merchant.status,canSync:merchant.status==="approved"&&!!integration&&integration.status==="connected"});
if(!integration||integration.status!=="connected")return reply({error:"shopify_not_connected"},409);if(merchant.status!=="approved")return reply({error:"merchant_review_required_before_catalog_sync"},403);
const token=await decryptToken(integration.access_token_ciphertext,enc);
const query=`query OrbitProducts($first:Int!,$after:String){products(first:$first,after:$after){pageInfo{hasNextPage endCursor}edges{node{id title descriptionHtml totalInventory onlineStoreUrl variants(first:1){edges{node{price currencyCode}}}}}}}`;
let after=null,products=[],pages=0;
do{const res=await fetch("https://"+integration.shop_domain+"/admin/api/2025-10/graphql.json",{method:"POST",headers:{"Content-Type":"application/json","X-Shopify-Access-Token":token},body:JSON.stringify({query,variables:{first:100,after}})});
const body=await res.json();if(!res.ok||body.errors)throw new Error("shopify_catalogue_fetch_failed");const conn=body.data?.products;if(!conn)throw new Error("shopify_catalogue_response_invalid");
for(const edge of conn.edges||[]){const p=edge.node,v=p.variants?.edges?.[0]?.node;if(!v)continue;const currency=String(v.currencyCode||"").toUpperCase();if(!["ETB","USD","EUR","GBP","KES","TON","USDT"].includes(currency))continue;const price=Number(v.price);if(!Number.isFinite(price)||price<0)continue;
products.push({merchant_id:merchantId,external_product_id:p.id,name:String(p.title||"").slice(0,180),description:String(p.descriptionHtml||"").replace(/<[^>]*>/g," ").slice(0,2000),currency_code:currency,price_minor:Math.round(price*100),stock_quantity:Number.isSafeInteger(p.totalInventory)?Math.max(0,p.totalInventory):null,product_url:p.onlineStoreUrl&&String(p.onlineStoreUrl).startsWith("https://")?p.onlineStoreUrl:null,source:"authorized_api",visibility:"draft"});}
after=conn.pageInfo?.hasNextPage?conn.pageInfo.endCursor:null;pages++;if(pages>=10)after=null;
}while(after);
if(products.length){const {error:pe}=await admin.from("orbit_commerce_products").upsert(products,{onConflict:"merchant_id,external_product_id"});if(pe)throw new Error("catalogue_save_failed");}
const now=new Date().toISOString();await admin.from("orbit_shopify_integrations").update({last_synced_at:now,last_sync_count:products.length,updated_at:now}).eq("merchant_id",merchantId);
return reply({ok:true,shop:integration.shop_domain,synced:products.length,visibility:"draft",message:"Products imported as private drafts. No external checkout or payment was initiated."});
}catch(e){return reply({error:e?.message||"shopify_sync_failed"},500);}});