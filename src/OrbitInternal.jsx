import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {RefreshCw,ShieldCheck,Store} from 'lucide-react';
import OrbitAuthGate from './OrbitAuthGate.jsx';
const db=createClient(import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const workspaces={
 Trade:['exchange_offer','Publish trade offer',true,'Offer goods, services, or ORB-denominated exchanges inside the ORBIT member network. A listing is not a settled trade.'],
 Shop:['purchase_listing','Publish shop item',true,'Publish an item or service for ORBIT members. Purchase requests do not move ORB.'],
 Spend:['spend_request','Create spend request',true,'Create an ORB spending or payment request. A request is not a completed payment.'],
 Lending:['lend_offer','Publish lending offer',true,'Publish indicative financing terms. Annual APR must be at least 15%. No loan is approved or disbursed by a listing.'],
 Borrowing:['borrow_request','Request financing',false,'Submit a financing request for review. No credit is granted by this request.'],
 Receive:['receive_request','Request funds',false,'Create a payment request for another ORBIT member. This is not a bank or mobile-money deposit.'],
 Conversions:['fx_quote','Propose conversion',false,'Record a user-supplied indicative rate. No live rate feed or FX settlement.'],
 Aid:['aid_fund','Create aid / project fund',true,'Publish a purpose-bound funding call. No donation custody or disbursement.']
};
const currencies=['ORB','ETB','USD','EUR','GBP','AED','KES','CAD','AUD','JPY','CHF','NGN','ZAR'];
export default function OrbitInternal({tab='Receive'}){
 const [session,S]=useState(null),[rows,R]=useState([]),[title,T]=useState(''),[details,D]=useState(''),[amount,A]=useState(''),[currency,C]=useState('ORB'),[recipient,U]=useState(''),[rate,Q]=useState(''),[target,G]=useState('USD'),[apr,P]=useState('15'),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('');
 const [kind,K]=useState(tab==='Market'?'Trade':tab);
 const [type,label,pub,description]=workspaces[kind]||workspaces.Receive;
 const isMarket=tab==='Market';
 const load=useCallback(async()=>{if(!session)return;B(true);try{const {data,error}=await db.from('orbit_internal_workflows').select('*').eq('workflow_type',type).order('created_at',{ascending:false}).limit(100);if(error)throw error;R(data||[]);E('');}catch(e){E(e.message+' · Check the ORBIT internal-workflows migration and access policies.');}finally{B(false);}},[session,type]);
 useEffect(()=>{db.auth.getSession().then(({data})=>S(data?.session||null));const {data:{subscription}}=db.auth.onAuthStateChange((_e,s)=>S(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{load();},[load]);
 async function submit(e){e.preventDefault();E('');N('');const minor=amount===''?null:Math.round(Number(amount)*100);if(!title.trim()||!details.trim()||(amount!==''&&(!Number.isSafeInteger(minor)||minor<=0)))return E('Enter a title, details and a valid positive amount.');if(recipient&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipient.trim()))return E('Counterparty must be a valid ORBIT member UUID.');if(kind==='Conversions'&&(!(Number(rate)>0)||!Number.isFinite(Number(rate))))return E('Enter a positive indicative rate.');if(kind==='Lending'&&(!Number.isFinite(Number(apr))||Number(apr)<15||Number(apr)>100))return E('Annual APR must be between 15% and 100%.');B(true);try{const terms=kind==='Conversions'?{target_currency:target,indicative_rate:Number(rate),rate_source:'user-entered; unverified'}:kind==='Lending'?{annual_rate_apr:Number(apr),terms_status:'indicative_only'}:{};const {error}=await db.from('orbit_internal_workflows').insert({owner_id:session.user.id,counterparty_id:recipient.trim()||null,workflow_type:type,title:title.trim(),description:details.trim(),amount_minor:minor,currency_code:currency,terms,public_listing:pub});if(error)throw error;T('');D('');A('');U('');Q('');await load();N('Saved in ORBIT. No ORB or other funds moved.');}catch(e){E(e.message);}finally{B(false);}}
 async function requestPurchase(listing){
  E('');N('');
  if(listing.owner_id===session.user.id)return E('You cannot purchase your own listing.');
  if(listing.currency_code!=='ORB'||!Number.isSafeInteger(Number(listing.amount_minor))||Number(listing.amount_minor)<=0) return E('This listing needs a positive ORB price before an ORB purchase request can be sent.');
  B(true);
  try{
   const {error}=await db.from('orbit_internal_workflows').insert({owner_id:session.user.id,counterparty_id:listing.owner_id,workflow_type:'spend_request',title:'Purchase request: '+listing.title,description:'Purchase request for marketplace listing '+listing.id+'. '+(listing.description||''),amount_minor:Number(listing.amount_minor),currency_code:'ORB',terms:{listing_id:listing.id,request_kind:'marketplace_purchase'},public_listing:false});
   if(error)throw error;
   N('Purchase request sent to the seller. No ORB has moved; the seller must respond and payment must be completed separately.');
  }catch(e){E(e.message);}finally{B(false);}
 }
 async function respond(id,decision){B(true);try{const {error}=await db.rpc('orbit_respond_internal_workflow',{p_workflow_id:id,p_decision:decision});if(error)throw error;await load();N('Response recorded. Any payment or settlement remains a separate step.');}catch(e){E(e.message);}finally{B(false);}}
 if(!session)return <OrbitAuthGate title={isMarket?'ORBIT World Marketplace':kind} description="Sign in or create your ORBIT member account to publish, browse and respond to internal listings." onAuthenticated={S}/>;
 return <section className="orbit-ledger">
 <div className="future-hero"><div><span className="future-kicker">ORBIT WORLD · MEMBER ECONOMY</span><h2>{isMarket?'Trade, shop, spend and finance':label}</h2><p>{isMarket?'A member marketplace for ORB-denominated offers and internal requests.':description}</p></div><div><Store size={36}/><button type="button" onClick={async()=>{await db.auth.signOut();S(null);}} disabled={busy}>Sign out</button></div></div>
 {isMarket&&<div className="card"><label htmlFor="orbit-market-kind">Marketplace area</label><select id="orbit-market-kind" value={kind} onChange={e=>K(e.target.value)}>{['Trade','Shop','Spend','Lending','Borrowing'].map(x=><option key={x}>{x}</option>)}</select><p className="muted">ORB is an internal unit with no assumed USD exchange rate. Listings and requests do not create ORB balances.</p></div>}
 {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
 <form className="card" onSubmit={submit}><h3>{label}</h3><label>Title</label><input required maxLength="160" value={title} onChange={e=>T(e.target.value)}/><label>Details / terms</label><textarea required maxLength="3000" value={details} onChange={e=>D(e.target.value)}/><label>Amount (optional)</label><input type="number" min="0.01" step="0.01" value={amount} onChange={e=>A(e.target.value)}/><label>Currency</label><select value={currency} onChange={e=>C(e.target.value)}>{currencies.map(x=><option key={x}>{x}</option>)}</select>
 {kind==='Lending'&&<><label>Annual interest rate (APR %)</label><input type="number" min="15" max="100" step="0.01" value={apr} onChange={e=>P(e.target.value)}/></>}
 {kind==='Conversions'&&<><label>Target currency</label><select value={target} onChange={e=>G(e.target.value)}>{currencies.filter(x=>x!==currency).map(x=><option key={x}>{x}</option>)}</select><label>Indicative rate (target units per 1 source unit)</label><input type="number" min="0.000001" step="any" value={rate} onChange={e=>Q(e.target.value)}/></>}
 <label>Counterparty ORBIT member ID (optional)</label><input value={recipient} onChange={e=>U(e.target.value)} placeholder="Leave blank for a public listing"/><button className="primary" disabled={busy}>{busy?'Saving…':'Publish in ORBIT'}</button></form>
 <div className="card orbit-ledger-list"><div className="oc-panel-head"><h3>{kind} listings and requests</h3><button type="button" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh</button></div>{rows.length===0?<p className="muted">No records yet. Publish the first ORBIT {kind.toLowerCase()} record.</p>:rows.map(x=><article key={x.id}><b>{x.title}</b><span>{x.description}</span><span>{x.amount_minor==null?'Amount not specified':(Number(x.amount_minor)/100).toLocaleString()+' '+x.currency_code} · {x.status} · {new Date(x.created_at).toLocaleString()}</span>{x.terms?.annual_rate_apr&&<span>Indicative annual APR: {x.terms.annual_rate_apr}%</span>}{x.terms?.indicative_rate&&<span>1 {x.currency_code} = {x.terms.indicative_rate} {x.terms.target_currency} (unverified)</span>}{x.status==='pending'&&kind==='Shop'&&x.public_listing&&x.owner_id!==session.user.id&&<button type="button" disabled={busy} onClick={()=>requestPurchase(x)}>Request to buy</button>}
 {x.status==='pending'&&kind!=='Shop'&&(x.counterparty_id===session.user.id||(x.counterparty_id==null&&x.public_listing&&x.owner_id!==session.user.id))&&<div><button type="button" disabled={busy} onClick={()=>respond(x.id,'accepted')}>Accept</button> <button type="button" disabled={busy} onClick={()=>respond(x.id,'declined')}>Decline</button></div>}
 {x.status==='pending'&&kind==='Shop'&&x.owner_id===session.user.id&&<small>Your listing</small>}</article>)}</div>
 <p className="muted">ORBIT currently provides the authenticated listing and request layer. A completed purchase, spend, trade, or loan requires a separate atomic ledger settlement with sufficient available ORB, and lending disbursement requires funded lender balances.</p>
 </section>;
}