import React,{useMemo,useState}from'react';
import{Smartphone,ShieldCheck,ArrowUpRight,Building2,Wallet,LockKeyhole,Info}from'lucide-react';

const PROVIDERS=[
 {id:'telebirr',name:'telebirr',kind:'Mobile money',detail:'Official Ethio telecom merchant and disbursement APIs',status:'Partner approval required',tone:'gold'},
 {id:'cbe',name:'Commercial Bank of Ethiopia',kind:'Mobile banking',detail:'Bank-authorized transfer or licensed-switch route',status:'Integration partner required'},
 {id:'dashen',name:'Dashen Bank',kind:'Mobile banking',detail:'Bank-authorized transfer or licensed-switch route',status:'Integration partner required'},
 {id:'boa',name:'Bank of Abyssinia',kind:'Mobile banking',detail:'Bank-authorized transfer or licensed-switch route',status:'Integration partner required'},
 {id:'awash',name:'Awash Bank',kind:'Mobile banking',detail:'Bank-authorized transfer or licensed-switch route',status:'Integration partner required'},
 {id:'mpesa',name:'M-PESA',kind:'Mobile money',detail:'Licensed provider API / interoperability route',status:'Integration partner required'},
 {id:'other',name:'Other supported provider',kind:'Open banking',detail:'Add additional licensed providers through the adapter layer',status:'Partner onboarding required'}
];
function normalizePhone(value){
 let digits=value.replace(/[^0-9+]/g,'');
 if(digits.startsWith('09')||digits.startsWith('07'))digits='+251'+digits.slice(1);
 if(digits.startsWith('251'))digits='+'+digits;
 return digits;
}
export default function PhonePayments(){
 const[phone,setPhone]=useState('');
 const[provider,setProvider]=useState('telebirr');
 const[amount,setAmount]=useState('');
 const[mode,setMode]=useState('send');
 const[notice,setNotice]=useState('');
 const[error,setError]=useState('');
 const normalized=useMemo(()=>normalizePhone(phone),[phone]);
 const validPhone=/^\+251[79][0-9]{8}$/.test(normalized);
 const selected=PROVIDERS.find(p=>p.id===provider);
 function prepare(){
  setError('');setNotice('');
  if(!validPhone)return setError('Enter a valid Ethiopian mobile number, for example +251911234567.');
  if(mode==='send'&&(!Number.isFinite(Number(amount))||Number(amount)<=0))return setError('Enter a valid amount in ETB.');
  setNotice('Your request is prepared, but no money has moved. Provider authorization and a verified recipient lookup are required before ORBIT can initiate a real transfer.');
 }
 return <section className="phone-payments">
  <div className="phone-pay-hero"><div><span className="phone-pay-kicker">ORBIT UNIVERSAL PAYMENT ADDRESS</span><h2>Pay by phone number.</h2><p>One mobile number. A connected network of participating Ethiopian payment providers.</p></div><div className="phone-pay-mark"><Smartphone size={43}/><small>ORBIT ID</small></div></div>
  <div className="phone-pay-grid">
   <article className="phone-pay-panel"><div className="phone-pay-panel-head"><span><Smartphone size={18}/></span><div><h3>{mode==='send'?'Send to a phone number':'Receive by phone number'}</h3><p>Provider-routed mobile payments</p></div></div>
    <div className="phone-pay-switch"><button className={mode==='send'?'active':''} onClick={()=>{setMode('send');setNotice('');setError('');}}>Send</button><button className={mode==='receive'?'active':''} onClick={()=>{setMode('receive');setNotice('');setError('');}}>Receive</button></div>
    <label>Recipient mobile number</label><input inputMode="tel" autoComplete="tel" placeholder="+251 9X XXX XXXX" value={phone} onChange={e=>setPhone(e.target.value)}/>
    <small className={validPhone?'phone-valid':'phone-hint'}>{phone?validPhone?'Valid Ethiopian mobile format':'Use +2519… or +2517… format':'Your phone number will be normalized to +251 format.'}</small>
    <label>Payment provider</label><select value={provider} onChange={e=>setProvider(e.target.value)}>{PROVIDERS.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
    {mode==='send'&&<><label>Amount (ETB)</label><input type="number" min="1" step="0.01" inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)}/></>}
    <div className="phone-pay-provider-note"><Building2 size={17}/><div><b>{selected.name}</b><span>{selected.detail}</span></div></div>
    <button className="phone-pay-prepare" onClick={prepare}>{mode==='send'?'Prepare payment':'Prepare receive address'} <ArrowUpRight size={16}/></button>
    {error&&<p className="error">{error}</p>}{notice&&<p className="notice">{notice}</p>}
   </article>
   <aside className="phone-pay-panel phone-pay-security"><span className="phone-pay-shield"><ShieldCheck size={25}/></span><span className="phone-pay-kicker">TRUST & CONTROL</span><h3>Verified before value moves.</h3><p>ORBIT will only route a payment after the provider confirms the beneficiary identity and the user authorizes the transaction.</p><ul><li>Phone ownership verified by OTP</li><li>Beneficiary name confirmed by provider</li><li>Secure provider authorization and 2FA</li><li>Server-side verification and reconciliation</li><li>Transaction limits, receipts and audit trail</li></ul><div className="phone-pay-lock"><LockKeyhole size={16}/> Provider credentials stay on the secure backend.</div></aside>
  </div>
  <section className="phone-pay-panel phone-pay-providers"><div className="phone-pay-providers-head"><div><span className="phone-pay-kicker">CONNECTED PAYMENT ECOSYSTEM</span><h3>Provider network</h3></div><span className="phone-pay-count">{PROVIDERS.length} adapters planned</span></div><div className="phone-pay-provider-grid">{PROVIDERS.map(p=><article key={p.id}><div><b>{p.name}</b><span>{p.kind}</span></div><small>{p.status}</small></article>)}</div></section>
  <p className="phone-pay-disclaimer"><Info size={15}/> Integration workspace only: live transfers are not enabled yet. Each provider requires a commercial/technical agreement, approved API credentials and production verification. A phone number is an alias, not permission to debit an account.</p>
 </section>;
}
