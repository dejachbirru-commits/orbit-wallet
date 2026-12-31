import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Check, ChevronDown, CircleHelp, Copy, Globe2, Info, LayoutGrid, RefreshCw, Send, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import './OrbitUltraConverter.css';

const ASSETS = [
  { code: 'TON', name: 'TON', detail: 'TON network', symbol: '◈', tone: 'ton' },
  { code: 'USDT', name: 'USDT', detail: 'Tether', symbol: '₮', tone: 'usdt' },
  { code: 'ETB', name: 'ETB', detail: 'Ethiopian birr', symbol: 'Br', tone: 'etb' },
  { code: 'USD', name: 'USD', detail: 'US dollar', symbol: '$', tone: 'usd' },
];

const STEPS = [
  { title: 'Enter Amount', detail: 'Type the number of ORB you want to convert.', icon: 'coins' },
  { title: 'Select Destination', detail: 'Choose TON, USDT, ETB or USD.', icon: 'wallet' },
  { title: 'Review Conversion', detail: 'Check the rate and the calculated value.', icon: 'search' },
  { title: 'Authorize Execution', detail: 'Approve a supported payment or wallet route.', icon: 'settings' },
  { title: 'External Delivery', detail: 'Send through a connected, funded destination.', icon: 'send' },
  { title: 'Verify Receipt', detail: 'Confirm delivery using the provider or network record.', icon: 'shield' },
];

function StepIcon({ type }) {
  const props = { size: 30, strokeWidth: 1.8 };
  if (type === 'wallet') return <Wallet {...props}/>;
  if (type === 'search') return <CircleHelp {...props}/>;
  if (type === 'settings') return <RefreshCw {...props}/>;
  if (type === 'send') return <Send {...props}/>;
  if (type === 'shield') return <ShieldCheck {...props}/>;
  return <span className="ou3-coins" aria-hidden="true">◉</span>;
}

