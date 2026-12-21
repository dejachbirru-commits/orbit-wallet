import {validateGlobalTransferAmount} from './globalTransferValidation.js';
import React,{useState}from'react';
import{Globe2,ShieldCheck,ArrowUpRight,LockKeyhole,Info,Wallet,Building2}from'lucide-react';

const NETWORKS=[
 {id:'telebirr',name:'Telebirr',kind:'Mobile money'},
 {id:'mpesa',name:'M-PESA',kind:'Mobile money'},
 {id:'bank_partner',name:'Partner bank',kind:'Bank account'},
 {id:'licensed_issuer',name:'Other licensed wallet',kind:'Partner wallet'},
 {id:'thunes',name:'International payout partner',kind:'Bank / wallet / cash pickup'}
];
const METHODS=[['mobile_wallet','Mobile wallet'],['partner_wallet','Digital wallet'],['bank_account','Bank account'],['cash_pickup','Cash pickup']];
const ACCOUNT_CLASSES=[['personal','Personal'],['business','Business'],['merchant','Merchant'],['organization','Organization']];
const ACCOUNT_TYPES=[['wallet','Digital wallet'],['mobile_money','Mobile money'],['checking','Checking account'],['savings','Savings account'],['current','Current account'],['cash_pickup','Cash pickup']];
export default function PhonePayments(){
 const[sourceCountry,setSourceCountry]=useState('ET');
 const[sourceType,setSourceType]=useState('wallet');
 const[sourceOwner,setSourceOwner]=useState('');
 const[sourceName,setSourceName]=useState('');
 const[sourceAddress,setSourceAddress]=useState('');
 const[sourceInstitution,setSourceInstitution]=useState('');
 const[sourceReference,setSourceReference]=useState('');
 const[sourceClass,setSourceClass]=useState('personal');
 const[sourceCurrency,setSourceCurrency]=useState('ETB');
 const[country,setCountry]=useState('ET');
 const[currency,setCurrency]=useState('ETB');
 const[method,setMethod]=useState('mobile_wallet');
 const[accountType,setAccountType]=useState('mobile_money');
 const[network,setNetwork]=useState('telebirr');
 const[recipientName,setRecipientName]=useState('');
 const[recipientAddress,setRecipientAddress]=useState('');
 const[recipientInstitution,setRecipientInstitution]=useState('');
 const[recipientClass,setRecipientClass]=useState('personal');
 const[recipient,setRecipient]=useState('');
 const[amount,setAmount]=useState('');
 const[notice,setNotice]=useState('');
 const[error,setError]=useState('');
 const selected=NETWORKS.find(x=>x.id===network);
 function checkRoute(){
  setError('');setNotice('');
  if(!/^[A-Z]{2}$/.test(sourceCountry.trim().toUpperCase())||!/^[A-Z]{2}$/.test(country.trim().toUpperCase()))return setError('Enter valid two-letter source and destination country codes, such as ET, KE, GB or US.');
  if(!/^[A-Z]{3}$/.test(sourceCurrency.trim().toUpperCase())||!/^[A-Z]{3}$/.test(currency.trim().toUpperCase()))return setError('Enter valid three-letter source and destination currencies, such as ETB, KES, USD or EUR.');
  if(!sourceName.trim()||!sourceOwner.trim())return setError('Enter the source institution or wallet name and the source account owner.');
  if(!recipientName.trim()||!recipient.trim())return setError('Enter the recipient account owner name and wallet ID, phone number or bank account reference.');
  if(method==='bank_account'&&!recipientInstitution.trim())return setError('Enter the destination bank name for a bank-account payout.');
  const amountIssue=validateGlobalTransferAmount(amount);if(amountIssue)return setError(amountIssue);
  setNotice('Source and destination details passed basic format checks. ORBIT has no enabled live route for this corridor. No transfer was created and no money moved. A contracted provider, verified source and beneficiary, and server-side quote are required.');
 }
 return <section className="phone-payments">
  <div className="phone-pay-hero"><div><span className="phone-pay-kicker">ORBIT GLOBAL TRANSFER NETWORK</span><h2>Identify the source and destination account.</h2><p>Capture account owner, account class, institution, address, wallet or bank type, and country.</p></div><div className="phone-pay-mark"><Globe2 size={43}/><small>GLOBAL</small></div></div>
  <div className="phone-pay-grid">
   <article className="phone-pay-panel"><div className="phone-pay-panel-head"><span><Wallet size={18}/></span><div><h3>Source account</h3><p>Where the money is coming from</p></div></div>
    <label>Source country (ISO code)</label><input autoCapitalize="characters" maxLength={2} value={sourceCountry} onChange={e=>setSourceCountry(e.target.value.toUpperCase())}/>
    <label>Source currency</label><input autoCapitalize="characters" maxLength={3} value={sourceCurrency} onChange={e=>setSourceCurrency(e.target.value.toUpperCase())}/>
    <label>Source wallet or bank type</label><select value={sourceType} onChange={e=>setSourceType(e.target.value)}>{ACCOUNT_TYPES.filter(([v])=>v!=='cash_pickup').map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Source account class</label><select value={sourceClass} onChange={e=>setSourceClass(e.target.value)}>{ACCOUNT_CLASSES.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Source owner name</label><input autoComplete="name" value={sourceOwner} onChange={e=>setSourceOwner(e.target.value)} placeholder="Account holder or business name"/>
    <label>Source wallet / bank / institution name</label><input value={sourceName} onChange={e=>setSourceName(e.target.value)} placeholder="Bank or wallet provider"/>
    <label>Source address (optional)</label><input autoComplete="street-address" value={sourceAddress} onChange={e=>setSourceAddress(e.target.value)} placeholder="City, region or registered address"/>
    <label>Source account reference (optional; do not enter PIN)</label><input autoComplete="off" value={sourceReference} onChange={e=>setSourceReference(e.target.value)} placeholder="Account or wallet ID"/>
    <div className="phone-pay-panel-head"><span><Building2 size={18}/></span><div><h3>Destination account</h3><p>Who receives the money and where</p></div></div>
    <label>Destination country (ISO code)</label><input autoCapitalize="characters" maxLength={2} placeholder="ET, KE, GB, US…" value={country} onChange={e=>setCountry(e.target.value.toUpperCase())}/>
    <label>Destination currency</label><input autoCapitalize="characters" maxLength={3} placeholder="ETB, KES, USD, EUR…" value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())}/>
    <label>Destination account class</label><select value={recipientClass} onChange={e=>setRecipientClass(e.target.value)}>{ACCOUNT_CLASSES.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Recipient / account owner full name</label><input autoComplete="name" value={recipientName} onChange={e=>setRecipientName(e.target.value)} placeholder="Name registered with provider"/>
    <label>Recipient address (optional)</label><input autoComplete="street-address" value={recipientAddress} onChange={e=>setRecipientAddress(e.target.value)} placeholder="City, region or registered address"/>
    <label>How should the recipient receive it?</label><select value={method} onChange={e=>{setMethod(e.target.value);setAccountType(e.target.value==='bank_account'?'checking':e.target.value==='mobile_wallet'?'mobile_money':'wallet')}}>{METHODS.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Destination wallet or bank account type</label><select value={accountType} onChange={e=>setAccountType(e.target.value)}>{ACCOUNT_TYPES.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Destination bank / wallet provider name</label><input value={recipientInstitution} onChange={e=>setRecipientInstitution(e.target.value)} placeholder="Bank or wallet provider"/>
    <label>Provider / network preference</label><select value={network} onChange={e=>setNetwork(e.target.value)}>{NETWORKS.map(p=><option key={p.id} value={p.id}>{p.name} — {p.kind}</option>)}</select>
    <div className="phone-pay-provider-note"><Building2 size={17}/><div><b>{selected.name}</b><span>{selected.kind}. Provider integration and corridor approval are required.</span></div></div>
    <label>Destination wallet ID, phone number or bank account reference</label><input autoComplete="off" placeholder="Enter account reference (never a PIN or password)" value={recipient} onChange={e=>setRecipient(e.target.value)}/>
    <label>Amount ({currency || 'currency'})</label><input type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)}/>
    <button className="phone-pay-prepare" onClick={checkRoute}>Check transfer details <ArrowUpRight size={16}/></button>
    {error&&<p className="error">{error}</p>}{notice&&<p className="notice">{notice}</p>}
   </article>
   <aside className="phone-pay-panel phone-pay-security"><span className="phone-pay-shield"><ShieldCheck size={25}/></span><span className="phone-pay-kicker">SECURITY FIRST</span><h3>Verify both accounts.</h3><p>ORBIT can collect the details you provide. It cannot independently read or verify an external bank or wallet unless that provider supplies an authorized API or secure connection.</p><ul><li>Provider verification of source ownership and beneficiary</li><li>Fees and FX rate shown before confirmation</li><li>Server-side authorization and idempotency</li><li>Signed status notifications and settlement reconciliation</li><li>Limits, receipts, reversals and support controls</li></ul><div className="phone-pay-lock"><LockKeyhole size={16}/> Never enter wallet PINs, passwords, seed phrases or full card security details.</div></aside>
  </div>
  <p className="phone-pay-disclaimer"><Info size={15}/> This is an account-details and route-check interface, not a live money-transfer service. Account references entered here are not submitted or saved by this form. Routes remain disabled until ORBIT has provider agreements, required regulatory approvals, production credentials and tested settlement/reconciliation.</p>
 </section>;
}
