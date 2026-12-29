import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ArrowUpRight, Globe2, RefreshCw, ShieldCheck, Wallet, CircleAlert } from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export default function OrbitExternalTransfers() {
  const [session, setSession] = useState(null);
  const [capability, setCapability] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const activeSession = sessionData?.session;
      setSession(activeSession || null);
      if (!activeSession) throw new Error('Sign in to inspect external transfer connectivity.');
      const { data, error: invokeError } = await supabase.functions.invoke('orbit-transfer-capabilities', { method: 'GET' });
      if (invokeError) throw invokeError;
      if (!data || data.capability !== 'external_transfer_route_readiness') throw new Error('External transfer readiness response could not be validated.');
      setCapability(data);
    } catch (e) {
      setCapability(null);
      setError(e?.message || 'Could not load external transfer readiness.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => load());
    return () => subscription.unsubscribe();
  }, [load]);

  const routes = capability?.routes || [];
  const canTransfer = capability?.liveMoneyMovementEnabled === true && capability?.transferSubmissionAvailable === true;

  return <section className="orbit-ledger">
    <div className="future-hero">
      <div><span className="future-kicker">ORBIT WORLD · INTEROPERABILITY</span><h2>External value transfer</h2>
        <p>Move verified value beyond ORBIT through independently connected wallet, bank and mobile-money networks.</p></div>
      <div><Globe2 size={36}/><button type="button" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh</button></div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {busy && <div className="card"><p>Checking provider routes and transfer readiness…</p></div>}
    {!busy && capability && <>
      <div className="orbit-ledger-grid">
        <div className="card"><span className="bank-eyebrow">PROVIDER ROUTES</span><h3>{capability.routeCount} registered</h3><p className="muted">Routes currently listed in ORBIT's provider registry.</p></div>
        <div className="card"><span className="bank-eyebrow">READY FOR QUOTE REVIEW</span><h3>{capability.eligibleForProviderQuoteReview}</h3><p className="muted">Routes passing all current contract, compliance, settlement and security gates.</p></div>
      </div>
      <div className="card">
        <h3><ShieldCheck size={18}/> Transfer controls</h3>
        <p><b>Live money movement:</b> {capability.liveMoneyMovementEnabled ? 'Enabled' : 'Not enabled'}</p>
        <p><b>Provider quote:</b> {capability.quoteAvailable ? 'Available' : 'Not available'}</p>
        <p><b>Transfer submission:</b> {capability.transferSubmissionAvailable ? 'Available' : 'Not available'}</p>
        {!canTransfer && <p className="notice"><CircleAlert size={17}/> ORBIT will not debit a wallet or claim an external payout until a provider route is verified and a real settlement response can be confirmed.</p>}
      </div>
      <div className="card orbit-ledger-list">
        <h3>External network routes</h3>
        {routes.length ? routes.map(route => <article key={route.id}>
          <b>{route.provider.toUpperCase()} · {route.environment.toUpperCase()}</b>
          <span>{route.corridor.sourceCountry} / {route.corridor.sourceCurrency} → {route.corridor.destinationCountry} / {route.corridor.destinationCurrency} · {route.corridor.payoutMethod.replaceAll('_', ' ')}</span>
          <small>{route.status === 'eligible_for_provider_quote_review' ? 'Eligible for provider quote review' : 'Disabled · verification incomplete'} · Limits (minor units): {route.amountLimitsMinor.min}–{route.amountLimitsMinor.max}</small>
        </article>) : <p className="muted">No external provider routes are registered yet.</p>}
      </div>
      <div className="card">
        <h3><Wallet size={18}/> What happens next</h3>
        <ol>
          <li>Connect a real external-wallet or payout provider and establish the supported corridor.</li>
          <li>Complete provider, contract, compliance, security and settlement verification.</li>
          <li>Implement provider-backed beneficiary verification and a firm quote.</li>
          <li>Submit only after the sender confirms the exact amount, fees and recipient.</li>
          <li>Credit the recipient only after independently verifying the provider's completed transfer.</li>
        </ol>
        <p className="muted">An ORBIT internal balance is not represented as an external wallet balance. A transfer receipt is issued only after the receiving network confirms delivery.</p>
      </div>
    </>}
    <p className="muted"><ArrowUpRight size={14}/> External wallet acceptance requires a compatible receiving network or a settlement provider. ORBIT's transfer engine is designed to preserve the source and destination references and reconcile both sides.</p>
  </section>;
}
