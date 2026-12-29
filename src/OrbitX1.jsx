import React, { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { KeyRound, ShieldCheck, Copy, AlertTriangle } from 'lucide-react';
const supabase = createClient(import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co', import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX');
export default function OrbitX1() {
 const [amount,setAmount]=useState('100'), [recipient,setRecipient]=useState(''), [envelope,setEnvelope]=useState(''), [result,setResult]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');
 async function call(body) {
  const {data:s,error:e}=await supabase.auth.getSession(); if(e) throw e; if(!s.session) throw new Error('Sign in to use ORBIT-X1.');
  const {data,error:invokeError}=await supabase.functions.invoke('orbit-x1-enabler',{body}); if(invokeError) throw invokeError; if(data?.error) throw new Error(data.error); return data;
 }
 async function createCode() {
  setBusy(true);setError('');setResult(null);
  try { const n=Number(amount); if(!Number.isFinite(n)||n<=0||Math.round(n*100)!==n*100) throw new Error('Enter a positive ETB amount with up to two decimal places.');
   const d=await call({action:'create',scope:'transfer_intent',currency:'ETB',amountMinor:Math.round(n*100),recipientReference:recipient.trim()||null}); setEnvelope(d.envelope||'');setResult(d);
  } catch(e){setError(e.message||'Code generation failed.');} finally{setBusy(false);}
 }
 async function verifyCode() {
  setBusy(true);setError('');setResult(null);
  try{setResult(await call({action:'verify',envelope:envelope.trim()}));}catch(e){setError(e.message||'Verification failed.');}finally{setBusy(false);}
 }
 return <section className="orbit-ledger">
  <div className="future-hero"><div><span className="future-kicker">ORBIT NATIVE PROTOCOL · VERSION 1</span><h2>ORBIT-X1 Enabler</h2><p>Generate and verify signed ETB transfer-intent codes.</p></div><KeyRound size={34}/></div>
  <div className="card"><h3><ShieldCheck size={18}/> Generate signed code</h3><label>Amount (ETB)</label><input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/><label>Recipient reference (optional)</label><input value={recipient} onChange={e=>setRecipient(e.target.value)} maxLength={160} placeholder="ORBIT account or recipient reference"/><button type="button" onClick={createCode} disabled={busy}>Generate ORBIT-X1 code</button></div>
  <div className="card"><h3>Signed authorization envelope</h3><textarea rows={5} value={envelope} onChange={e=>setEnvelope(e.target.value)} placeholder="Generated code appears here; paste a code to verify it."/><button type="button" onClick={verifyCode} disabled={busy||!envelope.trim()}>Verify code</button><button type="button" onClick={()=>navigator.clipboard?.writeText(envelope)} disabled={!envelope}> <Copy size={16}/> Copy code</button></div>
  {error&&<p className="error" role="alert">{error}</p>}
  {result&&<div className="card"><h3>{result.valid?'Signature verified':result.verification==='signature_generated'?'Signed code generated':'Protocol response'}</h3>{result.payload&&<p>Amount: {(result.payload.amountMinor/100).toFixed(2)} ETB · Expires: {new Date(result.payload.expiresAt*1000).toLocaleString()}</p>}{result.valid&&<p>Replay protection: {result.replayProtected?'Passed':'Not confirmed'}</p>}<p>{result.note}</p></div>}
  <p className="notice"><AlertTriangle size={17}/> Test authorization only. It does not debit an account, create ETB, or submit an external payout. A successfully verified code cannot be reused.</p>
 </section>;
}