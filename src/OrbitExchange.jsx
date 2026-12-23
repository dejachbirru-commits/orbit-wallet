import React from 'react';
import { ShieldCheck, Info, ArrowLeftRight } from 'lucide-react';

export default function OrbitExchange() {
  return <section className="card orbit-exchange">
    <div className="orbit-exchange-head"><div><small>ORBIT EXCHANGE DESK</small><h2>External exchange status</h2><p>Your internal ORB ledger balance remains recorded in ORB.</p></div><ArrowLeftRight size={26}/></div>
    <div className="orbit-exchange-rate"><span>INTERNAL WALLET UNIT</span><strong>ORB</strong><small>Balance is determined by posted ORBIT ledger entries.</small></div>
    <div className="orbit-exchange-locked"><ShieldCheck size={19}/><div><b>External exchange value: undetermined</b><p>ORBIT does not currently publish an executable ORB-to-ETB or foreign-currency rate. No conversion rate, redemption value, or external liquidity is assumed. Your posted ORB balance remains an internal ORBIT ledger balance.</p></div></div>
    <p className="orbit-exchange-foot"><Info size={15}/> External conversion will only be enabled after a real market rate, verified liquidity, an authorized settlement partner, fees, and settlement controls are established.</p>
  </section>;
}
