import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Globe2, RefreshCw, ShieldCheck, CircleAlert, CheckCircle2, Radio, Network, LockKeyhole, Cpu } from 'lucide-react';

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
      const { data, error: invokeError } = await supabase.functions.invoke('orbit-oupp-gateway', {
        body: { action: 'capabilities' },
        headers: { 'Content-Type': 'application/json' }
      });
      if (invokeError) throw invokeError;
      if (data?.protocol !== 'OUPP/1.0' || !Array.isArray(data.routes)) {
        throw new Error('The ORBIT Universal Payment Protocol response could not be verified.');
      }
      setCapability(data);
    } catch (e) {
      setCapability(null);
      setError(e?.message || 'Could not load ORBIT payment gateway readiness.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => load());
    const timer = window.setInterval(load, 30000);
    return () => { subscription.unsubscribe(); window.clearInterval(timer); };
  }, [load]);

  const routes = capability?.routes || [];
  return <section className="orbit-ledger">
    <div className="future-hero">
      <div><span className="future-kicker">ORBIT · UNIVERSAL PAYMENT PROTOCOL 1.0</span><h2>ORBIT Universal Payment Gateway</h2>
        <p>ORBIT-owned ETB payment instructions, protocol translation, provider routing and settlement-proof orchestration.</p></div>
      <div><Globe2 size={36}/><button type="button" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh networks</button></div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {busy && <div className="card"><p>Discovering registered network routes through OUPP…</p></div>}
    {!busy && capability && <>
      <div className="orbit-ledger-grid">
        <div className="card"><span className="bank-eyebrow">REGISTERED ROUTES</span><h3>{capability.route_count}</h3><p className="muted">Provider routes in ORBIT's live registry.</p></div>
        <div className="card"><span className="bank-eyebrow">PRODUCTION-READY ROUTES</span><h3>{capability.production_ready_count}</h3><p className="muted">Routes passing all contract, compliance, security and settlement gates.</p></div>
      </div>
      <div className="card">
        <h3><Cpu size={18}/> Independent ORBIT gateway</h3>
        <p><b>Protocol:</b> OUPP/1.0</p>
        <p><b>Authenticated session:</b> Verified</p>
        <p><b>Capability discovery:</b> Live</p>
        <p><b>External payment submission:</b> {capability.execution_enabled ? 'Enabled' : 'Not enabled'}</p>
        <p className="notice"><CircleAlert size={17}/> The gateway is active and independently operated by ORBIT. No payment is submitted until a provider adapter, production credentials, beneficiary validation, live quote, transaction authorization and independent settlement proof are configured.</p>
      </div>
      <div className="card orbit-ledger-list">
        <h3><Network size={18}/> ORBIT protocol layers</h3>
        {[
          ['OUPP instruction envelope','Standardized ETB amount, beneficiary, rail, expiry and idempotency.'],
          ['Capability registry','Discovers provider routes and evaluates their production readiness.'],
          ['Adapter runtime contract','Defines beneficiary validation, quote, submit and settlement verification.'],
          ['Execution state machine','Separates validation, authorization, submission, provider acceptance and settlement.'],
          ['Settlement proof','Requires provider reference and independently verifiable final status.']
        ].map(([name,description])=><article key={name}><b>{name}</b><span>{description}</span></article>)}
      </div>
      <div className="card orbit-ledger-list">
        <h3><Radio size={18}/> Network route registry</h3>
        {routes.length ? routes.map(route => <article key={route.id}>
          <b>{label(route.provider_code)} · {label(route.environment)}</b>
          <span>{route.source_country} / {route.source_currency} → {route.destination_country} / {route.destination_currency} · {label(route.payout_method)}</span>
          <small><b>Route:</b> {label(route.route_status)} · <b>Contract:</b> {label(route.contract_status)} · <b>Regulatory:</b> {label(route.regulatory_status)} · <b>Compliance:</b> {label(route.compliance_status)} · <b>Security:</b> {label(route.security_status)} · <b>Settlement proof:</b> {label(route.settlement_status)}</small>
          <small><b>Production readiness:</b> {route.production_ready ? 'Passed' : 'Not passed'}</small>
        </article>) : <p className="muted">No provider routes are registered.</p>}
      </div>
      <div className="card">
        <h3><LockKeyhole size={18}/> Autonomous execution safeguards</h3>
        <ul>
          <li>Stable idempotency keys and replay-resistant instruction validation.</li>
          <li>Integer minor-unit amounts; ETB values use santim.</li>
          <li>Separate provider acceptance from final settlement.</li>
          <li>Ambiguous timeouts require status reconciliation, never blind resubmission.</li>
          <li>Posted ledger entries remain immutable; reversals require separate records.</li>
        </ul>
        <p className="muted">{capability.reason}</p>
      </div>
    </>}
    <p className="muted"><CheckCircle2 size={14}/> ORBIT reports a payment as settled only after independent provider settlement evidence is verified.</p>
  </section>;
}
