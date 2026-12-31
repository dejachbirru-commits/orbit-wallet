import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, CircleAlert, Coins, Copy, Globe2, LockKeyhole, Rocket, Search, Send, ShieldCheck, Sparkles, Wallet, Zap, RefreshCw } from 'lucide-react';
import './OrbitUltraConverter.css';

const DESTINATIONS = [
  { code: 'TON', label: 'TON', symbol: '◈', color: 'ton' },
  { code: 'USDT', label: 'USDT', symbol: '₮', color: 'usdt' },
  { code: 'ETB', label: 'ETB', symbol: '◉', color: 'etb' },
  { code: 'USD', label: 'USD', symbol: '$', color: 'usd' },
];

function fmt(value, code) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(value) + ' ' + code;
}

export default function OrbitUltraConverter() {
  const [amount, setAmount] = useState('1');
  const [destination, setDestination] = useState('TON');
  const [rate, setRate] = useState('');
  const [recipient, setRecipient] = useState('');
  const [review, setReview] = useState(false);
  const [copied, setCopied] = useState(false);
  const quantity = Number(amount);
  const agreedRate = Number(rate);
  const validAmount = amount.trim() !== '' && Number.isFinite(quantity) && quantity > 0;
  const validRate = rate.trim() !== '' && Number.isFinite(agreedRate) && agreedRate > 0;
  const output = useMemo(() => validAmount && validRate ? quantity * agreedRate : NaN, [validAmount, validRate, quantity, agreedRate]);

  function prepare(event) {
    event.preventDefault();
    setReview(true);
  }

  async function copyRecipient() {
    if (!recipient.trim()) return;
    try { await navigator.clipboard.writeText(recipient.trim()); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  }

  return (
    <section className="ou2-shell">
      <header className="ou2-brandbar">
        <div className="ou2-brand">
          <div className="ou2-infinity" aria-hidden="true">∞</div>
          <div><div className="ou2-brand-name">ORBIT <span>∞</span></div><div className="ou2-brand-sub">Universal Freedom Network</div></div>
        </div>
        <div className="ou2-brand-promise">More than money...<br/>A universe of value</div>
      </header>

      <div className="ou2-tabs" aria-label="ORBIT sections">
        <div className="ou2-tab active"><ArrowLeftRight/> Converter</div>
        <div className="ou2-tab"><Wallet/> Wallet</div>
        <div className="ou2-tab"><RefreshCw/> Exchange</div>
        <div className="ou2-tab"><Send/> Transfer</div>
        <div className="ou2-tab"><span className="ou2-dots">⠿</span> More</div>
      </div>

      <div className="ou2-layout">
        <form className="ou2-convert-card" onSubmit={prepare}>
          <div className="ou2-heading"><Sparkles/><div><h2>ULTRA Number-to-Money Converter</h2><p>Convert any number to real, usable value</p></div></div>

          <label className="ou2-field-label" htmlFor="ou2-amount">1. Enter Amount</label>
          <div className="ou2-amount-row">
            <input id="ou2-amount" type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setReview(false); }} required/>
            <div className="ou2-source"><span>🌌</span> ORB <span className="ou2-chevron">▾</span></div>
          </div>

          <label className="ou2-field-label">2. Choose Destination</label>
          <div className="ou2-destinations">
            {DESTINATIONS.map(item => <button type="button" key={item.code} className={destination === item.code ? 'ou2-destination selected' : 'ou2-destination'} onClick={() => { setDestination(item.code); setRate(''); setReview(false); }}>
              <span className={'ou2-coin ' + item.color}>{item.symbol}</span>{item.label}
            </button>)}
          </div>

          <div className="ou2-extra-fields">
            <label htmlFor="ou2-rate">Agreed rate (destination units per 1 ORB)</label>
            <input id="ou2-rate" type="number" min="0" step="any" inputMode="decimal" placeholder={'Enter verified ' + destination + ' quote'} value={rate} onChange={e => { setRate(e.target.value); setReview(false); }}/>
            <label htmlFor="ou2-recipient">Recipient wallet / account</label>
            <div className="ou2-recipient-row"><input id="ou2-recipient" value={recipient} onChange={e => { setRecipient(e.target.value); setReview(false); }} placeholder="Paste destination address or account" autoComplete="off"/><button type="button" onClick={copyRecipient} aria-label="Copy recipient">{copied ? <CheckCircle2/> : <Copy/>}</button></div>
          </div>

          <label className="ou2-field-label ou2-confirm-label">3. Confirm &amp; Convert</label>
          <button className="ou2-convert-button" type="submit" disabled={!validAmount}><Rocket/> Convert Now</button>

          <div className={review && validRate ? 'ou2-result ready' : 'ou2-result'}>
            {review && validRate ? <><div className="ou2-result-title"><CheckCircle2/> Indicative conversion calculated</div><p>{quantity} ORB ≈ {agreedRate} {destination}</p><strong>→ {fmt(output, destination)}</strong><small>Quote entered by you. Not a live provider quote or completed transfer.</small></> : <><div className="ou2-result-title"><CircleAlert/> Conversion quote required</div><p>{validAmount ? 'Enter a verified rate to calculate the destination amount.' : 'Enter a valid ORB amount to begin.'}</p><strong>→ — {destination}</strong><small>ORBIT will not invent a rate or report a payment as delivered.</small></>}
          </div>
        </form>

        <aside className="ou2-side">
          <h2 className="ou2-steps-title">Simple Steps – Big Power</h2>
          <div className="ou2-steps">
            <div className="ou2-step"><span>1</span><Coins/><div><b>Enter Amount</b><p>Type the number (e.g. 1 ORB).</p></div></div>
            <div className="ou2-step"><span>2</span><Wallet/><div><b>Select Destination</b><p>Choose TON, USDT, ETB or USD.</p></div></div>
            <div className="ou2-step"><span>3</span><Search/><div><b>Confirm the Rate</b><p>Use a verified quote for the selected asset.</p></div></div>
            <div className="ou2-step"><span>4</span><Zap/><div><b>Authorize Execution</b><p>Approve the exact amount and recipient.</p></div></div>
            <div className="ou2-step"><span>5</span><Send/><div><b>External Delivery</b><p>Send through a connected, funded route.</p></div></div>
            <div className="ou2-step"><span>6</span><ShieldCheck/><div><b>Verify Receipt</b><p>Confirm delivery with the receiving network.</p></div></div>
          </div>

          <div className="ou2-receipt">
            <div className="ou2-receipt-head"><CircleAlert/> Delivery status: awaiting execution</div>
            <div className="ou2-receipt-body">
              <p><b>Amount:</b><span>{validAmount ? quantity + ' ORB' : 'Not entered'}</span></p>
              <p><b>Destination:</b><span>{destination}</span></p>
              <p><b>Recipient:</b><span className="ou2-wrap">{recipient.trim() || 'Not entered'}</span></p>
              <p><b>Transaction:</b><span>Not submitted</span></p>
              <div className="ou2-pending"><LockKeyhole/> No transfer has been submitted</div>
            </div>
            <div className="ou2-receipt-foot">ORBIT ∞ — Real Value. Verified Delivery.</div>
          </div>
        </aside>
      </div>

      <footer className="ou2-footer"><span><ShieldCheck/> Ultra Secure</span><span><Zap/> Instant interface</span><span><Globe2/> Global ready</span></footer>
    </section>
  );
}
