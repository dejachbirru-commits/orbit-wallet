import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Activity, ArrowRightLeft, BadgeCheck, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const newKey = () => 'ORBIT-PROMOTE-' + (globalThis.crypto?.randomUUID?.() || Date.now());
const money = (minor, currency = 'ETB') => new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(minor || 0) / 100);

export default function OrbitSpendableConsole({ session }) {
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedAt, setLoadedAt] = useState(null);
  const [payChannel, setPayChannel] = useState('PHONE');
  const [payRecipient, setPayRecipient] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payKey, setPayKey] = useState(() => 'ORBIT-PAY-' + (globalThis.crypto?.randomUUID?.() || Date.now()));
  const [payResult, setPayResult] = useState(null);
  const [payBusy, setPayBusy] = useState(false);
  const eligibleAccounts = useMemo(() => accounts.filter(a => String(a.account_status).toLowerCase() === 'active'), [accounts]);
  const currencyTotals = useMemo(() => [...new Set(accounts.map(a => a.currency_code))].map(currency => ({ currency, posted: accounts.filter(a => a.currency_code === currency).reduce((n,a)=>n+Number(a.posted_settled_remaining_minor||0),0), spendable: accounts.filter(a => a.currency_code === currency).reduce((n,a)=>n+Number(a.spendable_verified_minor||0),0), reserved: accounts.filter(a => a.currency_code === currency).reduce((n,a)=>n+Number(a.reserved_spendable_minor||0),0), available: accounts.filter(a => a.currency_code === currency).reduce((n,a)=>n+Number(a.available_spendable_minor ?? a.spendable_verified_minor ?? 0),0) })), [accounts]);
  const selected = useMemo(() => eligibleAccounts.find(a => a.account_id === accountId) || null, [eligibleAccounts, accountId]);

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setBusy(true); setError('');
    try {
      const { data, error: invokeError } = await db.functions.invoke('orbit-posted-to-spendable', { body: { action: 'inspect' } });
      if (invokeError) throw invokeError;
      if (!data || !Array.isArray(data.account_buckets)) throw new Error('Incomplete reconciliation response.');
      setAccounts(data.account_buckets);
      setAccountId(current => data.account_buckets.some(a => a.account_id === current && String(a.account_status).toLowerCase() === 'active') ? current : (data.account_buckets.find(a => String(a.account_status).toLowerCase() === 'active')?.account_id || ''));
      setLoadedAt(new Date().toISOString());
    } catch (e) { setError(e?.message || 'Unable to load posted and spendable balances.'); }
    finally { setBusy(false); }
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  async function promote(event) {
    event.preventDefault(); setError(''); setResult(null);
    const numeric = Number(amount);
    const amountMinor = Math.round(numeric * 100);
    if (!selected) return setError('Choose an eligible ORBIT account.');
    if (!Number.isFinite(numeric) || numeric <= 0 || !Number.isSafeInteger(amountMinor) || Math.abs(numeric * 100 - amountMinor) > 0.000001) return setError('Enter a positive amount with no more than two decimal places.');
    if (!receipt.trim()) return setError('Enter the exact reference of an already-posted credit receipt.');
    if (idempotencyKey.trim().length < 16) return setError('The idempotency key must contain at least 16 characters.');
    setBusy(true);
    try {
      const { data, error: invokeError } = await db.functions.invoke('orbit-posted-to-spendable', {
        body: { action: 'promote', accountId: selected.account_id, amountMinor, externalReceiptRef: receipt.trim(), idempotencyKey: idempotencyKey.trim(), expectedVersion: Number(selected.bucket_version || 0) },
        headers: { 'x-orbit-idempotency-key': idempotencyKey.trim() }
      });
      if (invokeError) throw new Error(invokeError.message || 'Promotion request was rejected.');
      if (data?.promoted === false || data?.error) throw new Error(data.detail || data.error || 'Promotion was not confirmed.');
      setResult(data); setAmount(''); setReceipt(''); setIdempotencyKey(newKey());
      await load();
    } catch (e) { setError(e?.message || 'Promotion was not completed.'); }
    finally { setBusy(false); }
  }


  async function createPayment(event) {
    event.preventDefault(); setError(''); setPayResult(null);
    const numeric = Number(payAmount);
    const amountMinor = Math.round(numeric * 100);
    if (!selected) return setError('Choose the source ORBIT account.');
    if (!Number.isFinite(numeric) || numeric <= 0 || !Number.isSafeInteger(amountMinor) || Math.abs(numeric * 100 - amountMinor) > 0.000001) return setError('Enter a positive amount with no more than two decimal places.');
    if (!payRecipient.trim()) return setError('Enter the recipient phone number or numeric Telegram user ID.');
    if (payKey.trim().length < 16) return setError('The payment idempotency key must contain at least 16 characters.');
    setPayBusy(true);
    try {
      const { data, error: invokeError } = await db.functions.invoke('orbit-live-gateway', {
        body: { action: 'pay', accountId: selected.account_id, channel: payChannel, recipientRef: payRecipient.trim(), amountMinor, idempotencyKey: payKey.trim() }
      });
      if (invokeError) throw new Error(invokeError.message || 'Payment intent was rejected.');
      if (data?.error) throw new Error(data.detail || data.error);
      setPayResult(data);
      await load();
    } catch (e) { setError(e?.message || 'Payment intent could not be created.'); }
    finally { setPayBusy(false); }
  }

  async function cancelPayment() {
    if (!payKey.trim()) return;
    setPayBusy(true); setError('');
    try {
      const { data, error: invokeError } = await db.functions.invoke('orbit-live-gateway', {
        body: { action: 'cancel_payment', idempotencyKey: payKey.trim(), reason: 'owner_cancelled_from_wallet' }
      });
      if (invokeError) throw new Error(invokeError.message || 'Payment reservation could not be released.');
      if (data?.error) throw new Error(data.detail || data.error);
      setPayResult(data);
      await load();
    } catch (e) { setError(e?.message || 'Payment reservation could not be released.'); }
    finally { setPayBusy(false); }
  }

  if (!session?.user?.id) return <section className="card"><p>Sign in to access the settlement engine.</p></section>;
  return (
    <section className="orbit-asset-reserve orbit-spendable-console">
      <div className="orac-hero"><div><span className="orac-eyebrow">ORBIT UNIVERSAL SETTLEMENT</span><h2>Posted → Spendable</h2><p>Verified wallet-bucket promotion with journal matching, replay protection and version-controlled reconciliation.</p></div><div className="orac-mark"><ArrowRightLeft size={34}/><small>ULTRA CORE</small></div></div>
      <div className="orac-notice"><ShieldCheck size={20}/><div><b>Ledger-first release control</b><p>Only an existing posted journal credit to your active account can be promoted. This reclassifies eligible posted value; it does not create funds, verify a bank rail, or initiate an external payout.</p></div></div>
      <div className="orac-head"><div><span className="orac-eyebrow">LIVE RECONCILIATION</span><h3>Account bucket matrix</h3></div><button type="button" onClick={load} disabled={busy}><RefreshCw size={15} className={busy ? 'orac-spin' : ''}/> Refresh</button></div>
      {loadedAt && <p className="orac-footnote">Last synchronized: {new Date(loadedAt).toLocaleString()}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {busy && !accounts.length && <div className="card"><p>Loading authenticated ledger reconciliation…</p></div>}
      <div className="orac-stat-grid">
        <article className="card"><span className="orac-stat-label">ACTIVE ACCOUNTS</span><strong>{eligibleAccounts.length}</strong><small>Owned accounts eligible for review</small></article>
        {currencyTotals.map(t=><article className="card" key={t.currency}><span className="orac-stat-label">{t.currency} · POSTED REMAINING</span><strong>{money(t.posted,t.currency)}</strong><small>Unpromoted posted ledger amount</small></article>)}
        {currencyTotals.map(t=><article className="card" key={'spendable-'+t.currency}><span className="orac-stat-label">{t.currency} · SPENDABLE</span><strong>{money(t.spendable,t.currency)}</strong><small>Verified promoted allocation</small></article>)}
      </div>
      {accounts.length ? <div className="card" style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:620}}><thead><tr><th align="left">Account</th><th align="right">Posted remaining</th><th align="right">Spendable</th><th align="right">Reserved</th><th align="right">Available</th><th align="right">Version</th><th align="left">State</th></tr></thead><tbody>{accounts.map(a=><tr key={a.account_id} style={{borderTop:'1px solid var(--border, #526078)'}}><td style={{padding:'12px 8px'}}><b>{a.account_name || a.account_id.slice(0,8)+'…'}</b><small style={{display:'block'}}>{a.currency_code}</small></td><td align="right">{money(a.posted_settled_remaining_minor,a.currency_code)}</td><td align="right">{money(a.spendable_verified_minor,a.currency_code)}</td><td align="right">{money(a.reserved_spendable_minor,a.currency_code)}</td><td align="right">{money(a.available_spendable_minor ?? a.spendable_verified_minor,a.currency_code)}</td><td align="right">{a.bucket_version}</td><td>{a.account_status}</td></tr>)}</tbody></table></div> : <div className="card"><p>No bucket reconciliation rows are available yet. An account needs an existing posted ledger credit before it can be promoted.</p></div>}
      <div className="orac-head"><div><span className="orac-eyebrow">OWNER-AUTHENTICATED ACTION</span><h3>Promote posted value</h3></div><LockKeyhole size={21}/></div>
      <form className="card" onSubmit={promote} style={{display:'grid',gap:14}}>
        <label>Destination account<select value={accountId} onChange={e=>setAccountId(e.target.value)} required style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="">Select account</option>{eligibleAccounts.map(a=><option key={a.account_id} value={a.account_id}>{a.account_name || a.account_id} · {a.currency_code}</option>)}</select></label>
        <label>Amount ({selected?.currency_code || 'ETB'})<input inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <label>Exact posted receipt reference<input value={receipt} onChange={e=>setReceipt(e.target.value)} placeholder="Reference from an existing posted journal entry" required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <label>Idempotency key<input value={idempotencyKey} onChange={e=>setIdempotencyKey(e.target.value)} minLength={16} required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <button type="submit" disabled={busy || !selected || !amount || !receipt.trim()}>{busy ? 'Verifying ledger…' : 'Verify & promote to spendable'}</button>
        <small>Requests are bound to the current account version. Reusing a key with different details is rejected.</small>
      </form>
      <div className="orac-head"><div><span className="orac-eyebrow">SPENDABLE PAYMENT ENGINE</span><h3>Pay by phone or Telegram</h3></div><LockKeyhole size={21}/></div>
      <form className="card" onSubmit={createPayment} style={{display:'grid',gap:14}}>
        <label>Source ORBIT account<select value={accountId} onChange={e=>setAccountId(e.target.value)} required style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="">Select account</option>{eligibleAccounts.map(a=><option key={a.account_id} value={a.account_id}>{a.account_name || a.account_id} · {a.currency_code}</option>)}</select></label>
        <label>Recipient channel<select value={payChannel} onChange={e=>setPayChannel(e.target.value)} style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="PHONE">Phone (+251…)</option><option value="TELEGRAM">Telegram numeric user ID</option></select></label>
        <label>{payChannel === 'PHONE' ? 'Recipient phone' : 'Recipient Telegram user ID'}<input value={payRecipient} onChange={e=>setPayRecipient(e.target.value)} placeholder={payChannel === 'PHONE' ? '+2519…' : 'Numeric Telegram user ID'} required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <label>Amount ({selected?.currency_code || 'ETB'})<input inputMode="decimal" type="number" min="0.01" step="0.01" value={payAmount} onChange={e=>setPayAmount(e.target.value)} placeholder="0.00" required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <label>Idempotency key<input value={payKey} onChange={e=>setPayKey(e.target.value)} minLength={16} required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
        <button type="submit" disabled={payBusy || busy || !selected || !payAmount || !payRecipient.trim()}>{payBusy ? 'Creating payment intent…' : 'Reserve spendable for payment'}</button>
        <small>Requires the account’s verified phone and Telegram owner link. The recipient is validated by channel format. A successful request reserves spendable value but does not debit the ledger or transfer money externally.</small>
      </form>
      {payResult && <div className="orac-notice"><BadgeCheck size={20}/><div><b>Payment intent: {payResult.status || payResult.payment?.status || 'RESPONSE RECEIVED'}</b><p>{JSON.stringify(payResult)}</p><button type="button" onClick={cancelPayment} disabled={payBusy || (payResult.status !== 'DRY_RUN_HELD' && payResult.payment?.status !== 'DRY_RUN_HELD')}>Release held amount</button><small>External dispatch is not active; no external payment has occurred.</small></div></div>}
      {result && <div className="orac-notice"><BadgeCheck size={20}/><div><b>Promotion response received</b><p>{JSON.stringify(result)}</p><small>Review the refreshed reconciliation for the resulting spendable allocation.</small></div></div>}
      <div className="orac-warning"><Activity size={19}/><p><b>External settlement remains separate.</b> This console cannot turn an internal ORBIT credit into bank cash or Telebirr value. External settlement requires a funded, authorized provider route and independently verified provider confirmation.</p></div>
      <p className="orac-footnote">Authenticated Edge Function · Server-side journal matching · Atomic database promotion · No client-side balance writes.</p>
    </section>
  );
}
