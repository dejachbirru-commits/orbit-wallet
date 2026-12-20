import React,{useEffect,useMemo,useState}from'react';
import{RefreshCw,ArrowDownUp,LockKeyhole,FlaskConical,Gift,Bitcoin}from'lucide-react';
const IDS=['bitcoin','ethereum','solana','binancecoin','ripple','dogecoin'];
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(n)||0);
const KEY='orbit.dev.paper-account.v1';
const TREASURY_KEY='orbit.dev.simulated-btc-treasury.v1';
const STARTING_BTC=1000000;
const emptyTreasury=()=>({remaining:STARTING_BTC,gifts:[]});
export default function DeveloperTrading(){
 const[account,setAccount]=useState(()=>{try{return JSON.parse(localStorage.getItem(KEY))||{cash:10000,holdings:{},trades:[]}}catch{return{cash:10000,holdings:{},trades:[]}}});
 const[treasury,setTreasury]=useState(()=>{try{const v=JSON.parse(localStorage.getItem(TREASURY_KEY));return v&&Number.isFinite(v.remaining)&&Array.isArray(v.gifts)?v:emptyTreasury()}catch{return emptyTreasury()}});
 const[recipient,setRecipient]=useState(''),[giftAmount,setGiftAmount]=useState('0.001'),[purpose,setPurpose]=useState('Community support');
 const[prices,setPrices]=useState([]),[asset,setAsset]=useState('bitcoin'),[side,setSide]=useState('buy'),[qty,setQty]=useState('0.01'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[giftError,setGiftError]=useState('');
 useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(account))},[account]);
 useEffect(()=>{localStorage.setItem(TREASURY_KEY,JSON.stringify(treasury))},[treasury]);
 async function refresh(){setBusy(true);setError('');try{const r=await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids='+IDS.join('%2C'));if(!r.ok)throw Error('Market feed unavailable. Try again.');setPrices(await r.json())}catch(e){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{refresh()},[]);
 const coin=prices.find(x=>x.id===asset),price=coin?.current_price||0,amount=Number(qty),total=amount*price;
 const holdingsValue=useMemo(()=>Object.entries(account.holdings).reduce((s,[id,q])=>s+q*(prices.find(p=>p.id===id)?.current_price||0),0),[account.holdings,prices]);
 function trade(){if(!coin||!Number.isFinite(amount)||amount<=0)return setError('Enter a valid amount.');if(side==='buy'&&total>account.cash)return setError('Not enough virtual USD balance.');if(side==='sell'&&amount>(account.holdings[asset]||0))return setError('Not enough virtual asset balance.');setAccount(a=>({...a,cash:a.cash+(side==='buy'?-total:total),holdings:{...a.holdings,[asset]:(a.holdings[asset]||0)+(side==='buy'?amount:-amount)},trades:[{side,asset,name:coin.name,amount,price,total,at:Date.now()},...a.trades].slice(0,30)}));setError('')}
 function gift(){const n=Number(giftAmount);if(!recipient.trim())return setGiftError('Enter a recipient label or organization.');if(!Number.isFinite(n)||n<=0)return setGiftError('Enter a valid BTC amount.');if(n>treasury.remaining)return setGiftError('Gift exceeds the remaining simulated treasury.');setTreasury(t=>({...t,remaining:t.remaining-n,gifts:[{id:Date.now(),recipient:recipient.trim(),amount:n,purpose:purpose.trim()||'Community support',at:Date.now()},...t.gifts].slice(0,100)}));setRecipient('');setGiftError('')}
 function reset(){setAccount({cash:10000,holdings:{},trades:[]});setError('')}
 function resetTreasury(){if(window.confirm('Reset the local simulated ledger to 1,000,000 simulated BTC and clear its gift records?')){setTreasury(emptyTreasury());setGiftError('')}}
 return <section className="card">
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><div><small>PRIVATE DEVELOPMENT ENVIRONMENT</small><h2>ORBIT developer treasury</h2></div><FlaskConical size={24}/></div>
  <div role="alert" style={{border:'2px solid #d69e36',borderRadius:12,padding:12,margin:'12px 0',background:'rgba(214,158,54,.12)'}}>
   <strong>SIMULATED — NOT REAL BITCOIN</strong>
   <p style={{marginBottom:0}}>The balances below are test data created locally for development. No BTC is owned, held, funded, transferable, redeemable or available to donate. No recipient receives cryptocurrency.</p>
  </div>
  <div className="hero"><small>SIMULATED BTC TREASURY</small><h2><Bitcoin size={22} style={{display:'inline'}}/> {treasury.remaining.toLocaleString('en-US',{maximumFractionDigits:8})} BTC</h2><p>Initial demo allocation: 1,000,000 BTC · Virtual ledger only</p><p>Virtual gifts allocated: {(STARTING_BTC-treasury.remaining).toLocaleString('en-US',{maximumFractionDigits:8})} BTC</p></div>
  <h3><Gift size={18} style={{display:'inline'}}/> Simulated community gifts</h3>
  <p className="muted">Record a demo allocation for a recipient or aid organization. This does not send a transaction or deliver money.</p>
  <label>Recipient label / organization</label><input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="e.g. Community food program"/>
  <label>Simulated BTC amount</label><input type="number" min="0" step="any" value={giftAmount} onChange={e=>setGiftAmount(e.target.value)}/>
  <label>Purpose</label><input value={purpose} onChange={e=>setPurpose(e.target.value)} placeholder="Community support"/>
  <button className="primary" onClick={gift}><Gift size={16}/> Record simulated gift</button>
  {giftError&&<p className="error">{giftError}</p>}
  <h3>Gift ledger</h3>{treasury.gifts.length?treasury.gifts.map(g=><div key={g.id} style={{padding:'9px 0',borderBottom:'1px solid rgba(255,255,255,.12)'}}><strong>{g.recipient}</strong><p>{g.amount.toLocaleString('en-US',{maximumFractionDigits:8})} simulated BTC · {g.purpose}</p><small>{new Date(g.at).toLocaleString()}</small></div>):<p className="muted">No simulated gifts recorded.</p>}
  <button onClick={resetTreasury}>Reset simulated treasury and gift ledger</button>
  <hr/>
  <h2>Paper trading desk</h2>
  <p className="muted">Developer-build only · simulated USD and assets · no deposits, withdrawals, blockchain transactions or real orders.</p>
  <div className="hero"><small>VIRTUAL PORTFOLIO VALUE</small><h2>{money(account.cash+holdingsValue)}</h2><p>Available virtual USD: {money(account.cash)} · Asset value: {money(holdingsValue)}</p></div>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h3>Place simulated trade</h3><button onClick={refresh} disabled={busy}><RefreshCw size={16}/>{busy?'Loading':'Refresh prices'}</button></div>
  <label>Action</label><select value={side} onChange={e=>setSide(e.target.value)}><option value="buy">Buy</option><option value="sell">Sell</option></select>
  <label>Asset</label><select value={asset} onChange={e=>setAsset(e.target.value)}>{IDS.map(id=><option key={id} value={id}>{prices.find(p=>p.id===id)?.name||id}</option>)}</select>
  <label>Amount</label><input type="number" min="0" step="any" value={qty} onChange={e=>setQty(e.target.value)}/>
  <p>Live reference price: {price?money(price):'Loading…'} · Estimated total: {money(total)}</p>
  <button className="primary" disabled={!coin||busy} onClick={trade}><ArrowDownUp size={16}/> {side==='buy'?'Buy':'Sell'} with virtual funds</button>
  {error&&<p className="error">{error}</p>}
  <h3>Your simulated holdings</h3>{Object.entries(account.holdings).filter(([,q])=>q>0.000000001).map(([id,q])=><p key={id}>{prices.find(p=>p.id===id)?.name||id}: {q.toFixed(8)} · {money(q*(prices.find(p=>p.id===id)?.current_price||0))}</p>)}{!Object.values(account.holdings).some(q=>q>0.000000001)&&<p className="muted">No virtual assets yet.</p>}
  <h3>Trade history</h3>{account.trades.length?account.trades.map((t,i)=><p key={i}>{t.side.toUpperCase()} {t.amount} {t.name} at {money(t.price)} · {money(t.total)} · {new Date(t.at).toLocaleString()}</p>):<p className="muted">No simulated trades yet.</p>}
  <button onClick={reset}><LockKeyhole size={16}/> Reset developer paper account</button>
  <p className="muted">This module is compiled into development builds only. Its local balances are not money and are not protected by server-side identity authorization. Production users cannot access this developer panel.</p>
 </section>
}