import React,{useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {parseMinorUnits} from './money.js';
import OrbitReceipt from './OrbitReceipt.jsx';
import {ArrowLeftRight,RefreshCw,ShieldCheck,ReceiptText} from 'lucide-react';

const db=createClient(import.meta.env.VITE_SUPABASE_URL||'https://yreldfrbqpocgymszoif.supabase.co',import.meta.env.VITE_SUPABASE_ANON_KEY||'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const balanceMinor=a=>BigInt(a.total_credits_minor||0)-BigInt(a.total_debits_minor||0);
const money=n=>{const v=BigInt(n||0);return (v/100n).toLocaleString()+'.'+(v%100n).toString().padStart(2,'0');};
const parseMinor=s=>{try{return parseMinorUnits(String(s||''),2);}catch{return null;}};

export default function OrbitEtbTransfers(){
 const [session,setSession]=useState(null),[accounts,setAccounts]=useState([]),[sender,setSender]=useState(''),[recipient,setRecipient]=useState(''),[amount,setAmount]=useState(''),[memo,setMemo]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[history,setHistory]=useState([]),[receipt,setReceipt]=useState(null);
 const load=useCallback(async()=>{
  if(!session?.user?.id)return;
  setLoading(true);setError('');
  try{
   const [accountResult,activityResult]=await Promise.all([
    db.from('orbit_account_balances').select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor').eq('owner_id',session.user.id).eq('currency_code','ETB').eq('status','active').order('name'),
    db.rpc('orbit_get_my_etb_transfer_activity')
   ]);
   if(accountResult.error)throw accountResult.error;
   if(activityResult.error)throw activityResult.error;
   const eligible=(accountResult.data||[]).filter(a=>a.account_type==='personal'&&a.account_class==='liability'&&a.normal_balance==='credit');
   setAccounts(eligible);
   if(!eligible.some(a=>a.account_id===sender))setSender(eligible[0]?.account_id||'');
   setHistory(activityResult.data||[]);
  }catch(e){setError(e.message||'Could not load ETB wallet activity.');}
  finally{setLoading(false);}
 },[session?.user?.id,sender]);
 useEffect(()=>{db.auth.getSession().then(({data})=>setSession(data?.session||null));const {data:{subscription}}=db.auth.onAuthStateChange((_e,s)=>setSession(s||null));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{load();},[load]);

 function openActivityReceipt(row){
  const value=money(row.amount_minor)+' ETB';
  const sent=row.direction==='sent';
  setReceipt({
   receiptNo:row.reference,reference:row.reference,type:sent?'Internal ETB member payment':'Internal ETB payment received',
   currency:'ETB',amount:value,description:row.description||'ORBIT internal ETB wallet transfer',status:'POSTED',
   timestamp:row.created_at,
   lines:sent?[
    {account:'From: '+(row.my_account_name||'Your ETB Wallet'),side:'Debit',amount:value},
    {account:'To: '+(row.counterparty_name||'ORBIT member wallet'),side:'Credit',amount:value}
   ]:[
    {account:'From: '+(row.counterparty_name||'ORBIT member wallet'),side:'Debit',amount:value},
    {account:'To: '+(row.my_account_name||'Your ETB Wallet'),side:'Credit',amount:value}
   ]
  });
 }

 async function submit(e){
  e.preventDefault();setError('');setNotice('');setReceipt(null);
  const minor=parseMinor(amount);
  if(!sender)return setError('Choose an active ETB sending account.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipient.trim()))return setError('Enter the recipient’s ORBIT ETB account UUID.');
  if(minor===null||minor<=0n)return setError('Enter a positive ETB amount with up to two decimal places.');
  if(recipient.trim().toLowerCase()===sender.toLowerCase())return setError('Choose a different recipient account.');
  setBusy(true);
  try{
   const ref=crypto.randomUUID();
   const {data:id,error}=await db.rpc('orbit_transfer_etb',{p_sender_account_id:sender,p_recipient_account_id:recipient.trim(),p_amount_minor:minor.toString(),p_reference:ref,p_memo:memo.trim()});
   if(error)throw error;
   if(!id)throw new Error('Transfer service returned no journal entry ID. Verify activity before retrying.');
   const [{data:entry,error:entryError},{data:lines,error:linesError}]=await Promise.all([
    db.from('orbit_journal_entries').select('id,reference,status,currency_code,posted_at,created_at').eq('id',id).single(),
    db.from('orbit_ledger_lines').select('debit_minor,credit_minor').eq('entry_id',id)
   ]);
   if(entryError)throw entryError;if(linesError)throw linesError;
   const debits=(lines||[]).reduce((s,x)=>s+BigInt(x.debit_minor||0),0n);
   const credits=(lines||[]).reduce((s,x)=>s+BigInt(x.credit_minor||0),0n);
   if(entry.status!=='posted'||entry.currency_code!=='ETB'||lines?.length!==2||debits!==minor||credits!==minor)throw new Error('Transfer failed posted-status or balanced-ledger verification. Refresh before retrying.');
   setNotice('ETB transfer verified and posted. Reference: '+entry.reference);
   setAmount('');setRecipient('');setMemo('');
   const {data:activity,error:activityError}=await db.rpc('orbit_get_my_etb_transfer_activity');
   if(!activityError){
    const row=(activity||[]).find(x=>x.entry_id===id);
    if(row)openActivityReceipt(row);
   }
   await load();
  }catch(e){setError(e.message||'ETB transfer failed.');}
  finally{setBusy(false);}
 }
 const selected=accounts.find(a=>a.account_id===sender);
 if(!session)return <section className="orbit-ledger"><div className="card"><h2>ETB payments</h2><p>Sign in to access ETB payments.</p></div></section>;
 return <section className="orbit-ledger">
  <div className="future-hero"><div><span className="future-kicker">ORBIT · PRIMARY DENOMINATION</span><h2>Send Ethiopian birr</h2><p>Move existing posted ETB balances between active ORBIT member accounts. Every successful transfer creates a balanced ETB journal entry.</p></div><ArrowLeftRight size={34}/></div>
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
  {receipt&&<OrbitReceipt receipt={receipt}/>}
  <form className="card" onSubmit={submit}>
   <h3>New ETB transfer</h3><label>Your sending account</label>
   <select required value={sender} onChange={e=>setSender(e.target.value)}><option value="">Choose ETB wallet</option>{accounts.map(a=><option key={a.account_id} value={a.account_id}>{a.name} · {money(balanceMinor(a))} ETB</option>)}</select>
   {selected&&<p className="muted">Posted available balance: <b>{money(balanceMinor(selected))} ETB</b></p>}
   <label>Recipient ORBIT ETB account UUID</label><input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="Paste recipient account ID" required/>
   <label>Amount (ETB)</label><input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" required/>
   <label>Payment note (optional)</label><input value={memo} onChange={e=>setMemo(e.target.value)} maxLength={500}/>
   <button className="primary" disabled={busy||loading||!accounts.length}>{busy?'Posting ETB transfer…':'Send ETB'}</button>
   {!loading&&!accounts.length&&<p className="muted">No active personal ETB wallet is available. Create an ETB account or receive verified ETB settlement first.</p>}
  </form>
  <div className="card orbit-ledger-list">
   <div className="oc-panel-head"><h3>ETB wallet activity</h3><button type="button" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
   {loading?<p>Loading activity…</p>:history.length?history.map(x=><article key={x.entry_id}>
    <b>{x.reference}</b><span>{x.direction==='sent'?'Sent to ':'Received from '}{x.counterparty_name||'ORBIT wallet'} · {money(x.amount_minor)} ETB</span>
    <small>{new Date(x.created_at).toLocaleString()} · POSTED</small>
    <button type="button" onClick={()=>openActivityReceipt(x)}><ReceiptText size={15}/> View receipt</button>
   </article>):<p className="muted">No ETB wallet transfers recorded yet.</p>}
  </div>
  <p className="muted"><ShieldCheck size={15}/> Transfers can move only posted ETB balances already present in the ledger. Every displayed transfer is sourced from posted journal entries and participant-owned wallet accounts. Never share your password or banking PIN.</p>
 </section>;
}
