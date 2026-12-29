import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {ArrowDownToLine,ArrowLeftRight,ArrowUpRight,RefreshCw,ShieldCheck,ShoppingBag,Sparkles,Wallet,Users,HandCoins,Heart,Zap,Landmark,Banknote} from 'lucide-react';

const db=createClient(
 import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',
 import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
 {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}
);

export default function OrbitHome({session,onNavigate}){
 const [accounts,setAccounts]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{
  if(!session?.user?.id)return;
  setBusy(true);setError('');
  try{
   const {data,error:accountError}=await db.from('orbit_account_balances')
    .select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor')
    .eq('owner_id',session.user.id).order('name');
   if(accountError)throw accountError;
   setAccounts(data||[]);
  }catch(e){setError(e.message||'Could not load your wallet summary.');}
  finally{setBusy(false);}
 },[session?.user?.id]);
 useEffect(()=>{load();},[load]);

 const eligible=(currency)=>accounts.filter(a=>a.currency_code===currency&&a.status==='active'&&a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
 const etb=eligible('ETB'),orb=eligible('ORB');
 const balanceMinor=rows=>rows.reduce((sum,a)=>sum+BigInt(a.total_credits_minor||0)-BigInt(a.total_debits_minor||0),0n);
 const moneyMinor=n=>{const negative=n<0n;const value=negative?-n:n;return (negative?'-':'')+(value/100n).toLocaleString()+'.'+(value%100n).toString().padStart(2,'0');};
 const actions=[
  {label:'Send ETB',detail:'To another ORBIT member',tab:'ETB Payments',Icon:ArrowUpRight,primary:true},
  {label:'Receive',detail:'View receiving options',tab:'Receive',Icon:ArrowDownToLine},
  {label:'Exchange',detail:'View member exchange offers',tab:'Exchange',Icon:RefreshCw},
  {label:'Payout status',detail:'Review external payout requests',tab:'Redemption',Icon:Banknote}
 ];
 const services=[
  {label:'All accounts',tab:'Accounts',Icon:Wallet},
  {label:'Marketplace',tab:'Market',Icon:ShoppingBag},
  {label:'Phone payments',tab:'Phone address',Icon:Zap},
  {label:'Messages & people',tab:'Messages',Icon:Users},
  {label:'Lending',tab:'Lending',Icon:HandCoins},
  {label:'Community aid',tab:'Prosperity',Icon:Heart},
  {label:'Approvals',tab:'Approvals',Icon:ShieldCheck},
  {label:'Asset & reserves',tab:'Asset & Reserves',Icon:Landmark},
  {label:'All activity',tab:'ORBIT Ledger',Icon:Landmark}
 ];
 return <section className="oh-home oh-home-simple">
  <div className="oh-greeting"><div><span className="oh-kicker"><Sparkles size={13}/> YOUR FINANCIAL SPACE</span><h2>Good to see you</h2><p>{session?.user?.email||'Your secure ORBIT account'}</p></div><button className="oh-refresh" onClick={load} disabled={busy} aria-label="Refresh balances"><RefreshCw size={16} className={busy?'oh-spin':''}/> Refresh</button></div>
  {error&&<p className="error" role="alert">{error}</p>}
  <article className="oh-balance-card"><div className="oh-balance-top"><span>AVAILABLE POSTED ETB BALANCE</span><span className="oh-ledger-pill">ETB LEDGER</span></div><strong>{busy?'Loading…':error?'Unavailable':moneyMinor(balanceMinor(etb))} <small>ETB</small></strong><p>{etb.length} active personal ETB account{etb.length===1?'':'s'} · Posted ledger balance only</p><button onClick={()=>onNavigate('Accounts')}>Manage ETB accounts <ArrowUpRight size={15}/></button></article>
  <div className="oh-footnote"><ShieldCheck size={17}/><p><b>Wallet balance means posted funds.</b> Only posted entries in your active personal ETB accounts are included. Pending requests and declared valuations are not spendable balances.</p></div>
  <article className="oh-balance-card"><div className="oh-balance-top"><span>INTERNAL ORB LEDGER BALANCE</span><span className="oh-ledger-pill">SEPARATE UNIT</span></div><strong>{busy?'Loading…':error?'Unavailable':moneyMinor(balanceMinor(orb))} <small>ORB</small></strong><p>{orb.length} active personal ORB account{orb.length===1?'':'s'} · Separate internal ledger unit, not ETB or external cash</p><button onClick={()=>onNavigate('Accounts')}>Manage ORB accounts <ArrowUpRight size={15}/></button></article>
  <div className="oh-action-section"><div className="oh-section-heading"><h3>Quick actions</h3><span>Everyday wallet operations</span></div><div className="oh-action-grid">{actions.map(({label,detail,tab,Icon,primary})=><button key={label} className={primary?'oh-action-card primary':'oh-action-card'} onClick={()=>onNavigate(tab)}><span className="oh-action-icon"><Icon size={20}/></span><b>{label}</b><small>{detail}</small></button>)}</div></div>
  <div className="oh-action-section"><div className="oh-section-heading"><h3>Your services</h3><span>Explore ORBIT</span></div><div className="oh-service-list">{services.map(({label,tab,Icon})=><button key={label} onClick={()=>onNavigate(tab)}><span><Icon size={18}/></span><b>{label}</b><ArrowUpRight size={16}/></button>)}</div></div>
 </section>;
}
