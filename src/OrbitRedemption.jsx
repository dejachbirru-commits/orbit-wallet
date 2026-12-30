import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Banknote, Clock3, Info, RefreshCw, XCircle, ShieldCheck } from 'lucide-react';
import { parseMinorUnits, formatMinorUnits } from './money.js';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const decimals = code => code === 'JPY' ? 0 : 2;
const amountText = (minor, code) => {
  try { return formatMinorUnits(minor, decimals(code)); } catch { return '—'; }
};
const available = account => {
  try { return BigInt(account.total_credits_minor || 0) - BigInt(account.total_debits_minor || 0); }
  catch { return 0n; }
};
const statusLabel = value => String(value || '').replaceAll('_', ' ');
const canCancel = status => ['pending_route','pending_backing','queued_for_review'].includes(status);

export default function OrbitRedemption() {
  const [accounts, setAccounts] = useState([]);
  const [requests, setRequests] = useState([]);
  const [executionIntegrity, setExecutionIntegrity] = useState(null);
  const [integrityError, setIntegrityError] = useState('');
  const [enablerReadiness, setEnablerReadiness] = useState(null);
  const [orbRate, setOrbRate] = useState(null);
  const [orbRateStatus, setOrbRateStatus] = useState('unset');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [country, setCountry] = useState('ET');
  const [method, setMethod] = useState('mobile_money');
  const [beneficiaryRef, setBeneficiaryRef] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [authUser, setAuthUser] = useState(null);
  const [aal, setAal] = useState('aal1');
  const [totpFactor, setTotpFactor] = useState(null);
  const [totpChallenge, setTotpChallenge] = useState(null);
  const [totpCode, setTotpCode] = useState('');

  const selected = accounts.find(a => a.account_id === accountId);
  const spendable = selected ? available(selected) : 0n;
  const estimatedEtbMinor = (() => {
    if (selected?.currency_code !== 'ORB' || !orbRate || !amount.trim()) return null;
    try {
      const orbMinor = parseMinorUnits(amount, 2);
      if (orbMinor <= 0n) return null;
      // ETB 2.50 per ORB: 250 ETB cents per 100 ORB minor units.
      return (orbMinor * 250n + 50n) / 100n;
    } catch { return null; }
  })();

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data: userData, error: userError } = await db.auth.getUser();
      if (userError || !userData?.user) throw new Error('Your ORBIT session has expired. Sign in again.');
      setAuthUser(userData.user);
      const { data: assurance, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      setAal(assurance?.currentLevel || 'aal1');
      const { data: factors, error: factorError } = await db.auth.mfa.listFactors();
      if (factorError) throw factorError;
      setTotpFactor((factors?.totp || []).find(f => f.status === 'verified') || null);
      const [{ data: walletRows, error: walletError }, { data: requestRows, error: requestError }, { data: currencyRows, error: currencyError }] = await Promise.all([
        db.from('orbit_account_balances')
          .select('account_id,owner_id,name,account_type,account_class,normal_balance,currency_code,status,total_credits_minor,total_debits_minor')
          .eq('owner_id',userData.user.id).eq('status','active').order('name'),
        db.from('orbit_redemption_requests')
          .select('id,owner_id,wallet_account_id,currency_code,amount_minor,destination_country,payout_method,status,status_reason,created_at,updated_at')
          .eq('owner_id',userData.user.id).order('created_at',{ascending:false}).limit(50),
        db.from('orbit_currency_registry')
          .select('redemption_reference_currency,redemption_reference_rate,redemption_reference_status')
          .eq('currency_code','ORB').maybeSingle()
      ]);
      if (walletError) throw walletError;
      if (requestError) throw requestError;
      if (currencyError) throw currencyError;
      setOrbRate(currencyRows?.redemption_reference_currency === 'ETB' ? Number(currencyRows.redemption_reference_rate) : null);
      setOrbRateStatus(currencyRows?.redemption_reference_status || 'unset');
      setAccounts((walletRows || []).filter(a => a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit'));
      setRequests(requestRows || []);
      const { data: integrityData, error: integrityFetchError } = await db.functions.invoke('orbit-execution-integrity', { method: 'GET' });
      if (integrityFetchError) { setIntegrityError(integrityFetchError.message || 'Integrity snapshot unavailable.'); }
      else { setExecutionIntegrity(integrityData?.snapshot || null); setIntegrityError(''); }
      const { data: enablerData, error: enablerError } = await db.functions.invoke('orbit-redemption-enabler', { body: { action: 'inspect' } });
      if (enablerError) setEnablerReadiness({ error: enablerError.message || 'Live execution readiness unavailable.' });
      else setEnablerReadiness(enablerData?.readiness || null);
    } catch (e) { setError(e.message || 'Could not load redemption workspace.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const positiveAccounts = useMemo(() => accounts.filter(a => available(a) > 0n), [accounts]);

  async function verifyAuthenticator() {
    setBusy(true); setError(''); setNotice('');
    try {
      if (!totpFactor) throw new Error('No verified authenticator is enrolled. Open Security to enroll one first.');
      let challengeId = totpChallenge;
      if (!challengeId) {
        const { data, error: challengeError } = await db.auth.mfa.challenge({ factorId: totpFactor.id });
        if (challengeError) throw challengeError;
        challengeId = data.id; setTotpChallenge(challengeId);
      }
      const { error: verifyError } = await db.auth.mfa.verify({ factorId: totpFactor.id, challengeId, code: totpCode.trim() });
      if (verifyError) throw verifyError;
      setTotpCode(''); setTotpChallenge(null);
      const { data, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      setAal(data?.currentLevel || 'aal1');
      if (data?.currentLevel !== 'aal2') throw new Error('Authenticator verification did not elevate this session to AAL2.');
      setNotice('Authenticator verified. This session now has AAL2 assurance.');
    } catch (e) { setError(e.message || 'Authenticator verification failed.'); }
    finally { setBusy(false); }
  }

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (!authUser) throw new Error('Sign in again to continue.');
      const { data: assuranceNow, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assuranceNow?.currentLevel !== 'aal2') throw new Error(totpFactor ? 'Verify your authenticator code before submitting this redemption.' : 'Redemption requires a verified authenticator. Enroll one in ORBIT Security, then return here.');
      if (!selected) throw new Error('Choose a wallet account.');
      if (!/^[A-Z]{2}$/.test(country)) throw new Error('Use a two-letter uppercase destination country code.');
      if (!beneficiaryRef.trim()) throw new Error('Enter a provider-issued beneficiary reference.');
      const minor = parseMinorUnits(amount, decimals(selected.currency_code));
      if (minor > spendable) throw new Error('The request exceeds the current posted wallet balance.');
      const { data, error: rpcError } = await db.rpc('orbit_create_redemption_request', {
        p_wallet_account_id: selected.account_id,
        p_amount_minor: minor.toString(),
        p_destination_country: country,
        p_payout_method: method,
        p_beneficiary_reference: beneficiaryRef.trim()
      });
      if (rpcError) throw rpcError;
      setAmount(''); setBeneficiaryRef('');
      setNotice('Redemption request recorded. Check its status below; this does not mean a payout has been sent.');
      await load();
    } catch (e) { setError(e.message || 'Could not submit redemption request.'); }
    finally { setBusy(false); }
  }

  async function executeRedemption(id) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: executeError } = await db.functions.invoke('orbit-redemption-enabler', { body: { action: 'execute', redemption_request_id: id } });
      if (executeError) throw executeError;
      if (data?.error) throw new Error(data.error);
      setNotice(data?.message || 'Execution request processed. Independent settlement proof is still required.');
      await load();
    } catch (e) { setError(e.message || 'ORBIT execution could not proceed.'); }
    finally { setBusy(false); }
  }

  async function cancel(id) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await db.rpc('orbit_cancel_redemption_request',{p_request_id:id});
      if (rpcError) throw rpcError;
      if (!data) throw new Error('This request can no longer be cancelled.');
      setNotice('Redemption request cancelled.');
      await load();
    } catch (e) { setError(e.message || 'Could not cancel request.'); }
    finally { setBusy(false); }
  }

  return <section className="orbit-redemption">
    <div className="orbit-redemption-hero">
      <div><small>ORBIT TREASURY WORKFLOW</small><h2>Redemption desk</h2><p>Request a payout from an eligible wallet and track the treasury review.</p></div>
      <Banknote size={34}/>
    </div>
    {error && <p className="orbit-redemption-alert error" role="alert">{error}</p>}
    <div className="card orbit-redemption-form" aria-live="polite">
      <div className="orbit-redemption-heading"><ShieldCheck size={19}/><div><h3>ORBIT network execution integrity</h3><p>Live network-wide control snapshot · refreshed with this workspace</p></div></div>
      {integrityError && <p className="orbit-redemption-alert error">{integrityError}</p>}
      {!executionIntegrity && !integrityError && <p className="muted">Loading verified execution snapshot…</p>}
      {executionIntegrity && <>
        <div className="orbit-redemption-grid">
          <div><small>Existing ORB supply</small><p><b>{Number(executionIntegrity.existing_orb_supply || 0).toLocaleString()} ORB</b></p></div>
          <div><small>Verified ETB backing</small><p><b>ETB {Number(executionIntegrity.verified_etb || 0).toLocaleString()}</b></p></div>
          <div><small>Fundable ORB</small><p><b>{Number(executionIntegrity.currently_fundable_orb || 0).toLocaleString()} ORB</b></p></div>
          <div><small>Qualified live payout routes</small><p><b>{executionIntegrity.qualified_live_routes ?? 0}</b></p></div>
          <div><small>Independent settlement signers</small><p><b>{executionIntegrity.independent_signers ?? 0}</b></p></div>
          <div><small>Verified settlement proofs</small><p><b>{executionIntegrity.verified_settlement_proofs ?? 0}</b></p></div>
          <div><small>Requests awaiting reconciliation</small><p><b>{executionIntegrity.payout_attempts_needing_reconciliation ?? 0}</b></p></div>
          <div><small>Governance blockers</small><p><b>{executionIntegrity.governance_blocker_count ?? 0}</b></p></div>
        </div>
        <p className="orbit-redemption-notice"><Info size={18}/><span>Redemption: {executionIntegrity.partial_redemption_enabled ? 'funded partial redemption conditions currently satisfied' : 'not enabled — verified backing, production route, signer and governance conditions remain incomplete'}. Rate ETB {Number(executionIntegrity.indicative_etb_rate || 0).toFixed(2)} is indicative. Snapshot time: {new Date(executionIntegrity.observed_at).toLocaleString()}.</span></p>
      </>}
      {enablerReadiness && <div className="orbit-redemption-notice"><Info size={18}/><span>Live redemption enabler: {enablerReadiness.error || (enablerReadiness.partial_redemption_enabled ? 'execution gates satisfied' : `blocked — ${enablerReadiness.primary_blocker || 'capacity unavailable'}`)}. Verified reserves ETB {Number(enablerReadiness.verified_etb || 0).toLocaleString()}; fundable ORB {Number(enablerReadiness.max_fundable_orb_units || 0).toLocaleString()}; qualified routes {enablerReadiness.qualified_live_routes ?? 0}; independent signers {enablerReadiness.independent_signers ?? 0}.</span></div>}
    </div>

    {notice && <p className="orbit-redemption-alert success" role="status">{notice}</p>}
    <div className="orbit-redemption-notice"><Info size={18}/><span>Submitting a request does not debit your wallet or send cash. Settlement requires verified reserves, a live production payout route and treasury confirmation. Session assurance: {aal === 'aal2' ? 'Authenticator verified (AAL2)' : 'Standard sign-in (AAL1)'}.</span></div>
    {aal !== 'aal2' && <div className="card orbit-redemption-form"><h3>Confirm your identity</h3>{totpFactor ? <><label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" value={totpCode} onChange={e=>setTotpCode(e.target.value.replace(/\D/g,'').slice(0,8))} placeholder="6-digit code"/></label><button type="button" disabled={busy || totpCode.length < 6} onClick={verifyAuthenticator}>{busy ? 'Verifying…' : 'Verify authenticator'}</button></> : <p className="muted">No verified authenticator is enrolled. Enroll an authenticator in ORBIT Security before submitting a redemption request.</p>}</div>}

    <form className="card orbit-redemption-form" onSubmit={submit}>
      <div className="orbit-redemption-heading"><ShieldCheck size={19}/><div><h3>New redemption request</h3><p>Use a provider-issued beneficiary reference. Do not enter a password, PIN, card number or full bank credentials.</p></div></div>
      <label>Wallet account
        <select value={accountId} onChange={e => setAccountId(e.target.value)} required>
          <option value="">Choose wallet</option>
          {positiveAccounts.map(a => <option key={a.account_id} value={a.account_id}>{a.currency_code} · {a.name} · Available {amountText(available(a),a.currency_code)}</option>)}
        </select>
      </label>
      {selected && <p className="orbit-redemption-balance">Available posted balance: <b>{amountText(spendable,selected.currency_code)} {selected.currency_code}</b></p>}
      {selected?.currency_code === 'ORB' && <div className="orbit-redemption-notice"><Info size={18}/><span>Indicative reference: 1 ORB = ETB {orbRate?.toFixed(2) || '—'}. {orbRateStatus === 'indicative' ? 'This is a reference quote only, not a guaranteed payout.' : 'Reference rate is not currently available.'} {estimatedEtbMinor !== null ? `Estimated value: ETB ${amountText(estimatedEtbMinor,'ETB')}.` : ''} Actual redemption remains subject to verified reserves and an eligible production payout route.</span></div>}
      <div className="orbit-redemption-grid">
        <label>Amount
          <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" required/>
        </label>
        <label>Destination country
          <input value={country} onChange={e => setCountry(e.target.value.toUpperCase())} maxLength={2} placeholder="ET" required/>
        </label>
        <label>Payout method
          <select value={method} onChange={e => setMethod(e.target.value)}>
            <option value="mobile_money">Mobile money</option>
            <option value="bank_transfer">Bank transfer</option>
          </select>
        </label>
        <label>Beneficiary reference
          <input value={beneficiaryRef} onChange={e => setBeneficiaryRef(e.target.value)} maxLength={160} placeholder="Provider-issued reference" required/>
        </label>
      </div>
      <button type="submit" disabled={busy || loading || !positiveAccounts.length}>{busy ? 'Submitting…' : 'Submit redemption request'}</button>
      {!positiveAccounts.length && <small className="muted">No positive posted wallet balances are currently available for redemption requests.</small>}
    </form>

    <div className="orbit-redemption-list-head"><div><small>REQUEST HISTORY</small><h3>Your redemption requests</h3></div><button type="button" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Refresh</button></div>
    {loading ? <p className="card">Loading redemption history…</p> : requests.length === 0 ? <div className="card orbit-redemption-empty"><Clock3 size={24}/><b>No redemption requests yet</b><p>Requests you submit will appear here with their current status.</p></div> : <div className="orbit-redemption-requests">
      {requests.map(request => <article className="card orbit-redemption-request" key={request.id}>
        <div className="orbit-redemption-request-top"><b>{amountText(request.amount_minor,request.currency_code)} {request.currency_code}</b><span className="orbit-redemption-status">{statusLabel(request.status)}</span></div>
        <small>{request.destination_country} · {statusLabel(request.payout_method)} · {new Date(request.created_at).toLocaleString()}</small>
        <p>{request.status_reason}</p>
        {request.status === 'settlement_proven' && <p className="orbit-redemption-notice"><ShieldCheck size={16}/> Independent settlement proof verified. Accounting ledger reconciliation is separate; this status does not mean the wallet ledger has been posted.</p>}
        {request.status === 'approved_for_settlement' && <button type="button" disabled={busy || enablerReadiness?.partial_redemption_enabled !== true} onClick={() => executeRedemption(request.id)}>{busy ? 'Executing…' : 'Execute eligible redemption'}</button>}
        {canCancel(request.status) && <button type="button" className="secondary" disabled={busy} onClick={() => cancel(request.id)}><XCircle size={15}/> Cancel request</button>}
      </article>)}
    </div>}
  </section>;
}