export default function OrbitUltraConverter({ onNavigate = () => {} }) {
  const [amount, setAmount] = useState('1');
  const [asset, setAsset] = useState('TON');
  const [rate, setRate] = useState('');
  const [showRate, setShowRate] = useState(true);
  const [calculated, setCalculated] = useState(false);
  const [copied, setCopied] = useState(false);
  const n = Number(amount);
  const r = Number(rate);
  const amountOK = amount.trim() !== '' && Number.isFinite(n) && n > 0;
  const rateOK = rate.trim() !== '' && Number.isFinite(r) && r > 0;
  const result = useMemo(() => amountOK && rateOK ? n * r : null, [amountOK, rateOK, n, r]);

  function calculate(e) {
    e.preventDefault();
    setShowRate(true);
    setCalculated(rateOK);
  }

  async function copyResult() {
    if (result === null) return;
    try {
      await navigator.clipboard.writeText(new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(result) + ' ' + asset);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { setCopied(false); }
  }

  return (
    <main className="ou3-reference">
      <header className="ou3-brandbar">
        <div className="ou3-brand">
          <span className="ou3-infinity">∞</span>
          <div><strong>ORBIT <span>∞</span></strong><small>Universal Freedom Network</small></div>
        </div>
        <p className="ou3-tagline">More than money...<br/>A universe of value</p>
      </header>

      <nav className="ou3-nav" aria-label="ORBIT primary navigation">
        <button className="active" onClick={() => onNavigate('ULTRA Converter')}><ArrowLeftRight/>Converter</button>
        <button onClick={() => onNavigate('Accounts')}><Wallet/>Wallet</button>
        <button onClick={() => onNavigate('Exchange')}><RefreshCw/>Exchange</button>
        <button onClick={() => onNavigate('Transfers')}><Send/>Transfer</button>
        <button onClick={() => onNavigate('More')}><LayoutGrid/>More</button>
      </nav>

      <div className="ou3-columns">
        <section className="ou3-converter-panel">
          <div className="ou3-heading"><Sparkles/><div><h2>ULTRA Number-to-Money Converter</h2><p>Convert any number to a destination value</p></div></div>
          <form onSubmit={calculate}>
            <label className="ou3-label" htmlFor="ou3-amount">1. Enter Amount</label>
            <div className="ou3-amount-row">
              <input id="ou3-amount" type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={e => {setAmount(e.target.value);setCalculated(false);}} required/>
              <span className="ou3-orb-chip"><b>∞</b> ORB <ChevronDown/></span>
            </div>
            <label className="ou3-label">2. Choose Destination</label>
            <div className="ou3-assets">
              {ASSETS.map(a => <button type="button" key={a.code} className={asset === a.code ? 'ou3-asset selected' : 'ou3-asset'} onClick={() => {setAsset(a.code);setCalculated(false);}}>
                <span className={'ou3-asset-icon ' + a.tone}>{a.symbol}</span><b>{a.name}</b>
              </button>)}
            </div>
            <button type="button" className="ou3-rate-toggle" onClick={() => setShowRate(v => !v)} aria-expanded={showRate}><span>3. Confirm & Convert</span><small><ChevronDown size={16}/> Exchange rate</small></button>
            {showRate && <div className="ou3-rate-box"><label htmlFor="ou3-rate">How many {asset} for 1 ORB?</label><input id="ou3-rate" type="number" min="0" step="any" inputMode="decimal" value={rate} onChange={e => {setRate(e.target.value);setCalculated(false);}} placeholder="Enter agreed provider rate"/><p><Info size={14}/> A verified live quote is not connected. Enter an agreed rate to calculate.</p></div>}
            <button className="ou3-convert" type="submit" disabled={!amountOK}><span>🚀</span> Convert Now</button>
          </form>

          <section className={calculated && result !== null ? 'ou3-result calculated' : 'ou3-result'} aria-live="polite">
            {calculated && result !== null ? <>
              <div className="ou3-result-title"><Check/> Calculation Ready</div>
              <p>{n.toLocaleString()} ORB × {r} {asset}</p>
              <strong>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(result)} <span>{asset}</span></strong>
              <button onClick={copyResult} type="button"><Copy size={15}/>{copied ? 'Copied' : 'Copy result'}</button>
            </> : <>
              <div className="ou3-result-title"><Info/> Conversion Preview</div>
              <p>Enter an agreed rate to calculate your destination value.</p>
              <strong className="ou3-placeholder">Your result appears here</strong>
            </>}
          </section>
          <div className="ou3-trust-row"><span><ShieldCheck/> Secure by design</span><span>⚡ Fast review</span><span>◉ Verified routes</span><span><Globe2/> Global ready</span></div>
        </section>

        <aside className="ou3-guide">
          <h2>Simple Steps – Big Power</h2>
          <div className="ou3-steps">
            {STEPS.map((step, i) => <article className="ou3-step" key={step.title}><span className="ou3-step-number">{i + 1}</span><span className="ou3-step-icon"><StepIcon type={step.icon}/></span><div><h3>{step.title}</h3><p>{step.detail}</p></div></article>)}
          </div>
          <section className="ou3-receipt">
            <div className="ou3-receipt-title"><ShieldCheck/> Receipt Verification</div>
            <p className="ou3-receipt-status">No external transaction has been submitted.</p>
            <dl><div><dt>Amount:</dt><dd>{amountOK ? n.toLocaleString() + ' ORB' : '—'}</dd></div><div><dt>Destination:</dt><dd>{asset}</dd></div><div><dt>Rate:</dt><dd>{rateOK ? r + ' ' + asset + ' / ORB' : 'Not supplied'}</dd></div><div><dt>Status:</dt><dd><span className="ou3-pending">Awaiting execution</span></dd></div></dl>
            <small>ORBIT ∞ — Real value. Verified delivery.</small>
          </section>
        </aside>
      </div>
    </main>
  );
}
