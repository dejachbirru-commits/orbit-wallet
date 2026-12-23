import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ShieldCheck, Info } from 'lucide-react';

const REFERENCE_RATE = 795;
const money = value => Number(value || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});

export default function OrbitExchange() {
  const [direction,setDirection] = useState('ORB_TO_ETB');
  const [amount,setAmount] = useState('1');
  const numeric = Number(amount);
  const valid = Number.isFinite(numeric) && numeric > 0;
  const result = useMemo(() => valid
    ? direction === 'ORB_TO_ETB' ? numeric * REFERENCE_RATE : numeric / REFERENCE_RATE
    : 0,[numeric,direction,valid]);

  return <section className="card orbit-exchange">
    <div className="orbit-exchange-head"><div><small>ORBIT EXCHANGE DESK</small><h2>ORB / Ethiopian birr</h2><p>Indicative reference pricing and conversion calculator.</p></div><ArrowLeftRight size={26}/></div>
    <div className="orbit-exchange-rate"><span>ORBIT REFERENCE RATE</span><strong>1 ORB = ETB 795.00</strong><small>Admin-configured indicative rate · Not a live executable market quote</small></div>
    <div className="orbit-exchange-direction">
      <button type="button" className={direction==='ORB_TO_ETB'?'selected':''} onClick={()=>setDirection('ORB_TO_ETB')}>ORB → ETB</button>
      <button type="button" className={direction==='ETB_TO_ORB'?'selected':''} onClick={()=>setDirection('ETB_TO_ORB')}>ETB → ORB</button>
    </div>
    <label className="orbit-exchange-label" htmlFor="orbit-exchange-amount">Amount ({direction==='ORB_TO_ETB'?'ORB':'ETB'})</label>
    <input id="orbit-exchange-amount" type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} />
    <div className="orbit-exchange-result"><span>Indicative result ({direction==='ORB_TO_ETB'?'ETB':'ORB'})</span><strong>{valid?money(result):'—'} {direction==='ORB_TO_ETB'?'ETB':'ORB'}</strong></div>
    <div className="orbit-exchange-locked"><ShieldCheck size={19}/><div><b>Live conversion is not enabled</b><p>ORBIT has not verified ETB/ORB reserves, an authorized settlement partner, or redemption liquidity. This calculator does not debit, credit, exchange, or create a transaction.</p></div></div>
    <p className="orbit-exchange-foot"><Info size={15}/> No exchange receipt will be issued until a real conversion is settled and independently verified.</p>
  </section>;
}
