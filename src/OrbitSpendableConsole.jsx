import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ArrowRightLeft, BadgeCheck, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const newKey = prefix => prefix + (globalThis.crypto?.randomUUID?.() || Date.now());
const money = (minor, currency = 'ETB') => new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(minor || 0) / 100);

export default function OrbitSpendableConsole({ session }) {
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState('');
  const [receipts, setReceipts] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedAt, setLoadedAt] = useState(null);
  const [payChannel, setPayChannel] = useState('PHONE');
  const [payRecipient, setPayRecipient] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payResult, setPayResult] = useState(null);
  const [payBusy, setPayBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const eligibleAccounts = useMemo(() => accounts.filter(a => String(a.account_status).toLowerCase() === 'active'), [accounts]);
  const postedAccounts = useMemo(() => eligibleAccounts.filter(a => Number(a.posted_settled_remaining_minor || 0) > 0), [eligibleAccounts]);
  const spendableAccounts = useMemo(() => eligibleAccounts.filter(a => Number(a.available_spendable_minor ?? a.spendable_verified_minor ?? 0) > 0), [eligibleAccounts]);
  const selected = useMemo(() => eligibleAccounts.find(a => a.account_id === accountId) || null, [eligibleAccounts, accountId]);
  const accountReceipts = useMemo(() => receipts.filter(r => r.account_id === accountId), [receipts, accountId]);
  const selectedReceipt = useMemo(() => accountReceipts.find(r => r.receipt_reference === receipt) || null, [accountReceipts, receipt]);
  const payAccount = useMemo(() => spendableAccounts.find(a => a.account_id === accountId) || spendableAccounts[0] || null, [spendableAccounts, accountId]);
  const totals = useMemo(() => [...new Set(accounts.map(a => a.currency_code))].map(currency => ({currency,posted:accounts.filter(a=>a.currency_code===currency).reduce((n,a)=>n+Number(a.posted_settled_remaining_minor||0),0),spendable:accounts.filter(a=>a.currency_code===currency).reduce((n,a)=>n+Number(a.spendable_verified_minor||0),0),available:accounts.filter(a=>a.currency_code===currency).reduce((n,a)=>n+Number(a.available_spendable_minor??a.spendable_verified_minor??0),0)})),[accounts]);

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setBusy(true); setError('');
    try {
      const { data, error: invokeError } = await db.functions.invoke('orbit-posted-to-spendable', { body: { action: 'inspect' } });
      if (invokeError) throw invokeError;
      if (!data || !Array.isArray(data.account_buckets)) throw new Error('The wallet returned an incomplete balance response. Please refresh or sign in again.');
      const receiptRows = Array.isArray(data.receipt_credits) ? data.receipt_credits : [];
      setAccounts(data.account_buckets);
      setReceipts(receiptRows);
      const nextAccountId = data.account_buckets.some(a => a.account_id === accountId && String(a.account_status).toLowerCase() === 'active')
        ? accountId
        : (data.account_buckets.find(a => a.currency_code === 'ORB' && Number(a.posted_settled_remaining_minor || 0)>0 && String(a.account_status).toLowerCase()==='active')?.account_id || data.account_buckets.find(a=>String(a.account_status).toLowerCase()==='active')?.account_id || '');
      setAccountId(nextAccountId);
      const nextReceiptRows = receiptRows.filter(r => r.account_id === nextAccountId && Number(r.remaining_credit_minor) > 0);
      setReceipt(current => nextReceiptRows.some(r => r.receipt_reference === current) ? current : (nextReceiptRows[0]?.receipt_reference || ''));
      setLoadedAt(new Date().toISOString());
    } catch (e) { setError(e?.message || 'Wallet balances could not be loaded. Please refresh or sign in again.'); }
    finally { setBusy(false); }
  }, [session?.user?.id, accountId]);
  useEffect(() => { load(); }, [load]);

  async function promote(event) {
    event.preventDefault(); setError(''); setResult(null);
    const numeric=Number(amount), amountMinor=Math.round(numeric*100);
    if(!selected) return setError('Choose an active wallet account.');
    if(!Number.isFinite(numeric)||numeric<=0||!Number.isSafeInteger(amountMinor)||Math.abs(numeric*100-amountMinor)>0.000001) return setError('Enter a valid positive amount with up to two decimal places.');
    if(!selectedReceipt) return setError('Select an eligible posted credit receipt for this wallet.');
    if(amountMinor>Number(selectedReceipt.remaining_credit_minor||0)) return setError('This amount is greater than the unpromoted credit on the selected receipt.');
    setBusy(true);
    try {
      const key=newKey('ORBIT-PROMOTE-');
      const {data,error:invokeError}=await db.functions.invoke('orbit-posted-to-spendable',{body:{action:'promote',accountId:selected.account_id,amountMinor,externalReceiptRef:selectedReceipt.receipt_reference,idempotencyKey:key,expectedVersion:Number(selected.bucket_version||0)},headers:{'x-orbit-idempotency-key':key}});
      if(invokeError) throw new Error(invokeError.message||'Promotion request was rejected.');
      if(data?.promoted===false||data?.error) throw new Error(data.detail||data.error||'Promotion was not confirmed.');
      setResult(data);setAmount('');setReceipt('');await load();
    } catch(e){setError(e?.message||'Promotion was not completed.');}
    finally{setBusy(false);}
  }

  async function createPayment(event) {
    event.preventDefault();setError('');setPayResult(null);
    const numeric=Number(payAmount),amountMinor=Math.round(numeric*100);
    if(!payAccount) return setError('There is no available spendable balance in an active account.');
    if(!Number.isFinite(numeric)||numeric<=0||!Number.isSafeInteger(amountMinor)||Math.abs(numeric*100-amountMinor)>0.000001) return setError('Enter a valid positive amount with up to two decimal places.');
    if(amountMinor>Number(payAccount.available_spendable_minor??payAccount.spendable_verified_minor??0)) return setError('The amount exceeds the available spendable balance.');
    if(!payRecipient.trim()) return setError('Enter the recipient details.');
    setPayBusy(true);
    try {
      const {data,error:invokeError}=await db.functions.invoke('orbit-live-gateway',{body:{action:'pay',accountId:payAccount.account_id,channel:payChannel,recipientRef:payRecipient.trim(),amountMinor,idempotencyKey:newKey('ORBIT-PAY-')}});
      if(invokeError) throw new Error(invokeError.message||'Payment request was rejected.');
      if(data?.error) throw new Error(data.detail||data.error);
      setPayResult(data);await load();
    }catch(e){setError(e?.message||'Payment request could not be created.');}
    finally{setPayBusy(false);}
  }

  if(!session?.user?.id) return <section className="card"><p>Sign in to access your ORBIT wallet.</p></section>;
  return <section className="orbit-asset-reserve orbit-spendable-console">
    <div className="orac-hero"><div><span className="orac-eyebrow">ORBIT WALLET</span><h2>Move to Spendable</h2><p>Choose your ORB wallet, enter an amount and confirm.</p></div><div className="orac-mark"><ArrowRightLeft size={34}/><small>WALLET</small></div></div>
    
    <div className="orac-head"><div><span className="orac-eyebrow">YOUR BALANCES</span><h3>Wallet overview</h3></div><button type="button" onClick={load} disabled={busy}><RefreshCw size={15} className={busy?'orac-spin':''}/> Refresh</button></div>
    {loadedAt&&<p className="orac-footnote">Updated {new Date(loadedAt).toLocaleString()}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    {busy&&!accounts.length&&<div className="card"><p>Loading your wallet…</p></div>}
    <div className="orac-stat-grid">{totals.map(t=><article className="card" key={t.currency}><span className="orac-stat-label">{t.currency} POSTED</span><strong>{money(t.posted,t.currency)}</strong><small>Not yet moved to spendable</small></article>)}{totals.map(t=><article className="card" key={'spendable-'+t.currency}><span className="orac-stat-label">{t.currency} SPENDABLE</span><strong>{money(t.spendable,t.currency)}</strong><small>Available {money(t.available,t.currency)}</small></article>)}</div>
    <div className="orac-head"><div><span className="orac-eyebrow">WALLET ACTION</span><h3>Move posted ORB</h3></div><LockKeyhole size={21}/></div>
    <form className="card" onSubmit={promote} style={{display:'grid',gap:12}}>
      <label>Choose ORB wallet<select value={accountId} onChange={e=>{const next=e.target.value;setAccountId(next);setAmount('');setReceipt(receipts.find(r=>r.account_id===next&&Number(r.remaining_credit_minor)>0)?.receipt_reference||'');}} required style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="">Choose account</option>{postedAccounts.map(a=><option key={a.account_id} value={a.account_id}>{a.currency_code} · {a.account_name||a.account_id.slice(0,8)} · Posted {money(a.posted_settled_remaining_minor,a.currency_code)}</option>)}</select></label>
      <label>Posted credit receipt<select value={receipt} onChange={e=>{setReceipt(e.target.value);setAmount('');}} required disabled={!accountReceipts.length} style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="">Choose an eligible posted receipt</option>{accountReceipts.map(r=><option key={r.receipt_reference} value={r.receipt_reference}>{r.receipt_reference} · Remaining {money(r.remaining_credit_minor,selected?.currency_code||'ORB')}</option>)}</select></label>
      {selectedReceipt&&<p className="orac-footnote">Eligible credit on this receipt: {money(selectedReceipt.remaining_credit_minor,selected?.currency_code||'ORB')}</p>}
      <label>Amount to move ({selected?.currency_code||'ORB'})<input inputMode="decimal" type="number" min="0.01" step="0.01" max={selectedReceipt?Number(selectedReceipt.remaining_credit_minor)/100:undefined} value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount" required disabled={!selectedReceipt} style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
      <button type="submit" disabled={busy||!selected||!selectedReceipt||!amount}>{busy?'Checking wallet…':'Confirm move'}</button>
    </form>
    {result&&<div className="orac-notice"><BadgeCheck size={20}/><div><b>Wallet update confirmed</b><p>{result.amount_minor?money(result.amount_minor,selected?.currency_code):'Promotion completed'}</p></div></div>}
    <div className="orac-head"><div><span className="orac-eyebrow">SEND</span><h3>Pay by phone or Telegram</h3></div><LockKeyhole size={21}/></div>
    {spendableAccounts.length===0?<div className="card"><b>No spendable balance available yet</b><p>Once an eligible posted amount has been promoted, you can start a payment here. No payment will be attempted from a zero-balance account.</p></div>:<form className="card" onSubmit={createPayment} style={{display:'grid',gap:12}}>
      <p>Using {payAccount.currency_code} spendable balance · Available {money(payAccount.available_spendable_minor??payAccount.spendable_verified_minor,payAccount.currency_code)}</p>
      <label>Send to<select value={payChannel} onChange={e=>setPayChannel(e.target.value)} style={{display:'block',width:'100%',padding:12,marginTop:6}}><option value="PHONE">Phone number</option><option value="TELEGRAM">Telegram user ID</option></select></label>
      <label>{payChannel==='PHONE'?'Recipient phone number':'Recipient Telegram numeric user ID'}<input value={payRecipient} onChange={e=>setPayRecipient(e.target.value)} placeholder={payChannel==='PHONE'?'+251…':'Telegram numeric ID'} required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
      <label>Amount ({payAccount.currency_code})<input inputMode="decimal" type="number" min="0.01" step="0.01" value={payAmount} onChange={e=>setPayAmount(e.target.value)} placeholder="Enter amount" required style={{display:'block',width:'100%',padding:12,marginTop:6}}/></label>
      <button type="submit" disabled={payBusy||busy||!payAmount||!payRecipient.trim()}>{payBusy?'Preparing…':'Continue'}</button>
      <small>A payment request is a reservation only. External transfer is not available until a verified payment provider is connected.</small>
    </form>}
    {payResult&&<div className="orac-notice"><BadgeCheck size={20}/><div><b>Payment request status: {payResult.status||payResult.payment?.status||'Received'}</b><p>This response does not confirm an external transfer.</p></div></div>}
    <details style={{marginTop:18}}><summary>Advanced ledger details</summary><div className="card" style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:520}}><thead><tr><th align="left">Account</th><th align="right">Posted</th><th align="right">Spendable</th><th align="right">Reserved</th><th align="left">Status</th></tr></thead><tbody>{accounts.map(a=><tr key={a.account_id}><td>{a.account_name||a.account_id.slice(0,8)} · {a.currency_code}</td><td align="right">{money(a.posted_settled_remaining_minor,a.currency_code)}</td><td align="right">{money(a.spendable_verified_minor,a.currency_code)}</td><td align="right">{money(a.reserved_spendable_minor,a.currency_code)}</td><td>{a.account_status}</td></tr>)}</tbody></table></div></details>
    <p className="orac-footnote">Your wallet is protected by authenticated sessions, receipt matching and duplicate-request protection.</p>
  </section>;
}
