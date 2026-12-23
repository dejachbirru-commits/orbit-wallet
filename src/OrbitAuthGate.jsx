import React,{useState} from 'react';
import {ArrowRight,Eye,EyeOff,Globe2,ShieldCheck,Sparkles} from 'lucide-react';
import {createClient} from '@supabase/supabase-js';

const db=createClient(
  import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}
);

export default function OrbitAuthGate({title='ORBIT member access',description='Sign in to use this secure ORBIT workspace.',onAuthenticated}){
  const [mode,setMode]=useState('signin');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showPassword,setShowPassword]=useState(false);

  async function submit(event){
    event.preventDefault();
    setBusy(true);setError('');setNotice('');
    try{
      const result=mode==='signin'
        ? await db.auth.signInWithPassword({email:email.trim(),password})
        : await db.auth.signUp({email:email.trim(),password});
      if(result.error)throw result.error;
      if(result.data?.session){
        onAuthenticated?.(result.data.session);
        setNotice('ORBIT member session connected.');
      }else{
        setNotice('Account created. Confirm your email, then return here and sign in.');
        setMode('signin');
      }
      setPassword('');
    }catch(e){setError(e.message||'Could not authenticate with ORBIT.');}
    finally{setBusy(false);}
  }

  return <section className="card orbit-ledger orbit-auth-card" aria-labelledby="orbit-auth-title">
    <div className="orbit-auth-brand"><span><Globe2 size={25}/></span><div><b>ORBIT</b><small>ONE WORLD. MORE POSSIBILITIES.</small></div></div>
    <div className="orbit-auth-welcome"><span className="orbit-auth-kicker"><Sparkles size={13}/> YOUR WORLD, ONE TAP AWAY</span>
      <h2 id="orbit-auth-title">{title}</h2><p>{description}</p></div>
    {error&&<p className="error" role="alert">{error}</p>}
    {notice&&<p className="notice" role="status" aria-live="polite">{notice}</p>}
    <form onSubmit={submit} className="orbit-auth-form">
      <label htmlFor="orbit-email">Email address</label>
      <input id="orbit-email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>
      <label htmlFor="orbit-password">Password</label>
      <div className="orbit-password-wrap"><input id="orbit-password" type={showPassword?'text':'password'} autoComplete={mode==='signin'?'current-password':'new-password'} minLength="8" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/><button type="button" className="orbit-password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
      <button className="primary orbit-auth-submit" disabled={busy}><span>{busy?'Connecting securely…':mode==='signin'?'Open my ORBIT wallet':'Create my ORBIT account'}</span><ArrowRight size={17}/></button>
      <button type="button" className="orbit-auth-switch" disabled={busy} onClick={()=>{setMode(mode==='signin'?'signup':'signin');setError('');setNotice('');}}>
        {mode==='signin'?'New to ORBIT? Create an account':'Already a member? Sign in'}
      </button>
    </form>
    <div className="orbit-auth-trust"><ShieldCheck size={17}/><p><b>Private member access</b><br/>Your session stays signed in on this device until you sign out. Never share your password or verification codes.</p></div>
    <p className="muted orbit-auth-footnote">Email confirmation may be required when creating an account. If you already have an ORBIT session, the wallet opens automatically.</p>
  </section>rt React,{useState} from 'react';
import {ArrowRight,Eye,EyeOff,Globe2,ShieldCheck,Sparkles} from 'lucide-react';
import {createClient} from '@supabase/supabase-js';

const db=createClient(
  import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}
);

export default function OrbitAuthGate({title='ORBIT member access',description='Sign in to use this secure ORBIT workspace.',onAuthenticated}){
  const [mode,setMode]=useState('signin');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showPassword,setShowPassword]=useState(false);

  async function submit(event){
    event.preventDefault();
    setBusy(true);setError('');setNotice('');
    try{
      const result=mode==='signin'
        ? await db.auth.signInWithPassword({email:email.trim(),password})
        : await db.auth.signUp({email:email.trim(),password});
      if(result.error)throw result.error;
      if(result.data?.session){
        onAuthenticated?.(result.data.session);
        setNotice('ORBIT member session connected.');
      }else{
        setNotice('Account created. Confirm your email, then return here and sign in.');
        setMode('signin');
      }
      setPassword('');
    }catch(e){setError(e.message||'Could not authenticate with ORBIT.');}
    finally{setBusy(false);}
  }

  return <section className="card orbit-ledger">
    <h2>{title}</h2>
    <p>{description}</p>
    {error&&<p className="error" role="alert">{error}</p>}
    {notice&&<p className="notice" role="status">{notice}</p>}
    <form onSubmit={submit}>
      <label>Email</label>
      <input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/>
      <label>Password</label>
      <input type="password" autoComplete={mode==='signin'?'current-password':'new-password'} minLength="8" required value={password} onChange={e=>setPassword(e.target.value)}/>
      <button className="primary" disabled={busy}>{busy?'Please wait…':mode==='signin'?'Sign in':'Create ORBIT account'}</button>
      <button type="button" disabled={busy} onClick={()=>{setMode(mode==='signin'?'signup':'signin');setError('');setNotice('');}}>
        {mode==='signin'?'Create an account':'Back to sign in'}
      </button>
    </form>
    <p className="muted">Use the same ORBIT account you use in Accounts. Email confirmation may be required by the project's authentication settings.</p>
  </section>;
}
