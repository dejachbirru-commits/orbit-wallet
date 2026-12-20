import React,{useEffect,useMemo,useState}from'react';
import{RefreshCw,ArrowDownUp,LockKeyhole,FlaskConical}from'lucide-react';
const IDS=['bitcoin','ethereum','solana','binancecoin','ripple','dogecoin'];
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(n)||0);
const KEY='orbit.dev.paper-account.v1';
export default function DeveloperTrading(){
 const[account,setAccount]=useState(()=>{try{return JSON.parse(localStorage.getItem(KEY))||{cash:10000,holdings:{},trades:[]}}catch{return{cash:10000,holdings:{},trades:[]}}});
 const[prices,setPrices]=useState([]),[asset,setAsset]=useState('bitcoin'),[side,setSide]=useState('buy'),[qty,setQty]=useState('0.01'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(account))},[account]);
 async function refresh(){setBusy(true);setError('');try{const r=await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids='+IDS.join('%2C'));if(!r.ok)throw Error('Market feed unavailable. Try again.');setPrices(await r.json())}catch(e){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{refresh()},[]);
 const coin=prices.find(x=>x.id===asset),price=coin?.current_price||0,amount=Number(qty),total=amount*price;
 const holdingsValue=useMemo(()=>Object.entries(account.holdings).reduce((s,[id,q])=>s+q*(prices.find(p=>p.id===id)?.current_price||0),0),[account.holdings,prices]);
 function trade(){if(!coin||!Number.isFinite(amount)||amount<=0)return setError('Enter a valid amount.');if(side==='buy'&&total>account.cash)return setError('Not enough virtual USD balance.');if(side==='sell'&&amount>(account.holdings[asset]||0))return setError('Not enough virtual asset balance.');setAccount(a=>({...a,cash:a.cash+(side==='buy'?-total:total),holdings:{...a.holdings,[asset]:(a.holdings[asset]||0)+(side==='buy'?amount:-amount)},trades:[{side,asset,name:coin.name,amount,price,total,at:Date.now()},...a.trades].slice(0,30)}));setError('');}
 function reset(){setAccount({cash:10000,holdings:{},trades:[]});setError('')}
 return <section className="card">
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><div><small>PRIVATE DEVELOPMENT ENVIRONMENT</small><h2>Paper trading desk</h2></div><FlaskConical size={24}/></div>
  <p className="muted">Developer-build only · simulated funds · no deposits, withdrawals, blockchain transactions or real orders.</p>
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
  <p className="muted">This sandbox is compiled into development builds only. Its local balance is not money and is not protected by server-side identity authorization.</p>
 </section>
}