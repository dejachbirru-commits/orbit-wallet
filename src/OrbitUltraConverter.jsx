import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, CircleHelp, Copy, Info, Sparkles } from 'lucide-react';
import './OrbitUltraConverter.css';

const ASSETS = [
  { code: 'TON', name: 'TON', detail: 'TON network', symbol: '◈', tone: 'ton' },
  { code: 'USDT', name: 'USDT', detail: 'Tether', symbol: '₮', tone: 'usdt' },
  { code: 'ETB', name: 'ETB', detail: 'Ethiopian birr', symbol: 'Br', tone: 'etb' },
  { code: 'USD', name: 'USD', detail: 'US dollar', symbol: '$', tone: 'usd' },
];

export default function OrbitUltraConverter() {
  const [amount, setAmount] = useState('1');
  const [asset, setAsset] = useState('TON');
  const [rate, setRate] = useState('');
  const [showRate, setShowRate] = useState(false);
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
    try { await navigator.clipboard.writeText(new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(result) + ' ' + asset); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { setCopied(false); }
  }

  return (
    <main className="ou2-simple">
      <header className="ous-brand">
        <div className="ous-mark">∞</div>
        <div><div className="ous-name">ORBIT <span>∞</span></div><div className="ous-sub">Universal Freedom Network</div></div>
      </header>

      <section className="ous-card">
        <div className="ous-eyebrow"><Sparkles size={17}/> ORBIT CONVERTER</div>
        <h2>Convert your ORB</h2>
        <p className="ous-intro">Choose an amount and where you want its value displayed.</p>

        <form onSubmit={calculate}>
          <label className="ous-label" htmlFor="ous-amount">1. How much ORB?</label>
          <div className="ous-amount">
            <input id="ous-amount" type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setCalculated(false); }} placeholder="Enter amount" required/>
            <span>ORB</span>
          </div>
          <div className="ous-presets">
            {[1, 10, 100, 1000].map(v => <button type="button" key={v} className={amount === String(v) ? 'chosen' : ''} onClick={() => { setAmount(String(v)); setCalculated(false); }}>{v.toLocaleString()}</button>)}
          </div>

          <div className="ous-label">2. Choose where to convert</div>
          <div className="ous-assets">
            {ASSETS.map(a => <button type="button" key={a.code} className={asset === a.code ? 'ous-asset selected' : 'ous-asset'} onClick={() => { setAsset(a.code); setCalculated(false); }}>
              <span className={'ous-asset-icon ' + a.tone}>{a.symbol}</span>
              <span className="ous-asset-copy"><b>{a.name}</b><small>{a.detail}</small></span>
              <span className="ous-radio">{asset === a.code ? <Check size={15}/> : null}</span>
            </button>)}
          </div>

          <button type="button" className="ous-advanced" onClick={() => setShowRate(v => !v)} aria-expanded={showRate}>
            <span><ChevronDown size={17}/> Enter an agreed exchange rate <small>(optional)</small></span>
            <CircleHelp size={17}/>
          </button>
          {showRate && <div className="ous-rate-panel">
            <label htmlFor="ous-rate">How many {asset} for 1 ORB?</label>
            <input id="ous-rate" type="number" min="0" step="any" inputMode="decimal" value={rate} onChange={e => { setRate(e.target.value); setCalculated(false); }} placeholder="Enter rate from your exchange provider"/>
            <p><Info size={14}/> No live market quote is connected yet. Enter a rate supplied by your exchange or payment provider.</p>
          </div>}

          <button className="ous-submit" type="submit" disabled={!amountOK}>Calculate value <ArrowRight size={19}/></button>
        </form>

        <section className={calculated && result !== null ? 'ous-result ready' : 'ous-result'} aria-live="polite">
          {calculated && result !== null ? <>
            <div className="ous-result-label"><Check size={17}/> Estimated conversion</div>
            <div className="ous-result-number">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(result)} <span>{asset}</span></div>
            <p>Based on your entered rate of {r} {asset} per ORB.</p>
            <button type="button" className="ous-copy" onClick={copyResult}><Copy size={15}/>{copied ? 'Copied' : 'Copy result'}</button>
          </> : <>
            <div className="ous-result-label"><Info size={17}/> Your result will appear here</div>
            <p>Enter an agreed rate above, then tap <b>Calculate value</b>.</p>
          </>}
        </section>

        <div className="ous-note"><Info size={16}/> This is a value calculation only. It does not send funds or confirm an external payment.</div>
      </section>
      <footer className="ous-footer">ORBIT ∞ <span>Simple steps. Clear value.</span></footer>
    </main>
  );
}
