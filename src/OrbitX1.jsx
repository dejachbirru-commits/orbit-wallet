import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { KeyRound, ShieldCheck, Copy, ArrowRight, RefreshCw, CircleCheck, AlertTriangle } from 'lucide-react';

const supabase = createClient(
 import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
 import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
 { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const minorToEtb = value => {
 const n = BigInt(value || 0), abs = n < 0n ? -n : n;
 return (n < 0n ? '-' : '') + (abs / 100n).toLocaleString() + '.' + (abs % 100n).toString().padStart(2,'0');
};

export default function OrbitX1() {
 const [session,setSession]=useState(null),[accounts,setAccounts]=useState([]),[sourceAccountId,setSourceAccountId]=useState('');
 const [amount,setAmount]=useState(''),[recipientAccountId,setRecipientAccountId]=useState(''),[recipientNote,setRecipientNote]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [envelope,setEnvelope]=useState(''),[result,setResult]=useState(null),[error,setError]=useState(''),[copied,setCopied]=useState(false);

 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try {
   const {data:auth,error:authError}=await supabase.auth.getSession(); if(authError)throw authError;
   const active=auth.session; setSession(active);
   if(!active){setAccounts([]);return;}
   const {data,error:queryError}=await supabase.from('orbit_account_balances')
    .select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor')
    .eq('owner_id',active.user.id).eq('currency_code','ETB').eq('status','active').order('name');
   if(queryError)throw queryError;
   const eligible=(data||[]).filter(a=>a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
   setAccounts(eligible);
   setSourceAccountId(current=>eligible.some(a=>a.account_id===current)?current:(eligible[0]?.account_id||''));
  } catch(e){setError(e.message||'Could not load your ETB wallet.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{load();const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next||null));return()=>subscription.unsubscribe();},[load]);

 const selected=useMemo(()=>accounts.find(a=>a.account_id===sourceAccountId),[accounts,sourceAccountId]);
 const balance=selected?BigInt(selected.total_credits_minor||0)-BigInt(selected.total_debits_minor||0):0n;
 const amountMinor=useMemo(()=>{
  const m=/^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(amount.trim()); if(!m)return null;
  return BigInt(m[1])*100n+BigInt((m[2]||'').padEnd(2,'0')||'0');
 },[amount]);
 const validRecipient=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipientAccountId.trim());
 async function call(body){
  const {data:auth,error:authError}=await supabase.auth.getSession();if(authError)throw authError;if(!auth.session)throw new Error('Sign in to use ORBIT-X1.');
  const {data,error:invokeError}=await supabase.functions.invoke('orbit-x1-enabler',{body});if(invokeError)throw invokeError;if(data?.error)throw new Error(data.error);return data;
 }
 async function createCode(){
  setBusy(true);setError('');setResult(null);setEnvelope('');
  try{
   if(!sourceAccountId)throw new Error('No active personal ETB sending wallet is available.');
   if(!validRecipient)throw new Error('Paste the recipient’s ORBIT ETB wallet UUID.');
   if(recipientAccountId.trim().toLowerCase()===sourceAccountId.toLowerCase())throw new Error('Choose a different recipient wallet.');
   if(amountMinor===null||amountMinor<=0n||amountMinor>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Enter a valid ETB amount.');
   if(amountMinor>balance)throw new Error('Insufficient posted ETB balance in the selected wallet.');
   if(!confirmed)throw new Error('Confirm the amount and recipient before signing.');
   const idempotencyKey=crypto.randomUUID();
   const {data:quoteData,error:quoteError}=await supabase.functions.invoke('orbit-transfer-quote',{body:{sourceAccountId,recipientAccountId:recipientAccountId.trim(),amountMinor:Number(amountMinor),idempotencyKey}});
   if(quoteError)throw quoteError;if(quoteData?.error)throw new Error(quoteData.error);
   const q=quoteData?.quote;if(!q?.id||!q?.fingerprint||!q?.recipientFingerprint)throw new Error('The server did not return a complete trusted quote.');
   const d=await call({action:'create',scope:'transfer_intent',currency:'ETB',amountMinor:Number(amountMinor),sourceAccountId,quoteId:q.id,quoteFingerprint:q.fingerprint,idempotencyKey,recipientFingerprint:q.recipientFingerprint,recipientReference:recipientNote.trim()||null,senderConfirmed:true});
   setEnvelope(d.envelope||'');setResult({...d,quote:q});setCopied(false);
  }catch(e){setError(e.message||'Could not create signed authorization.');}finally{setBusy(false);}
 }
 async function verifyCode(){
  setBusy(true);setError('');
  try{const verified=await call({action:'verify',envelope:envelope.trim()});setResult(verified);}
  catch(e){setError(e.message||'Verification failed.');}finally{setBusy(false);}
 }
 async function executeTransfer(){
  setBusy(true);setError('');
  try{
   if(!result?.valid||!result?.authorizationRecordId)throw new Error('Verify the signed authorization before execution.');
   const {data,error:invokeError}=await supabase.functions.invoke('orbit-self-authorizer',{body:{authorizationRecordId:result.authorizationRecordId}});
   if(invokeError)throw invokeError;if(data?.error)throw new Error(data.error);
   setResult({...result,execution:data});
   await load();
  }catch(e){setError(e.message||'Transfer execution failed.');}finally{setBusy(false);}
 }
 async function copyCode(){try{await navigator.clipboard.writeText(envelope);setCopied(true);}catch{setError('Clipboard unavailable. Select and copy the code manually.');}}

 if(!session&&!loading)return <section className="orbit-ledger"><div className="card"><h2>ORBIT-X1</h2><p>Sign in to use your wallet.</p></div></section>;
 return <section className="orbit-ledger ox1-simple">
  <header className="ox1-heading"><div><span>ORBIT SECURE TRANSFERS</span><h2>Send ETB</h2><p>One clear flow: choose wallet, enter recipient, review and send.</p></div><KeyRound size={30}/></header>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="ox1-card">
   <div className="ox1-card-title"><span className="ox1-step">1</span><div><h3>Choose your wallet</h3><p>Your active ETB wallet is loaded automatically.</p></div><button type="button" className="ox1-refresh" onClick={load} disabled={loading||busy} aria-label="Refresh wallets"><RefreshCw size={17}/></button></div>
   {loading?<p className="ox1-muted">Loading your wallets…</p>:accounts.length?<><label htmlFor="ox1-sender">Sending from</label><select id="ox1-sender" value={sourceAccountId} onChange={e=>{setSourceAccountId(e.target.value);setConfirmed(false);setResult(null);}}>{accounts.map(a=><option key={a.account_id} value={a.account_id}>{a.name}</option>)}</select><div className="ox1-balance"><span>Available posted balance</span><strong>ETB {minorToEtb(balance)}</strong></div></>:<div className="ox1-empty">No active personal ETB wallet found. Your wallet currently has no selectable ETB sending account.</div>}
  </div>
  <div className="ox1-card">
   <div className="ox1-card-title"><span className="ox1-step">2</span><div><h3>Who are you sending to?</h3><p>Enter the recipient’s ORBIT ETB wallet ID.</p></div></div>
   <label htmlFor="ox1-recipient">Recipient wallet ID</label><input id="ox1-recipient" value={recipientAccountId} onChange={e=>{setRecipientAccountId(e.target.value.trim());setConfirmed(false);setResult(null);}} placeholder="Paste recipient wallet UUID" autoCapitalize="none" autoCorrect="off"/>
   <label htmlFor="ox1-amount">Amount (ETB)</label><input id="ox1-amount" inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false);setResult(null);}} placeholder="0.00"/>
   <label htmlFor="ox1-note">Payment note (optional)</label><input id="ox1-note" value={recipientNote} onChange={e=>setRecipientNote(e.target.value)} placeholder="What is this payment for?"/>
   {validRecipient&&amountMinor>0n&&<div className="ox1-review"><span>Transfer review</span><strong>ETB {minorToEtb(amountMinor)}</strong><small>To: {recipientAccountId.slice(0,8)}…{recipientAccountId.slice(-6)}</small></div>}
   <label className="ox1-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm this recipient and amount.</label>
   <button className="ox1-primary" type="button" onClick={createCode} disabled={busy||loading||!sourceAccountId||!validRecipient||!amountMinor||amountMinor<=0n||amountMinor>balance||!confirmed}> {busy?'Working…':'Continue securely'} <ArrowRight size={17}/></button>
   {accounts.length>0&&balance===0n&&<p className="ox1-muted">This wallet has ETB 0.00 available. An ETB transfer cannot post until posted ETB funds are available.</p>}
  </div>
  {(envelope||result)&&<div className="ox1-card">
   <div className="ox1-card-title"><span className="ox1-step">3</span><div><h3>Authorize and send</h3><p>Review the signed authorization before execution.</p></div></div>
   <label htmlFor="ox1-envelope">Signed authorization code</label><textarea id="ox1-envelope" rows={4} value={envelope} onChange={e=>setEnvelope(e.target.value)} placeholder="Your signed code will appear here."/>
   <div className="ox1-buttons"><button type="button" onClick={verifyCode} disabled={busy||!envelope.trim()}>Verify code</button><button type="button" onClick={copyCode} disabled={!envelope}><Copy size={15}/>{copied?'Copied':'Copy code'}</button></div>
   {result&&<div className="ox1-result">{result.valid?<><b><CircleCheck size={17}/> Authorization verified</b><p>Signature check: passed. Replay protection: {result.replayProtected?'passed':'not confirmed'}.</p></>:<p>{result.note||'Authorization response received.'}</p>}{result.quote&&<p>Server quote fee: ETB {minorToEtb(result.quote.feeMinor||0)}</p>}{result.valid&&result.authorizationRecordId&&!result.execution&&<button className="ox1-primary" type="button" onClick={executeTransfer} disabled={busy}>{busy?'Executing…':'Execute ETB transfer'}</button>}{result.execution&&<p><b>Ledger result:</b> {result.execution.ledgerEntry?.status||'execution response received'}. {result.execution.ledgerPosted?'Posted ledger entry verified.':'Check the returned transaction status before treating this as complete.'}</p>}</div>}
  </div>}
  <p className="ox1-footnote"><ShieldCheck size={16}/> Transfers use only existing posted ETB wallet balances. A signed code is authorization, not proof of payment; success requires a verified posted ledger entry.</p>
 </section>;
}
