import React, { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase.js';

export default function AccountGate({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabaseConfigured));
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError) setError(sessionError.message);
      setSession(data?.session || null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError(''); setMessage(''); setLoading(true);
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password });
        if (authError) throw authError;
        if (data.session) setSession(data.session);
        else setMessage('Check your email to confirm your ORBIT account, then sign in.');
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        setSession(data.session);
      }
    } catch (e) { setError(e.message || 'Account request failed.'); }
    finally { setLoading(false); }
  }

  if (!supabaseConfigured) return <section style={styles.screen}><div style={styles.panel}>
    <div style={styles.brand}>◉ ORBIT</div><h1>Connect your ORBIT account</h1>
    <p>Wallet access remains available while the secure account backend is being configured. Account sign-in, shared treasury and staff permissions require your own Supabase project.</p>
    <p><b>Required setup:</b> configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in the build environment, then redeploy.</p>
    <p style={styles.note}>Never place a Supabase service-role key in the Android app or public build.</p>
    {children}
  </div></section>;

  if (loading) return <section style={styles.screen}><div style={styles.panel}>Connecting securely to ORBIT…</div></section>;
  if (!session) return <section style={styles.screen}><form style={styles.panel} onSubmit={submit}>
    <div style={styles.brand}>◉ ORBIT</div><h1>{mode === 'signup' ? 'Create ORBIT account' : 'Sign in to ORBIT'}</h1>
    <p>Your account login is separate from your self-custody wallet password.</p>
    <label style={styles.label}>Email</label><input style={styles.input} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} />
    <label style={styles.label}>Password</label><input style={styles.input} type="password" minLength="10" autoComplete={mode==='signup'?'new-password':'current-password'} required value={password} onChange={e=>setPassword(e.target.value)} />
    {error && <p style={styles.error}>{error}</p>}{message && <p style={styles.message}>{message}</p>}
    <button style={styles.primary} disabled={loading}>{loading?'Please wait…':mode==='signup'?'Create account':'Sign in'}</button>
    <button type="button" style={styles.secondary} onClick={()=>{setMode(mode==='signup'?'signin':'signup');setError('');setMessage('');}}>{mode==='signup'?'Already registered? Sign in':'New to ORBIT? Create account'}</button>
    <p style={styles.note}>Use a unique password. Email confirmation may be required. Your recovery phrase is never used for account login.</p>
  </form></section>;

  return <>{children}<button onClick={()=>supabase.auth.signOut()} style={styles.signout}>Sign out of ORBIT account</button></>;
}

const styles = {
  screen:{minHeight:'100dvh',display:'grid',placeItems:'center',padding:20,background:'#080b12',color:'#f5f0e8'},
  panel:{width:'min(100%,440px)',padding:26,border:'1px solid #5b4828',borderRadius:20,background:'#111722',boxShadow:'0 18px 60px #0008'},
  brand:{fontSize:22,fontWeight:800,letterSpacing:4,color:'#d9b66e'},
  label:{display:'block',marginTop:16,marginBottom:7,color:'#d9b66e'},
  input:{boxSizing:'border-box',width:'100%',padding:13,borderRadius:10,border:'1px solid #48505e',background:'#080d16',color:'#fff',fontSize:16},
  primary:{width:'100%',marginTop:20,padding:14,border:0,borderRadius:10,background:'#c9a45d',color:'#111',fontWeight:800},
  secondary:{width:'100%',marginTop:10,padding:12,border:'1px solid #596170',borderRadius:10,background:'transparent',color:'#eee'},
  error:{color:'#ff9b9b'},message:{color:'#a6e3b3'},note:{fontSize:12,color:'#aaa',lineHeight:1.5},
  signout:{position:'fixed',right:8,bottom:8,zIndex:30,padding:8,background:'#262626',color:'#eee',border:'1px solid #555',borderRadius:8,fontSize:11}
};
