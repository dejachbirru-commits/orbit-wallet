import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {ArrowDownToLine,ArrowLeftRight,ArrowUpRight,RefreshCw,ShieldCheck,ShoppingBag,Sparkles,Wallet,Users,HandCoins,Heart,Zap,Landmark,Banknote,Target} from 'lucide-react';
const db=createClient(import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const FALLBACK_ETB_TARGET='6,000,000,000,000';
export default function OrbitHome({session,onNavigate}){
 const [accounts,setAccounts]=useState([]),[monetaryProfile,setMonetaryProfile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{if(!session?.user?.id)return;setBusy(true);setError('');try{const [accountResult,profileResult]=await Promise.all([db.from('orbit_account_balances').select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor').eq('owner_id',session.user.id).order('name'),db.from('orbit_monetary_profile').select('platform_name,denomination_code,denomination_name,declared_valuation_amount,declared_valuation_currency,valuation_label,issuance_authority_status,legal_tender_status,issuance_enabled,reserve_status').eq('profile_key','ORBIT_PRIMARY').maybeSingle()]);if(accountResult.error)throw accountResult.error;if(profileResult.error)throw profileResult.error;setAccounts(accountResult.data||[]);setMonetaryProfile(profileResult.data||null);}catch(e){setError(e.message||'Could not load your wallet summary.');}finally{setBusy(false);}},[session?.user?.id]);
 useEffect(()=>{load();},[load]);
 const etb=accounts.filter(a=>a.currency_code==='ETB'&&a.status==='active'&&a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
 const etbBalanceMinor=etb.reduce((sum,a)=>sum+BigInt(a.total_credits_minor||0)-BigInt(a.total_debits_minor||0),0n);
 const orb=accounts.filter(a=>a.currency_code==='ORB'&&a.status==='active'&&a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
 const orbBalanceMinor=orb.reduce((sum,a)=>sum+BigInt(a.total_credits_minor||0)-BigInt(a.total_debits_minor||0),0n);
 const moneyMinor=n=>{const negative=n<0n;const value=negative?-n:n;return (negative?'-':'')+(value/100n).toLocaleString()+'.'+(value%100n).toString().padStart(2,'0');};
 const actions=[
  {label:'Send ETB',detail:'To an ORBIT member',tab:'ETB Payments',Icon:ArrowUpRight,primary:true},
  {label:'Receive',detail:'Your receiving options',tab:'Receive',Icon:ArrowDownToLine},
  {label:'Exchange',detail:'Explore exchange offers',tab:'Exchange',Icon:RefreshCw},
  {label:'Redeem ETB',detail:'Request a verified external payout',tab:'Redemption',Icon:Banknote}
 ];
 const services=[
  {label:'All accounts',tab:'Accounts',Icon:Wallet},
  {label:'Marketplace',tab:'Market',Icon:ShoppingBag},
  {label:'Phone payments',tab:'Phone address',Icon:Zap},
  {label:'Messages & people',tab:'Messages',Icon:Users},
  {label:'Lending',tab:'Lending',Icon:HandCoins},
  {label:'Community aid',tab:'Prosperity',Icon:Heart},
  {label:'Approvals',tab:'Approvals',Icon:ShieldCheck},
  {label:'All activity',tab:'ORBIT Ledger',Icon:Landmark}
 ];
 return <section className="oh-home oh-home-simple">
  <div className="oh-greeting"><div><span className="oh-kicker"><Sparkles size={13}/> YOUR FINANCIAL SPACE</span><h2>Good to see you</h2><p>{session?.user?.email||'Your secure ORBIT account'}</p></div><button className="oh-refresh" onClick={load} disabled={busy} aria-label="Refresh balances"><RefreshCw size={16} className={busy?'oh-spin':''}/> Refresh</button></div>
  {error&&<p className="error" role="alert">{error}</p>}
  <article className="oh-balance-card"><div className="oh-balance-top"><span>LEGACY INTERNAL ORB BALANCE</span><span className="oh-ledger-pill">INTERNAL LEDGER</span></div><strong>{busy?'Loading…':error?'Unavailable':moneyMinor(orbBalanceMinor)} <small>ORB</small></strong><p>{orb.length} active ORB account{orb.length===1?'':'s'} · {accounts.length} total account{accounts.length===1?'':'s'}</p><button onClick={()=>onNavigate('Accounts')}>Manage accounts <ArrowUpRight size={15}/></button></article>
  <article className="oh-valuation-card"><div className="oh-valuation-icon"><Target size={18}/></div><div className="oh-valuation-copy"><span>ORBIT DECLARED VALUATION</span><strong>ETB {(monetaryProfile?.declared_valuation_amount||FALLBACK_ETB_TARGET).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',')}</strong><p>Six trillion birr · Declared valuation, not verified assets or spendable funds</p><small>Primary denomination: {monetaryProfile?.denomination_code||'ETB'} · Issuance: disabled · Reserves: unverified</small></div><span className="oh-target-tag">DECLARED</span></article>
  <article className="oh-balance-card"><div className="oh-balance-top"><span>POSTED ETB WALLET BALANCE</span><span className="oh-ledger-pill">ETB LEDGER</span></div><strong>{busy?'Loading…':error?'Unavailable':moneyMinor(etbBalanceMinor)} <small>ETB</small></strong><p>{etb.length} active ETB personal account{etb.length===1?'':'s'} · Posted ledger balance only</p><button onClick={()=>onNavigate('Accounts')}>Manage ETB accounts <ArrowUpRight size={15}/></button></article>
  <div className="oh-action-section"><div className="oh-section-heading"><h3>Quick actions</h3><span>What would you like to do?</span></div><div className="oh-action-grid">{actions.map(({label,detail,tab,Icon,primary})=><button key={label} className={primary?'oh-action-card primary':'oh-action-card'} onClick={()=>onNavigate(tab)}><span className="oh-action-icon"><Icon size={20}/></span><b>{label}</b><small>{detail}</small></button>)}</div></div>
  <div className="oh-action-section"><div className="oh-section-heading"><h3>Your services</h3><span>Explore ORBIT</span></div><div className="oh-service-list">{services.map(({label,tab,Icon})=><button key={label} onClick={()=>onNavigate(tab)}><span><Icon size={18}/></span><b>{label}</b><ArrowUpRight size={16}/></button>)}</div></div>
  <div className="oh-footnote"><ShieldCheck size={17}/><p><b>Clear and secure.</b> ETB is ORBIT's primary denomination. Spendable ETB is limited to posted balances in active ETB accounts; the declared six-trillion-birr valuation is not cash, reserves or a payout.</p></div>
 </section>;
}