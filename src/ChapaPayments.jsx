import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ArrowUpRight, RefreshCw, ShieldCheck, Smartphone, Wallet } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co';
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX';
const supabase = url && anon ? createClient(url, anon, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

async function readableFunctionError(error, fallback) {
  const response = error?.context;
  if (response && typeof response.json === 'function') {
    try {
      const payload = await response.clone().json();
      const message = payload?.error || payload?.message;
      if (typeof message === 'string' && message.trim()) return message.trim();
    } catch {
      // Keep the safe fallback when the function did not return JSON.
    }
  }
  return error?.message || fallback;
}

export default function ChapaPayments() {
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('100');
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadOrders = useCallback(async () => {
    if (!session || !supabase) return;
    const { data, error: queryError } = await supabase.from('orbit_payment_orders')
      .select('id,tx_ref,amount_etb,currency_code,status,provider_reference,settlement_journal_entry_id,created_at')
      .order('created_at', { ascending: false }).limit(20);
    if (queryError) setError(queryError.message);
    else setOrders(data || []);
  }, [session]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data?.session || null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  useEffect(() => {
    if (!session || !supabase) return;
    const txRef = new URLSearchParams(window.location.search).get('payment_ref');
    if (!txRef) return;
    setBusy(true);
    supabase.functions.invoke('chapa-verify', { body: { tx_ref: txRef } })
      .then(({ data, error: invokeError }) => {
        if (invokeError) throw invokeError;
        setNotice(data?.wallet_credited ? 'ETB deposit verified and credited to your ORBIT wallet.' : (data?.message || 'Payment is not yet verified.'));
        return loadOrders();
      })
      .catch(async e => setError(await readableFunctionError(e, 'Could not verify payment.')))
      .finally(() => {
        setBusy(false);
        const next = new URL(window.location.href);
        next.searchParams.delete('payment_ref');
        window.history.replaceState({}, '', next.pathname + next.search + next.hash);
      });
  }, [session, loadOrders]);

  async function authenticate(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) setNotice('Account created. Confirm your email, then sign in.');
      else setNotice('Secure ORBIT payment session opened.');
      setPassword('');
    } catch (e) { setError(e.message || 'Authentication failed.'); }
    finally { setBusy(false); }
  }

  async function startPayment(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const value = Number(amount);
      if (!Number.isFinite(value) || value < 1 || value > 1000000 || Math.round(value * 100) !== value * 100)
        throw new Error('Enter ETB 1.00 to ETB 1,000,000.00, with up to two decimals.');
      const { data, error: invokeError } = await supabase.functions.invoke('chapa-checkout', {
        body: { amount: value, first_name: firstName, last_name: lastName, email: session.user.email || email, phone_number: phone }
      });
      if (invokeError) throw invokeError;
      if (!data?.checkout_url) throw new Error(data?.error || 'Checkout link was not returned.');
      await loadOrders();
      window.location.assign(data.checkout_url);
    } catch (e) { setError(await readableFunctionError(e, 'Could not start payment.')); setBusy(false); }
  }

  async function verify(tx_ref) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('chapa-verify', { body: { tx_ref } });
      if (invokeError) throw invokeError;
      setNotice(data?.wallet_credited ? 'Verified ETB deposit is posted to your ORBIT wallet.' : (data?.message || ('Payment status: ' + data?.status)));
      await loadOrders();
    } catch (e) { setError(await readableFunctionError(e, 'Verification failed.')); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setOrders([]); setNotice('Signed out.');
  }

  if (!supabase) return <section className="card orbit-ledger">
    <h2>ORBIT Ethiopian Payments</h2>
    <p>Connect Supabase to enable authenticated checkout and verified payment records.</p>
    <p className="muted">Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, apply the ORBIT payment migration, deploy the Chapa Edge Functions and add the provider secret in Supabase.</p>
  </section>;

  if (!session) return <section className="card orbit-ledger">
    <div className="orbit-ledger-head"><div><span className="bank-eyebrow">ETHIOPIAN PAYMENT NETWORK</span><h2>ORBIT Payments</h2><p className="muted">Secure ETB checkout via Chapa</p></div><ShieldCheck size={28}/></div>
    <form onSubmit={authenticate}>
      <label>Email</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/>
      <label>Password</label><input type="password" required minLength="8" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}/>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create ORBIT access'}</button>
      <button type="button" onClick={()=>setMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'Create an account' : 'Back to sign in'}</button>
    </form>
    {error && <p className="error">{error}</p>}{notice && <p className="notice">{notice}</p>}
  </section>;

  return <section className="orbit-ledger">
    <div className="orbit-ledger-head">
      <div><span className="bank-eyebrow">ETHIOPIAN PAYMENT NETWORK</span><h2>ETB Payments</h2><p className="muted">Wallet deposits · Chapa verification · ETB</p></div>
      <button onClick={signOut}>Sign out</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="orbit-ledger-grid">
      <form className="card" onSubmit={startPayment}>
        <span className="bank-eyebrow">SECURE CHECKOUT</span><h3>Add money to your ORBIT wallet</h3>
        <p className="muted">Pay through Chapa's hosted checkout. After Chapa confirms the exact ETB payment, ORBIT posts a balanced deposit journal to your wallet.</p>
        <label>Amount (ETB)</label><input type="number" min="1" max="1000000" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/>
        <label>First name</label><input required maxLength="80" value={firstName} onChange={e=>setFirstName(e.target.value)}/>
        <label>Last name</label><input required maxLength="80" value={lastName} onChange={e=>setLastName(e.target.value)}/>
        <label>Phone (optional, 09xxxxxxxx / 07xxxxxxxx)</label><input inputMode="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="0912345678"/>
        <button className="primary" disabled={busy}><Smartphone size={17}/> {busy ? 'Preparing secure checkout…' : 'Continue to Chapa'} <ArrowUpRight size={16}/></button>
        <p className="muted">Your card, bank or mobile-money PIN is entered only on the provider's hosted checkout—not in ORBIT.</p>
      </form>
      <div className="card">
        <h3>Deposit and settlement controls</h3>
        <p><ShieldCheck size={17}/> Provider verification is performed server-side before an order is marked paid.</p>
        <p><Wallet size={17}/> Verified ETB deposits post through a balanced, idempotent double-entry journal.</p>
        <p className="muted">Only a successful provider verification matching the original ETB amount and transaction reference can trigger a wallet credit. No valuation or unverified payment can create a spendable balance.</p>
      </div>
    </div>
    <div className="card orbit-ledger-list">
      <div className="bank-section-title"><h3>Your payment history</h3><button onClick={loadOrders} disabled={busy}><RefreshCw size={15}/> Refresh</button></div>
      {orders.length ? orders.map(order => <article key={order.id}>
        <b>{order.tx_ref}</b><span>ETB {Number(order.amount_etb).toFixed(2)} · {order.status.toUpperCase()} · {order.settlement_journal_entry_id ? 'WALLET CREDITED' : 'NOT CREDITED'}</span>
        <small>{new Date(order.created_at).toLocaleString()}</small>
        {order.status === 'pending' && <button onClick={()=>verify(order.tx_ref)} disabled={busy}>Verify and credit wallet</button>}
      </article>) : <p className="muted">No payment records yet.</p>}
    </div>
  </section>;
}
