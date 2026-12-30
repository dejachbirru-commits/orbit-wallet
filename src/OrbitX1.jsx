import React, { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { KeyRound, ShieldCheck, Copy, AlertTriangle } from 'lucide-react';
const supabase = createClient(import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co', import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX');
export default function OrbitX1() {
 const [amount,setAmount]=useState('100'), [sourceAccountId,setSourceAccountId]=useState(''), [recipientAccountId,setRecipientAccountId]=useState(''), [recipient,setRecipient]=useState(''), [confirmed,setConfirmed]=useState(false), [envelope,setEnvelope]=useState(''), [result,setResult]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState(''), [copied,setCopied]=useState(false);
 async function call(body) {
  const {data:s,error:e}=await supabase.auth.getSession(); if(e) throw e; if(!s.session) throw new Error('Sign in to use ORBIT-X1.');
  const {data,error:invokeError}=await supabase.functions.invoke('orbit-x1-enabler',{body}); if(invokeError) throw invokeError; if(data?.error) throw new Error(data.error); return data;
 }
 async function createCode() {
  setBusy(true);setError('');setResult(null);
  try { const raw=amount.trim(); const match=/^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(raw); if(!match) throw new Error('Enter a positive ETB amount with up to two decimal places.'); const minor=BigInt(match[1])*100n+BigInt((match[2]||'').padEnd(2,'0')||'0'); if(minor<=0n||minor>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Amount is outside the supported range.');
   if(!confirmed) throw new Error('Confirm the exact transfer intent before signing.');
   if(!sourceAccountId.trim()||!recipientAccountId.trim()) throw new Error('Enter both ORBIT ETB account IDs.');
   const idempotencyKey=crypto.randomUUID();
   const {data:quoteData,error:quoteError}=await supabase.functions.invoke('orbit-transfer-quote',{body:{sourceAccountId:sourceAccountId.trim(),recipientAccountId:recipientAccountId.trim(),amountMinor:Number(minor),idempotencyKey}});
   if(quoteError) throw quoteError;
   if(quoteData?.error) throw new Error(quoteData.error);
   const q=quoteData?.quote;
   if(!q?.id||!q?.fingerprint||!q?.recipientFingerprint) throw new Error('Server did not return a complete trusted quote.');
   const d=await call({action:'create',scope:'transfer_intent',currency:'ETB',amountMinor:Number(minor),sourceAccountId:sourceAccountId.trim(),quoteId:q.id,quoteFingerprint:q.fingerprint,idempotencyKey,recipientFingerprint:q.recipientFingerprint,recipientReference:recipient.trim()||null,senderConfirmed:true});
   setEnvelope(d.envelope||'');setResult({...d,quote:q});setCopied(false);
  } catch(e){setError(e.message||'Code generation failed.');} finally{setBusy(false);}
 }
 async function copyCode() { try { await navigator.clipboard.writeText(envelope); setCopied(true); setError(''); } catch { setError('Clipboard access was unavailable. Select and copy the code manually.'); } }
 async function executeTransfer() {
  setBusy(true);setError('');
  try {
   if(!result?.valid||!result?.authorizationRecordId) throw new Error('Verify the signed transfer authorization first.');
   const {data,error:invokeError}=await supabase.functions.invoke('orbit-self-authorizer',{body:{authorizationRecordId:result.authorizationRecordId}});
   if(invokeError) throw invokeError;
   if(data?.error) throw new Error(data.error);
   setResult({...result,execution:data});
  } catch(e){setError(e.message||'Transfer execution failed.');} finally{setBusy(false);}
 }
 async function verifyCode() {
  setBusy(true);setError('');setResult(null);
  try{setResult(await call({action:'verify',envelope:envelope.trim()}));}catch(e){setError(e.message||'Verification failed.');}finally{setBusy(false);}
 }
 return <section className="orbit-ledger">
  <div className="future-hero"><div><span className="future-kicker">ORBIT NATIVE PROTOCOL · VERSION 1</span><h2>ORBIT-X1 Enabler</h2><p>Generate and verify signed ETB transfer-intent codes.</p></div><KeyRound size={34}/></div>
  <div className="card"><h3><ShieldCheck size={18}/> Generate signed code</h3><label>Amount (ETB)</label><input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/><label>Sender ETB account ID</label><input value={sourceAccountId} onChange={e=>setSourceAccountId(e.target.value)} placeholder="Your active ORBIT ETB account UUID"/><label>Recipient ETB account ID</label><input value={recipientAccountId} onChange={e=>setRecipientAccountId(e.target.value)} placeholder="Recipient's active ORBIT ETB account UUID"/><label>Recipient reference (optional)</label><input value={recipient} onChange={e=>setRecipient(e.target.value)} maxLength={160} placeholder="Payment description"/><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm this exact recipient and amount.</label><button type="button" onClick={createCode} disabled={busy||!confirmed}>Get server quote and sign ORBIT-X1</button></div>
  <div className="card"><h3>Signed authorization envelope</h3><textarea rows={5} value={envelope} onChange={e=>setEnvelope(e.target.value)} placeholder="Generated code appears here; paste a code to verify it."/><button type="button" onClick={verifyCode} disabled={busy||!envelope.trim()}>Verify code</button><button type="button" onClick={copyCode} disabled={!envelope}> <Copy size={16}/> {copied?'Copied':'Copy code'}</button></div>
  {error&&<p className="error" role="alert">{error}</p>}
  {result&&<div className="card"><h3>{result.valid?'Signature verified':result.verification==='signature_generated'?'Signed code generated':'Protocol response'}</h3>{result.payload&&<p>Amount: {(result.payload.amountMinor/100).toFixed(2)} ETB · Expires: {new Date(result.payload.expiresAt*1000).toLocaleString()}</p>}{result.quote&&<p>Server quote: {result.quote.id} · Fee: {(Number(result.quote.feeMinor)/100).toFixed(2)} ETB · Quote expiry: {new Date(result.quote.expiresAt).toLocaleString()}</p>}{result.valid&&<p>Replay protection: {result.replayProtected?'Passed':'Not confirmed'}</p>}{result.valid&&result.authorizationRecordId&&!result.execution&&<button type="button" onClick={executeTransfer} disabled={busy}>Execute authorized ETB transfer</button>}{result.execution&&<p>Ledger status: {result.execution.ledgerEntry?.status||'posted'} · Entry: {result.execution.ledgerEntry?.id||result.execution.ledgerEntryId}</p>}<p>{result.execution ? (result.execution.ledgerPosted ? 'Internal ETB ledger posting independently re-read and verified. This is not an external bank settlement.' : 'Execution result received.') : result.note}</p></div>}
  <p className="notice"><AlertTriangle size={17}/> Signed owner authorization is required. Eligible internal ETB transfers post only against existing available ledger balances; external bank settlement is not implied. A successfully verified code cannot be reused.</p>
 </section>;
}