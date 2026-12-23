import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {Activity,AlertTriangle,CheckCircle2,LockKeyhole,RefreshCw,ShieldAlert,ShieldCheck,Smartphone,Wifi,WifiOff} from 'lucide-react';

const db=createClient(import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const Check=({ok,title,detail})=><article className="orbit-trust-check"><span className={ok?'trust-ok':'trust-warn'}>{ok?<CheckCircle2 size={18}/>:<AlertTriangle size={18}/>}</span><div><b>{title}</b><small>{detail}</small></div><strong>{ok?'PASS':'REVIEW'}</strong></article>;

export default function OrbitTrustEngine({session}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [state,setState]=useState({mfa:false,aal2:false,confirmed:false,secure:false,online:true,sessionAge:null,checkedAt:null});
 const refresh=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const [{data:factorData,error:factorError},{data:aalData,error:aalError},{data:sessionData,error:sessionError}]=await Promise.all([db.auth.mfa.listFactors(),db.auth.mfa.getAuthenticatorAssuranceLevel(),db.auth.getSession()]);
   if(factorError)throw factorError;if(aalError)throw aalError;if(sessionError)throw sessionError;
   const verified=(factorData?.totp||[]).some(x=>x.status==='verified')||(factorData?.phone||[]).some(x=>x.status==='verified');
   const issued=Number(sessionData?.session?.user?.last_sign_in_at?Date.parse(sessionData.session.user.last_sign_in_at):NaN);
   setState({mfa:verified,aal2:aalData?.currentLevel==='aal2',confirmed:Boolean(session?.user?.email_confirmed_at),secure:window.location.protocol==='https:'||['localhost','127.0.0.1'].includes(window.location.hostname),online:navigator.onLine,sessionAge:Number.isFinite(issued)?Math.max(0,Math.floor((Date.now()-issued)/60000)):null,checkedAt:new Date().toISOString()});
  }catch(e){setError(e.message||'Security posture check failed.');}
  finally{setBusy(false);}
 },[session?.user?.id,session?.user?.email_confirmed_at]);
 useEffect(()=>{refresh();const online=()=>setState(s=>({...s,online:true}));const offline=()=>setState(s=>({...s,online:false}));window.addEventListener('online',online);window.addEventListener('offline',offline);return()=>{window.removeEventListener('online',online);window.removeEventListener('offline',offline)};},[refresh]);
 async function revokeOthers(){setBusy(true);setError('');setNotice('');try{const {error:e}=await db.auth.signOut({scope:'others'});if(e)throw e;setNotice('Other active sessions were revoked. This session remains active.');}catch(e){setError(e.message||'Could not revoke other sessions.')}finally{setBusy(false)}}
 const checks=[state.secure,state.confirmed,state.mfa,state.aal2,state.online];
 const score=Math.round(checks.filter(Boolean).length/checks.length*100);
 return <section className="orbit-trust-engine">
  <div className="orbit-trust-hero"><div><span>ORBIT AUTONOMOUS TRUST & SECURITY ENGINE</span><h2>Adaptive account protection</h2><p>Live checks of this session and its authentication posture. No invasive device fingerprinting.</p></div><div className="orbit-trust-score"><b>{score}</b><small>POSTURE SCORE</small></div></div>
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
  <div className="orbit-trust-grid">
   <Check ok={state.secure} title="Encrypted app connection" detail={state.secure?'HTTPS connection detected.':'Use the official HTTPS ORBIT address.'}/>
   <Check ok={state.confirmed} title="Verified account email" detail={state.confirmed?'Email confirmation is present.':'Confirm your email address.'}/>
   <Check ok={state.mfa} title="Authenticator enrolled" detail={state.mfa?'A verified second factor is enrolled.':'Enroll a TOTP authenticator in Security.'}/>
   <Check ok={state.aal2} title="Current session MFA" detail={state.aal2?'This session has AAL2 assurance.':'Re-authenticate with your authenticator for AAL2.'}/>
   <Check ok={state.online} title="Network connectivity" detail={state.online?'Browser reports online.':'Network is offline; do not retry payments blindly.'}/>
  </div>
  <div className="card orbit-trust-actions"><div><ShieldCheck size={21}/><div><b>Session containment</b><small>Revoke other active sessions if you suspect account access from another device.</small></div></div><button type="button" onClick={revokeOthers} disabled={busy}>Revoke other sessions</button><button type="button" onClick={refresh} disabled={busy}><RefreshCw size={16}/>{busy?'Checking…':'Run security checks'}</button></div>
  <div className="card orbit-trust-actions"><div><LockKeyhole size={21}/><div><b>Financial action policy</b><small>High-risk money movement must be authorized server-side, use idempotency, verify recipient and settlement, and require fresh MFA. This browser check alone cannot authorize a payment.</small></div></div><div className="orbit-trust-locked"><ShieldAlert size={17}/> External bank and Telebirr payouts remain disabled until an authorized provider route is configured.</div></div>
  <p className="orbit-trust-foot"><Activity size={14}/> Last checked: {state.checkedAt?new Date(state.checkedAt).toLocaleString():'Checking…'} · Session age is not used as an identity guarantee.</p>
 </section>;
}
