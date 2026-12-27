import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {ArrowDownToLine,ArrowLeftRight,ArrowUpRight,Globe2,Landmark,RefreshCw,ShieldCheck,ShoppingBag,Sparkles,Wallet,Users,HandCoins,Heart, Zap} from 'lucide-react';
const db=createClient(import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const tiles=[
 {label:'My wallets',detail:'Accounts and balances',tab:'Accounts',Icon:Wallet},
 {label:'Send ORB',detail:'Member-to-member transfers',tab:'Transfers',Icon:ArrowLeftRight},
 {label:'Pay by phone',detail:'Register and verify a phone payment address',tab:'Phone address',Icon:Zap},
 {label:'Receive',detail:'Requests and incoming activity',tab:'Receive',Icon:ArrowDownToLine},
 {label:'World market',detail:'Buy, sell and discover',tab:'Market',Icon:ShoppingBag},
 {label:'Community prosperity',detail:'Create aid and project funding calls',tab:'Prosperity',Icon:Heart},
 {label:'Lending',detail:'Offers and borrowing requests',tab:'Lending',Icon:HandCoins},
 {label:'Skills & services',detail:'Offer work, goods and services in the member market',tab:'Market',Icon:Users},
 {label:'People & messages',detail:'Connect across ORBIT',tab:'Messages',Icon:Users},
 {label:'Approvals',detail:'Review protected workflows',tab:'Approvals',Icon:ShieldCheck},
 {label:'ORBIT ledger',detail:'Transactions and records',tab:'ORBIT Ledger',Icon:Landmark}
];
export default function OrbitHome({session,onNavigate}){
 const [accounts,setAccounts]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{if(!session?.user?.id)return;setBusy(true);setError('');try{const {data,error}=await db.from('orbit_account_balances').select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor').eq('owner_id',session.user.id).order('name');if(error)throw error;setAccounts(data||[]);}catch(e){setError(e.message||'Could not load your wallet summary.');}finally{setBusy(false);}},[session?.user?.id]);
 useEffect(()=>{load();},[load]);
 const orb=accounts.filter(a=>a.currency_code==='ORB'&&a.status==='active'&&a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
 const orbBalanceMinor=orb.reduce((sum,a)=>sum+(a.normal_balance==='credit' ? BigInt(a.total_credits_minor||0)-BigInt(a.total_debits_minor||0) : BigInt(a.total_debits_minor||0)-BigInt(a.total_credits_minor||0)),0n);
 const moneyMinor=n=>{const negative=n<0n;const value=negative?-n:n;return (negative?'-':'')+(value/100n).toLocaleString()+'.'+(value%100n).toString().padStart(2,'0');};
 return <section className="oh-home">
  <div className="oh-hero"><div className="oh-hero-copy"><span className="oh-kicker"><Sparkles size={13}/> THE ORBIT CENTURY EXPERIENCE</span><h2>One world.<br/><em>Infinite possibilities.</em></h2><p>Your secure space to hold, move, exchange within the ORBIT economy, build and connect.</p><div className="oh-hero-actions"><button onClick={()=>onNavigate('Transfers')}><ArrowUpRight size={16}/> Send ORB</button><button className="oh-secondary" onClick={()=>onNavigate('Accounts')}><Wallet size={15}/> Open my wallet</button></div></div><div className="oh-orbit-art" aria-hidden="true"><div className="oh-ring oh-ring-one"/><div className="oh-ring oh-ring-two"/><div className="oh-globe"><Globe2 size={76}/><b>ORBIT</b><small>CONNECTED WORLD</small></div><i className="oh-star oh-star-a"/><i className="oh-star oh-star-b"/></div></div>
  <div className="oh-quick-launch" aria-label="One-tap wallet shortcuts">
   <span><Zap size={14}/> ONE-TAP ACCESS</span>
   <button onClick={()=>onNavigate('Accounts')}><Wallet size={17}/><b>My wallet</b><small>Balances & accounts</small></button>
   <button onClick={()=>onNavigate('Receive')}><ArrowDownToLine size={17}/><b>Receive</b><small>Request ORB</small></button>
   <button onClick={()=>onNavigate('Phone address')}><Zap size={17}/><b>Pay by phone</b><small>Verify payment number</small></button>
   <button onClick={()=>onNavigate('Market')}><ShoppingBag size={17}/><b>Explore market</b><small>Goods & services</small></button>
  </div>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="oh-overview-head"><div><span className="oh-label">YOUR FINANCIAL OVERVIEW</span><h3>At a glance</h3></div><button className="oh-refresh" onClick={load} disabled={busy} aria-label="Refresh wallet balances"><RefreshCw size={15} className={busy?'oh-spin':''}/> Refresh</button></div>
  <div className="oh-stats"><article className="oh-stat oh-stat-main"><span>POSTED INTERNAL ORB LEDGER BALANCE</span><strong>{busy?'Loading…':error?'Unavailable':<>{moneyMinor(orbBalanceMinor)} <small>ORB</small></>}</strong><p>{orb.length} active ORB wallet{orb.length===1?'':'s'} · Posted accounting entries only · issuance is currently disabled</p></article><article className="oh-stat"><span>YOUR ACCOUNTS</span><strong>{accounts.length}</strong><p>Across all enabled currencies</p></article><article className="oh-stat"><span>ACCOUNT STATUS</span><strong className="oh-status"><i/> Connected</strong><p>Signed in as {session?.user?.email||'ORBIT member'}</p></article></div>
  <div className="oh-overview-head"><div><span className="oh-label">THE ORBIT ECOSYSTEM</span><h3>Everything in one place</h3></div></div>
  <div className="oh-feature-grid">{tiles.map(({label,detail,tab,Icon})=><button className="oh-feature" key={label} onClick={()=>onNavigate(tab)} aria-label={`${label}: ${detail}`}><span className="oh-feature-icon"><Icon size={20}/></span><span className="oh-feature-copy"><b>{label}</b><small>{detail}</small></span><ArrowUpRight className="oh-feature-arrow" size={17}/></button>)}</div>
  <div className="oh-footnote"><ShieldCheck size={17}/><p><b>Designed around trust.</b> This is a posted internal ledger balance, not proof of issued or redeemable ORB. ORB issuance is currently disabled and circulating supply is recorded as zero. Do not treat this figure as externally transferable or spendable money. Internal transfers and marketplace settlement must remain gated until issuance controls, ledger integrity and authorization are verified.</p></div>
 </section>;
}