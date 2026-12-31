import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowLeftRight, CheckCircle2, CircleAlert, ExternalLink, LockKeyhole, Sparkles, Wallet } from 'lucide-react';

const DESTINATIONS = [
  { code: 'TON', name: 'Toncoin / TON wallet' },
  { code: 'USDT', name: 'Tether USD' },
  { code: 'ETB', name: 'Ethiopian birr' },
  { code: 'USD', name: 'US dollar' },
];

function formatAmount(value, code) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(value) + ' ' + code;
}

export default function OrbitUltraConverter() {
  const [orbAmount, setOrbAmount] = useState('1');
  const [destination, setDestination] = useState('TON');
  const [rate, setRate] = useState('');
  const [wallet, setWallet] = useState('');
  const [review, setReview] = useState(false);

  const quantity = Number(orbAmount);
  const agreedRate = Number(rate);
  const valid = orbAmount.trim() !== '' && rate.trim() !== '' && Number.isFinite(quantity) && quantity > 0 && Number.isFinite(agreedRate) && agreedRate > 0;
  const output = useMemo(() => valid ? quantity * agreedRate : NaN, [valid, quantity, agreedRate]);

  function prepareReview(event) {
    event.preventDefault();
    if (!valid) return;
    setReview(true);
  }

  return (
    <section className="ou-converter">
      <header className="ou-hero">
        <div>
          <span className="ou-eyebrow">ORBIT ∞ · UNIVERSAL VALUE ENGINE</span>
          <h2>ULTRA Converter</h2>
          <p>Turn an agreed exchange quote into a clear conversion and delivery instruction.</p>
        </div>
        <div className="ou-hero-mark" aria-hidden="true"><Sparkles size={30}/></div>
      </header>

      <div className="ou-steps" aria-label="Conversion process">
        {['Enter amount', 'Agree exchange rate', 'Choose destination', 'Verify settlement'].map((label, index) => (
          <div className="ou-step" key={label}><span>{index + 1}</span><b>{label}</b></div>
        ))}
      </div>

      <form className="ou-card" onSubmit={prepareReview}>
        <div className="ou-card-heading"><span className="ou-step-number">01</span><div><h3>Conversion details</h3><p>Use a rate agreed with a real counterparty or provider.</p></div></div>

        <label htmlFor="ou-orb-amount">Amount to convert</label>
        <div className="ou-input-row"><input id="ou-orb-amount" type="number" min="0" step="any" inputMode="decimal" value={orbAmount} onChange={event => { setOrbAmount(event.target.value); setReview(false); }} required/><span className="ou-unit">ORB</span></div>

        <label htmlFor="ou-destination">Destination currency / asset</label>
        <select id="ou-destination" value={destination} onChange={event => { setDestination(event.target.value); setRate(''); setReview(false); }}>
          {DESTINATIONS.map(item => <option value={item.code} key={item.code}>{item.code} — {item.name}</option>)}
        </select>

        <label htmlFor="ou-rate">Agreed exchange rate</label>
        <div className="ou-input-row"><span className="ou-rate-prefix">1 ORB =</span><input id="ou-rate" type="number" min="0" step="any" inputMode="decimal" value={rate} onChange={event => { setRate(event.target.value); setReview(false); }} required/><span className="ou-unit">{destination}</span></div>
        <p className="ou-help">This is an entered quote, not a live market price or proof of available liquidity.</p>

        <label htmlFor="ou-wallet">Recipient wallet / account address</label>
        <input id="ou-wallet" type="text" autoComplete="off" spellCheck="false" placeholder="Paste the destination address" value={wallet} onChange={event => { setWallet(event.target.value); setReview(false); }}/>

        <div className="ou-output">
          <span>Indicative conversion result</span>
          <strong>{valid ? formatAmount(output, destination) : 'Enter a valid amount and rate'}</strong>
          <small>Before provider fees, network fees and final settlement checks.</small>
        </div>

        <button className="ou-primary" type="submit" disabled={!valid}><ArrowLeftRight size={18}/> Review conversion</button>
      </form>

      {review && <section className="ou-review" aria-live="polite">
        <div className="ou-review-title"><CheckCircle2 size={21}/><h3>Review prepared</h3></div>
        <dl><div><dt>Source</dt><dd>{formatAmount(quantity, 'ORB')}</dd></div><div><dt>Agreed rate</dt><dd>1 ORB = {agreedRate} {destination}</dd></div><div><dt>Indicative output</dt><dd>{formatAmount(output, destination)}</dd></div><div><dt>Recipient</dt><dd>{wallet.trim() || 'Not entered'}</dd></div></dl>
        <div className="ou-warning"><CircleAlert size={18}/><p><b>Not sent.</b> This first software step calculates and prepares the instruction only. A verified exchange counterparty, funded source, connected payout route and recipient confirmation are required before any real transfer can execute.</p></div>
      </section>}

      <div className="ou-security-note"><LockKeyhole size={17}/><p><b>Truthful settlement status.</b> ORBIT will show “sent” or “verified” only after the external network or payment provider independently confirms receipt.</p></div>
      <p className="ou-footnote"><Wallet size={14}/> No funds are moved by this calculator. It does not create money or silently submit transactions.</p>
    </section>
  );
}
