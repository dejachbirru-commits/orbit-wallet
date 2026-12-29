import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="GET"&&req.method!=="POST")return reply({error:"Method not allowed"},405);
  try{
    const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),secret=Deno.env.get("CHAPA_SECRET_KEY");
    if(!url||!service)return reply({error:"Server configuration is incomplete."},503);
    if(!secret)return reply({error:"Chapa is not configured."},503);
    const requestUrl=new URL(req.url);let txRef=requestUrl.searchParams.get("tx_ref")||"";
    if(req.method==="POST"){
      const type=req.headers.get("content-type")||"";
      if(type.includes("application/json")){const body=await req.json().catch(()=>({}));if(typeof body?.tx_ref==="string")txRef=body.tx_ref;}
      else{const form=await req.formData().catch(()=>null);const value=form?.get("tx_ref");if(typeof value==="string")txRef=value;}
    }
    if(!/^ORBIT-[0-9a-f-]{36}$/i.test(txRef))return reply({error:"Invalid transaction reference."},400);
    const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
    const {data:order,error:orderError}=await admin.from("orbit_payment_orders")
      .select("id,amount_etb,currency_code,status,tx_ref,settlement_journal_entry_id")
      .eq("tx_ref",txRef).eq("provider","chapa").maybeSingle();
    if(orderError)throw orderError;
    if(!order)return reply({error:"Payment order not found."},404);
    if(order.status==="paid")return reply({status:"already_verified",tx_ref:txRef,
      wallet_credited:Boolean(order.settlement_journal_entry_id),journal_entry_id:order.settlement_journal_entry_id});
    if(order.status!=="pending"||order.currency_code!=="ETB")return reply({error:"Payment order is not eligible for verification."},409);
    const response=await fetch("https://api.chapa.co/v1/transaction/verify/"+encodeURIComponent(txRef),
      {method:"GET",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"}});
    const result=await response.json().catch(()=>({}));const payment=result?.data;const amount=Number(payment?.amount);
    const verified=response.ok&&result?.status==="success"&&String(payment?.status||"").toLowerCase()==="success"&&
      String(payment?.currency||"").toUpperCase()==="ETB"&&Number.isFinite(amount)&&
      Math.round(amount*100)===Math.round(Number(order.amount_etb)*100)&&payment?.tx_ref===txRef;
    if(!verified)return reply({status:"not_verified",tx_ref:txRef,provider_status:String(payment?.status||"unknown"),wallet_credited:false},202);
    const {data:settlement,error:settlementError}=await admin.rpc("orbit_settle_chapa_deposit",{
      p_tx_ref:txRef,p_provider_reference:String(payment.reference||""),p_verified_amount_etb:amount
    });
    if(settlementError)throw settlementError;
    return reply({...settlement,provider:"chapa",message:"Provider payment verified and the matching ETB wallet journal was posted."});
  }catch(error){
    return reply({error:error instanceof Error?error.message:"Callback verification failed."},500);
  }
});