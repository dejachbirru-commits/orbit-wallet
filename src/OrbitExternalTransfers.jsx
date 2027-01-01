import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Globe2, RefreshCw, ShieldCheck, CircleAlert, CheckCircle2, Radio, Network, LockKeyhole } from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const label = value => String(value || '').replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase());

export default function OrbitExternalTransfers() {
  const [capability, setCapability] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData?.session) throw new Error('Sign in to inspect ORBIT external ETB connectivity.');
      const { data, error: invokeError } = await supabase.functions.invoke('orbit-transfer-capabilities', { method: 'GET' });
      if (invokeError) throw invokeError;
      if (data?.capability !== 'universal_etb_connectivity_readiness' || data?.denomination !== 'ETB' || !Array.isArray(data.protocols)) {
        throw new Error('The universal ETB capability response could not be verified.');
      }
      setCapability(data);
    } catch (e) {
      setCapability(null);
      setError(e?.message || 'Could not load external payment network readiness.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => load());
    const timer = window.setInterval(load, 30000);
    return () => { subscription.unsubscribe(); window.clearInterval(timer); };
  }, [load]);

  return <section className="orbit-ledger">
    <div className="future-hero">
      <div><span className="future-kicker">ORBIT · UNIVERSAL ETB CONNECTIVITY</span><h2>External ETB payments</h2>
        <p>One ETB execution centre for Ethiopian banks, mobile money and supported international payment corridors.</p></div>
      <div><Globe2 size={36}/><button type="button" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh networks</button></div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {busy && <div className="card"><p>Discovering registered payment protocols and checking live route gates…</p></div>}
    {!busy && capability && <>
      <div className="orbit-ledger-grid">
        <div className="card"><span className="bank-eyebrow">REGISTERED ROUTES</span><h3>{capability.routeCount}</h3><p className="muted">Provider routes found in the live registry.</p></div>
        <div className="card"><span className="bank-eyebrow">VERIFIED PRODUCTION ROUTES</span><h3>{capability.liveRouteCount}</h3><p className="muted">Routes passing every production gate.</p></div>
      </div>
      <div className="card">
        <h3><ShieldCheck size={18}/> Execution readiness</h3>
        <p><b>Live external money movement:</b> {capability.liveMoneyMovementEnabled ? 'A verified route exists' : 'Not enabled'}</p>
        <p><b>Firm provider quote:</b> {capability.quoteAvailable ? 'Available' : 'Not available'}</p>
        <p><b>Transfer submission:</b> {capability.transferSubmissionAvailable ? 'Available' : 'Not available'}</p>
        <p className="notice"><CircleAlert size={17}/> ORBIT will only reserve or debit ETB after the recipient, provider quote, fees, route and transaction authorization have been verified. A request is not a settlement.</p>
      </div>
      <div className="card orbit-ledger-list">
        <h3><Network size={18}/> Universal protocol registry</h3>
        {(capability.protocols || []).map(protocol => <article key={protocol.id}>
          <b>{protocol.name}</b>
          <span>{label(protocol.family)} · {protocol.currency}</span>
          <small><b>Status:</b> {label(protocol.status)} · <b>Integration:</b> {label(protocol.integration)}</small>
        </article>)}
      </div>
      <div className="card orbit-ledger-list">
        <h3><Radio size={18}/> Registered provider routes</h3>
        {(capability.routes || []).length ? capability.routes.map(route => <article key={route.id}>
          <b>{label(route.provider)} · {label(route.environment)}</b>
          <span>{route.corridor.sourceCountry} / {route.corridor.sourceCurrency} → {route.corridor.destinationCountry} / {route.corridor.destinationCurrency} · {label(route.corridor.payoutMethod)}</span>
          <small><b>Route state:</b> {label(route.status)} · <b>Checks:</b> {Object.entries(route.gates || {}).map(([k,v]) => k + ': ' + (v ? 'pass' : 'pending')).join(' · ')}</small>
        </article>) : <p className="muted">No provider routes are registered.</p>}
      </div>
      <div className="card">
        <h3><LockKeyhole size={18}/> Autonomous execution safeguards</h3>
        <ul>
          <li>Protocol discovery and route health inspection.</li>
          <li>Provider-specific adapters with strict input and response validation.</li>
          <li>Idempotent execution, duplicate protection and durable execution records.</li>
          <li>Independent provider settlement verification before final wallet posting.</li>
          <li>Automatic reconciliation and safe handling of ambiguous provider outcomes.</li>
        </ul>
        <p className="muted">{capability.note}</p>
      </div>
    </>}
    <p className="muted"><CheckCircle2 size={14}/> Displayed connectivity comes from the live ORBIT capability registry. No external payment is reported as completed without settlement evidence.</p>
  </section>;
}
