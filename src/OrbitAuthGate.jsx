import React,{useState} from 'react';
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
