import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), {status,headers:{...cors,"Content-Type":"application/json"}});

Deno.serve(async (req) => {
  if (req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if (req.method!=="POST") return reply({error:"Method not allowed"},405);
  try {
    const url=Deno.env.get("SUPABASE_URL")!;
    const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
    const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const secret=Deno.env.get("CHAPA_SECRET_KEY");
    if (!secret) return reply({error:"Chapa is not configured."},503);
    const authHeader=req.headers.get("Authorization")||"";
    if (!authHeader.startsWith("Bearer ")) return reply({error:"Sign in is required."},401);
    const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
    const {data:{user},error:authError}=await userClient.auth.getUser();
    if (authError||!user) return reply({error:"Your ORBIT session is invalid or expired."},401);
    const {tx_ref}=await req.json();
    if (typeof tx_ref!=="string"||!/^ORBIT-[0-9a-f-]{36}$/i.test(tx_ref)) return reply({error:"Invalid payment reference."},400);
    const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
    const {data:order,error:orderError}=await admin.from("orbit_payment_orders")
      .select("id,owner_id,amount_etb,currency_code,status,provider_reference,tx_ref,settlement_journal_entry_id")
      .eq("tx_ref",tx_ref).eq("owner_id",user.id).eq("provider","chapa").maybeSingle();
    if (orderError||!order) return reply({error:"Payment not found."},404);
    if (order.status==="paid") return reply({status:"paid",tx_ref,already_verified:true,
      wallet_credited:Boolean(order.settlement_journal_entry_id),journal_entry_id:order.settlement_journal_entry_id});
    if (order.status!=="pending"||order.currency_code!=="ETB") return reply({status:order.status,tx_ref,wallet_credited:false},409);
    const response=await fetch("https://api.chapa.co/v1/transaction/verify/"+encodeURIComponent(tx_ref),
      {method:"GET",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"}});
    const result=await response.json().catch(()=>({}));
    const payment=result?.data;
    const verifiedAmount=Number(payment?.amount);
    const paid=response.ok&&result?.status==="success"&&String(payment?.status).toLowerCase()==="success"&&
      String(payment?.currency).toUpperCase()==="ETB"&&Number.isFinite(verifiedAmount)&&
      Math.round(verifiedAmount*100)===Math.round(Number(order.amount_etb)*100)&&payment?.tx_ref===tx_ref;
    if (!paid) return reply({status:String(payment?.status||"pending").toLowerCase(),tx_ref,wallet_credited:false,
      message:"Payment is not verified as successful. No ORBIT balance has been credited."},202);
    const {data:settlement,error:settlementError}=await admin.rpc("orbit_settle_chapa_deposit",{
      p_tx_ref:tx_ref,p_provider_reference:String(payment.reference||""),p_verified_amount_etb:verifiedAmount
    });
    if (settlementError) throw settlementError;
    return reply({...settlement,provider:"chapa",message:"Chapa payment verified and the matching ETB wallet journal was posted."});
  } catch(error) {
    return reply({error:error instanceof Error?error.message:"Payment verification failed."},500);
  }
});