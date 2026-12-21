import React,{useState}from'react';
import{Globe2,ShieldCheck,ArrowUpRight,LockKeyhole,Info,Wallet,Building2}from'lucide-react';

const NETWORKS=[
 {id:'telebirr',name:'Telebirr',kind:'Mobile money'},
 {id:'mpesa',name:'M-PESA',kind:'Mobile money'},
 {id:'bank_partner',name:'Partner bank',kind:'Bank account'},
 {id:'licensed_issuer',name:'Other licensed wallet',kind:'Partner wallet'},
 {id:'thunes',name:'International payout partner',kind:'Bank / wallet / cash pickup'}
];
const METHODS=[['mobile_wallet','Mobile money'],['partner_wallet','Digital wallet'],['bank_account','Bank account'],['cash_pickup','Cash pickup']];
export default function PhonePayments(){
 const[country,setCountry]=useState('ET');
 const[currency,setCurrency]=useState('ETB');
 const[method,setMethod]=useState('mobile_wallet');
 const[network,setNetwork]=useState('telebirr');
 const[recipient,setRecipient]=useState('');
 const[amount,setAmount]=useState('');
 const[notice,setNotice]=useState('');
 const[error,setError]=useState('');
 const selected=NETWORKS.find(x=>x.id===network);
 function checkRoute(){
  setError('');setNotice('');
  if(!/^[A-Z]{2}$/.test(country.trim().toUpperCase()))return setError('Enter a valid two-letter destination country code, such as ET, KE, GB or US.');
  if(!/^[A-Z]{3}$/.test(currency.trim().toUpperCase()))return setError('Enter a valid three-letter currency code, such as ETB, KES, USD or EUR.');
  if(!recipient.trim()||recipient.trim().length<4)return setError('Enter the recipient wallet ID, phone number or bank account reference.');
  if(!/^\\d+(\\.\\d{1,2})?$/.test(amount)||Number(amount)<=0)return setError('Enter a positive amount with no more than two decimal places.');
  setNotice('Recipient details passed basic format checks. ORBIT currently has no enabled live payout route for this destination. No transfer was created and no money moved. A contracted provider route, verified beneficiary and server-side quote are required.');
 }
 return <section className="phone-payments">
  <div className="phone-pay-hero"><div><span className="phone-pay-kicker">ORBIT GLOBAL TRANSFER NETWORK</span><h2>Send to wallets and bank accounts worldwide.</h2><p>One transfer experience, routed through participating and approved payment partners.</p></div><div className="phone-pay-mark"><Globe2 size={43}/><small>GLOBAL</small></div></div>
  <div className="phone-pay-grid">
   <article className="phone-pay-panel"><div className="phone-pay-panel-head"><span><Wallet size={18}/></span><div><h3>New international transfer</h3><p>Recipient and destination details</p></div></div>
    <label>Destination country (ISO code)</label><input autoCapitalize="characters" maxLength={2} placeholder="ET, KE, GB, US…" value={country} onChange={e=>setCountry(e.target.value.toUpperCase())}/>
    <label>Destination currency</label><input autoCapitalize="characters" maxLength={3} placeholder="ETB, KES, USD, EUR…" value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())}/>
    <label>How should the recipient receive it?</label><select value={method} onChange={e=>setMethod(e.target.value)}>{METHODS.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
    <label>Provider / network preference</label><select value={network} onChange={e=>setNetwork(e.target.value)}>{NETWORKS.map(p=><option key={p.id} value={p.id}>{p.name} — {p.kind}</option>)}</select>
    <div className="phone-pay-provider-note"><Building2 size={17}/><div><b>{selected.name}</b><span>{selected.kind}. Provider integration and corridor approval are required.</span></div></div>
    <label>Recipient wallet ID, phone number or account reference</label><input autoComplete="off" placeholder="Enter recipient identifier (never a PIN or password)" value={recipient} onChange={e=>setRecipient(e.target.value)}/>
    <label>Amount ({currency || 'currency'})</label><input type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)}/>
    <button className="phone-pay-prepare" onClick={checkRoute}>Check transfer route <ArrowUpRight size={16}/></button>
    {error&&<p className="error">{error}</p>}{notice&&<p className="notice">{notice}</p>}
   </article>
   <aside className="phone-pay-panel phone-pay-security"><span className="phone-pay-shield"><ShieldCheck size={25}/></span><span className="phone-pay-kicker">SECURITY FIRST</span><h3>Verify every recipient.</h3><p>Transfers must be quoted and authorized by a real payout partner before funds can move.</p><ul><li>Beneficiary verification by the provider</li><li>Fees and FX rate shown before confirmation</li><li>Server-side authorization and idempotency</li><li>Signed status notifications and settlement reconciliation</li><li>Limits, receipts, reversals and support controls</li></ul><div className="phone-pay-lock"><LockKeyhole size={16}/> Never enter wallet PINs, passwords or seed phrases here.</div></aside>
  </div>
  <section className="phone-pay-panel phone-pay-providers"><div className="phone-pay-providers-head"><div><span className="phone-pay-kicker">ROUTING FOUNDATION</span><h3>Destination types</h3></div><span className="phone-pay-count">Partner network planned</span></div><div className="phone-pay-provider-grid">{METHODS.map(([v,n])=><article key={v}><div><b>{n}</b><span>Country and provider coverage varies</span></div><small>Requires approved route</small></article>)}</div></section>
  <p className="phone-pay-disclaimer"><Info size={15}/> This is a transfer setup and route-check interface, not a live money-transfer service. Routes are disabled until ORBIT has signed provider agreements, required regulatory approvals, production credentials and tested settlement/reconciliation. Never share account PINs or passwords.</p>
 </section>;
}
