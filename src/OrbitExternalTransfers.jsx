import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Globe2, RefreshCw, ShieldCheck, CircleAlert, CheckCircle2, Radio, Network, LockKeyhole, Cpu, Send, Search, Wallet } from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const label = value => String(value || '').replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase());
const money = minor => (Number(minor || 0) / 100).toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function OrbitExternalTransfers() {
  const [capability, setCapability] = useState(null);
  const [supervision, setSupervision] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [accountOrWallet, setAccountOrWallet] = useState('');
  const [bankSlug, setBankSlug] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('bank_account');
  const [providerCode, setProviderCode] = useState('chapa');
  const [purpose, setPurpose] = useState('Personal payment');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [providerBalance, setProviderBalance] = useState(null);
  const [paymentKey, setPaymentKey] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData?.session) throw new Error('Sign in to inspect ORBIT external ETB connectivity.');
      const [{ data, error: invokeError }, { data: accountRows, error: accountError }, { data: supervisorData, error: supervisorError }] = await Promise.all([
        supabase.functions.invoke('orbit-oupp-gateway', { body: { action: 'capabilities' } }),
        supabase.from('orbit_accounts').select('id,name,currency_code,status,account_type,account_class').eq('currency_code','ETB').eq('status','active').in('account_type',['personal','business']).eq('account_class','liability'),
        supabase.functions.invoke('orbit-route-supervisor', { body: { action: 'supervise' } })
      ]);
      if (invokeError) throw invokeError;
      if (accountError) throw accountError;
      setSupervision(supervisorError ? { error: supervisorError.message || 'Supervisor check unavailable' } : supervisorData || null);
      if (data?.protocol !== 'OUPP/1.0' || !Array.isArray(data.routes)) throw new Error('The ORBIT Universal Payment Protocol response could not be verified.');
      const owned = (accountRows || []).filter(x => x.currency_code === 'ETB');
      setCapability(data);
      setAccounts(owned);
      setSelectedAccount(current => owned.some(x => x.id === current) ? current : (owned[0]?.id || ''));
      if (data.provider_credentials_ready) {
        const [{ data: bankData }, { data: balanceData }] = await Promise.all([
          supabase.functions.invoke('orbit-oupp-gateway', { body: { action: 'payout_banks' } }),
          supabase.functions.invoke('orbit-oupp-gateway', { body: { action: 'chapa_balance' } })
        ]);
        setBanks(bankData?.banks || []);
        setProviderBalance(balanceData || null);
      }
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
  const selectedRoute = routes.find(r => r.provider_code === providerCode && r.payout_method === payoutMethod && r.environment === 'production');
  const providerCanSubmit = providerCode === 'chapa' ? capability?.execution_enabled === true :
    providerCode === 'santimpay' ? selectedRoute?.production_ready === true && capability?.adapter_health?.santimpay?.merchant_id_ready === true && capability?.adapter_health?.santimpay?.private_key_ready === true : false;
  const amountMinor = useMemo(() => {
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return 0;
    const value = Math.round(Number(amount) * 100);
    return Number.isSafeInteger(value) ? value : 0;
  }, [amount]);

  const submit = async event => {
    event.preventDefault();
    setError(''); setResult(null);
    if (!providerCanSubmit) { setError('The selected provider route is not yet approved, connected and funded for production.'); return; }
    if (!selectedAccount || amountMinor < 100 || !beneficiaryName.trim() || !accountOrWallet.trim() || !bankSlug.trim() || !confirmed) {
      setError('Complete the payment details and confirm the payment instruction.'); return;
    }
    setSubmitting(true);
    try {
      const now = new Date();
      const idempotencyKey = paymentKey || crypto.randomUUID().replaceAll('-','');
      if (!paymentKey) setPaymentKey(idempotencyKey);
      const instruction = {
        protocol: '1.0',
        instructionId: crypto.randomUUID(),
        idempotencyKey,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
        amountMinor: String(amountMinor),
        currency: 'ETB',
        rail: payoutMethod === 'mobile_wallet' ? 'mobile_money' : 'bank_transfer',
        purpose,
        beneficiary: { name: beneficiaryName.trim(), accountOrWalletRef: accountOrWallet.trim(), country: 'ET', bankSlug }
      };
      const { data, error: invokeError } = await supabase.functions.invoke('orbit-oupp-gateway', {
        body: { action: 'route_instruction', instruction, sourceAccountId: selectedAccount, payoutMethod, providerCode, confirmExecution: true },
        headers: { 'Idempotency-Key': idempotencyKey }
      });
      if (invokeError) throw invokeError;
      setResult(data);
      if (data?.error) setError(data.message || data.detail || data.error);
      setConfirmed(false);
    } catch (e) {
      setError(e?.message || 'Payment request could not be submitted.');
    } finally { setSubmitting(false); }
  };

  const verify = async () => {
    if (!result?.transfer_id) return;
    setSubmitting(true); setError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('orbit-oupp-gateway', {
        body: { action: result.provider_code === 'santimpay' ? 'santimpay_status' : 'verify_payout', transferId: result.transfer_id }
      });
      if (invokeError) throw invokeError;
      setResult(data);
      if (['paid','failed','reversed','cancelled'].includes(data?.status)) setPaymentKey('');
    } catch (e) { setError(e?.message || 'Could not verify payout status.'); }
    finally { setSubmitting(false); }
  };

  return <section className="orbit-ledger">
    <div className="future-hero">
      <div><span className="future-kicker">ORBIT · UNIVERSAL PAYMENT PROTOCOL 1.0</span><h2>ORBIT Universal Payment Gateway</h2>
        <p>ORBIT-owned ETB payment instructions, provider routing and independently verified settlement.</p></div>
      <div><Globe2 size={36}/><button type="button" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh networks</button></div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {busy && <div className="card"><p>Discovering registered network routes through OUPP…</p></div>}
    {!busy && capability && <>
      <div className="orbit-ledger-grid">
        <div className="card"><span className="bank-eyebrow">REGISTERED ROUTES</span><h3>{capability.route_count}</h3><p className="muted">Provider routes in ORBIT's live registry.</p></div>
        <div className="card"><span className="bank-eyebrow">PRODUCTION-READY ROUTES</span><h3>{capability.production_ready_count}</h3><p className="muted">Routes passing contract, compliance, security and settlement checks.</p></div>
      </div>

      <div className="card">
        <h3><Cpu size={18}/> Adaptive route enablement engine</h3>
        <p><b>Supervisor:</b> {supervision?.engine || 'Awaiting supervisor result'}</p>
        <p><b>Routes evaluated:</b> {supervision?.route_count ?? '—'} · <b>Automatically enabled:</b> {supervision?.enabled_count ?? 0}</p>
        <p><b>Background safety sweep:</b> Active · every minute</p>
        {supervision?.run_id && <p><b>Supervisor run:</b> {supervision.run_id}</p>}
        {supervision?.decisions?.map(item => <p key={item.route_id}>
          <b>{label(item.provider_code)} · {label(item.payout_method)}:</b> {label(item.state)}
          {item.reasons?.length ? ` · ${item.reasons.map(label).join('; ')}` : ''}
        </p>)}
        {supervision?.error && <p className="muted">Supervisor refresh: {supervision.error}</p>}
        <p className="muted">The engine probes provider connectivity and reconciled float, then enables only routes whose recorded provider, regulatory, security and settlement evidence is complete. It never changes customer balances or posted journals.</p>
      </div>

      <div className="card">
        <h3><Cpu size={18}/> Independent ORBIT gateway</h3>
        <p><b>Protocol:</b> OUPP/1.0</p>
        <p><b>Capability discovery:</b> Live</p>
        <p><b>Chapa production adapter:</b> Connected to the gateway</p>
        <p><b>SantimPay production adapter:</b> {label(capability.adapter_health?.santimpay?.connectivity || 'unknown')} · static egress and merchant activation required</p>
        {capability.adapter_health && Object.entries(capability.adapter_health).map(([provider, health]) => <p key={provider}>
          <b>{label(provider)} adapter health:</b> {label(health.connectivity || 'unknown')}
          {health.destination_count != null ? ` · ${health.destination_count} supported destinations` : ''}
          {health.reason ? ` · ${health.reason}` : ''}
        </p>)} 
        <p><b>Live credentials:</b> {capability.provider_credentials_ready ? 'Detected' : 'Not configured'}</p>
        <p><b>Production route approval:</b> {capability.chapa_route_ready ? 'Approved' : 'Disabled / pending'}</p>
        <p><b>Payment submission:</b> {providerCanSubmit ? 'Available for selected provider' : 'Waiting for selected provider activation'}</p>
        {capability.liquidity_readiness && <p><b>Verified Chapa clearing float:</b> {money(capability.liquidity_readiness.available_verified_float_minor)} ETB · <b>Snapshot:</b> {capability.liquidity_readiness.snapshot_fresh ? 'Fresh' : 'Not yet verified'}</p>}
        {providerBalance && <p><b>Chapa live available ETB:</b> {money(providerBalance.available_minor)} · <b>Provider ledger:</b> {money(providerBalance.ledger_minor)}</p>}
        <p className="notice"><CircleAlert size={17}/> Payouts require an approved provider route, provider credentials, funded and reconciled provider clearing float, beneficiary validation and transaction authorization.</p>
      </div>

      <div className="card">
        <h3><Send size={18}/> External ETB payment</h3>
        <form onSubmit={submit} className="orbit-payment-form">
          <label>Pay from
            <select value={selectedAccount} onChange={e=>{setSelectedAccount(e.target.value);setPaymentKey('');}} required>
              <option value="">Select ETB wallet</option>
              {accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>Amount (ETB)
            <input inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setPaymentKey('');}} placeholder="0.00" required/>
          </label>
          <label>Payment network
            <select value={providerCode} onChange={e=>{setProviderCode(e.target.value);setPaymentKey('');setBankSlug('');}}>
              <option value="chapa">Chapa</option>
              <option value="santimpay">SantimPay</option>
            </select>
          </label>
          <label>Destination type
            <select value={payoutMethod} onChange={e=>{setPayoutMethod(e.target.value);setBankSlug('');setPaymentKey('');}}>
              <option value="bank_account">Bank account</option>
              <option value="mobile_wallet">Mobile wallet</option>
            </select>
          </label>
          <label>Bank / wallet provider slug
            {providerCode === 'chapa' && banks.length ? <select value={bankSlug} onChange={e=>{setBankSlug(e.target.value);setPaymentKey('');}} required>
              <option value="">Select supported destination</option>
              {banks.map((bank,i)=><option key={bank.bank_slug || bank.slug || i} value={bank.bank_slug || bank.slug}>{bank.bank_name || bank.name || bank.bank_slug || bank.slug}</option>)}
            </select> : <input value={bankSlug} onChange={e=>setBankSlug(e.target.value)} placeholder="Provider slug (e.g. telebirr)" required/>}
          </label>
          <label>Beneficiary name
            <input value={beneficiaryName} onChange={e=>{setBeneficiaryName(e.target.value);setPaymentKey('');}} autoComplete="name" required/>
          </label>
          <label>Account number / wallet number
            <input value={accountOrWallet} onChange={e=>{setAccountOrWallet(e.target.value);setPaymentKey('');}} autoComplete="off" required/>
          </label>
          <label>Payment purpose
            <input value={purpose} onChange={e=>{setPurpose(e.target.value);setPaymentKey('');}} maxLength={255} required/>
          </label>
          <label className="orbit-confirm-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm the recipient, destination and amount.</label>
          <button type="submit" disabled={submitting || busy || !providerCanSubmit || !confirmed}><Send size={16}/> {submitting ? 'Processing…' : 'Submit ETB payment'}</button>
        </form>
        {!providerCanSubmit && <p className="muted">{providerCode === 'santimpay' ? 'SantimPay payout activation, registered static egress IP, approved route and verified provider float are still required.' : 'Payment submission remains safely disabled until Chapa production approval and funded settlement backing are recorded.'}</p>}
        {result && <div className="notice" role="status">
          <b>Payment status: {label(result.status || 'unknown')}</b>
          {result.transfer_id && <p>ORBIT reference: {result.transfer_id}</p>}
          {result.provider && <p>Provider: {label(result.provider)}</p>}
          {result.provider_reference && <p>Provider reference: {result.provider_reference}</p>}
          {result.settlement_journal_id && <p>Settlement journal: {result.settlement_journal_id}</p>}
          {['processing','needs_review'].includes(result.status) && <button type="button" onClick={verify} disabled={submitting}><Search size={15}/> Verify status</button>}
        </div>}
      </div>

      <div className="card orbit-ledger-list">
        <h3><Network size={18}/> Network route registry</h3>
        {routes.length ? routes.map(route => <article key={route.id}>
          <b>{label(route.provider_code)} · {label(route.environment)}</b>
          <span>{route.source_country} / {route.source_currency} → {route.destination_country} / {route.destination_currency} · {label(route.payout_method)}</span>
          <small><b>Route:</b> {label(route.route_status)} · <b>Contract:</b> {label(route.contract_status)} · <b>Regulatory:</b> {label(route.regulatory_status)} · <b>Compliance:</b> {label(route.compliance_status)} · <b>Security:</b> {label(route.security_status)} · <b>Settlement:</b> {label(route.settlement_status)}</small>
          <small><b>Production readiness:</b> {route.production_ready ? 'Passed' : 'Not passed'}</small>
        </article>) : <p className="muted">No provider routes are registered.</p>}
      </div>
      <div className="card">
        <h3><LockKeyhole size={18}/> Autonomous execution safeguards</h3>
        <ul>
          <li>Transaction-specific confirmation and AAL2 authentication.</li>
          <li>Stable idempotency keys and atomic wallet/provider-float reservation.</li>
          <li>Provider-specific balance reconciliation and supported destination validation.</li>
          <li>Provider verification before ledger settlement; signed webhook verification.</li>
          <li>Immutable posted journals and separate reversal entries.</li>
        </ul>
      </div>
    </>}
    <p className="muted"><CheckCircle2 size={14}/> ORBIT reports a payment as settled only after independent provider settlement evidence is verified.</p>
  </section>;
}
