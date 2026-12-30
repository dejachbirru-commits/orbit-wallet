import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Building2, ShieldCheck, AlertTriangle, RefreshCw, FileCheck2, LockKeyhole, CircleDollarSign } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

const label = value => String(value || 'not recorded').replaceAll('_', ' ');
const statusTone = value => value === 'fully_funded' || value === 'verified' || value === 'approved'
  ? 'orac-status-good'
  : value === 'suspended' || value === 'rejected'
    ? 'orac-status-danger'
    : 'orac-status-pending';

export default function OrbitAssetReserveCenter({ session }) {
  const [framework, setFramework] = useState(null);
  const [assetCount, setAssetCount] = useState(null);
  const [verificationCount, setVerificationCount] = useState(null);
  const [accessState, setAccessState] = useState('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [treasurySnapshot, setTreasurySnapshot] = useState(null);
  const [treasuryBusy, setTreasuryBusy] = useState(false);
  const [treasuryError, setTreasuryError] = useState('');
  const [orbAllocations, setOrbAllocations] = useState([]);
  const [allocationError, setAllocationError] = useState('');

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setBusy(true);
    setError('');
    const [registry, assets, verifications, allocations] = await Promise.all([
      db.from('orbit_currency_registry')
        .select('currency_code,currency_name,circulating_supply_units,issuance_enabled,valuation_status,reserve_status,framework_status,verified_reserve_amount,backing_policy_status,updated_at')
        .eq('currency_code', 'ORB')
        .maybeSingle(),
      db.from('orbit_reserve_assets').select('id', { count: 'exact', head: true }),
      db.from('orbit_etb_reserve_verifications').select('id', { count: 'exact', head: true }),
      db.from('orbit_orb_allocation_register')
        .select('account_id,account_name,account_type,account_class,account_status,normal_balance_minor,posted_journal_count')
        .eq('owner_id', session.user.id).order('account_name')
    ]);
    if (registry.error) {
      setError(registry.error.message || 'Could not load the ORB framework status.');
      setAccessState('unavailable');
      setFramework(null);
    } else {
      setFramework(registry.data || null);
      setAccessState(registry.data ? 'ready' : 'missing');
    }
    setAssetCount(assets.error ? null : assets.count ?? 0);
    setVerificationCount(verifications.error ? null : verifications.count ?? 0);
    setOrbAllocations(allocations.error ? [] : (allocations.data || []));
    setAllocationError(allocations.error?.message || '');
    if (assets.error || verifications.error) {
      setError(current => [current, 'Reserve detail tables are not readable under the current member access policy. Asset registration and verification remain restricted.'].filter(Boolean).join(' '));
    }
    setBusy(false);
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  const loadTreasurySnapshot = useCallback(async () => {
    setTreasuryBusy(true);
    setTreasuryError('');
    try {
      const response = await fetch('https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-ton-treasury-status', {
        method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store'
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || 'Live TON treasury snapshot is unavailable.');
      if (!payload?.native_ton?.amount || !payload?.usdt_ton?.amount || !payload?.observed_at) {
        throw new Error('The TON indexer returned an incomplete treasury snapshot.');
      }
      setTreasurySnapshot(payload);
    } catch (e) {
      setTreasuryError(e?.message || 'Could not load the live TON treasury snapshot.');
      setTreasurySnapshot(null);
    } finally {
      setTreasuryBusy(false);
    }
  }, []);

  useEffect(() => { loadTreasurySnapshot(); }, [loadTreasurySnapshot]);

  const frameworkStatus = framework?.framework_status || 'not available';
  const reserveStatus = framework?.reserve_status || 'not available';
  const backingStatus = framework?.backing_policy_status || 'not available';

  return (
    <section className="orbit-asset-reserve">
      <div className="orac-hero">
        <div>
          <span className="orac-eyebrow">ORBIT INSTITUTIONAL CONTROLS</span>
          <h2>Asset &amp; Reserve Centre</h2>
          <p>Track documented backing, independent verification, reserve coverage and issuance gates. No asset value is assumed without evidence.</p>
        </div>
        <div className="orac-mark"><Building2 size={34}/><small>ASSET TRUST</small></div>
      </div>

      <div className="orac-notice">
        <ShieldCheck size={20}/>
        <div><b>Existing ORB balances are protected</b><p>This workspace is read-only. It does not mint, burn, transfer, convert or revalue ORB. The existing 5 trillion ORB internal ledger balance is not treated as cash, ETB, TON, or verified asset value.</p></div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="orac-head">
        <div><span className="orac-eyebrow">LIVE DATABASE STATUS</span><h3>ORB backing framework</h3></div>
        <button type="button" onClick={() => { load(); loadTreasurySnapshot(); }} disabled={busy || treasuryBusy}><RefreshCw size={15} className={busy ? 'orac-spin' : ''}/> Refresh</button>
      </div>

      {accessState === 'loading' && <div className="card"><p>Loading reserve framework…</p></div>}
      {accessState === 'unavailable' && <div className="card"><p>Framework status unavailable. No value or backing claim is displayed.</p></div>}
      {accessState === 'missing' && <div className="card"><p>No ORB framework record was returned.</p></div>}

      {framework && <>
        <div className="orac-head"><div><span className="orac-eyebrow">CONNECTED MASTER ALLOCATION REGISTER</span><h3>Existing ORB ledger allocations</h3></div><span className="orac-status-good">Register connected</span></div>
        <div className="orac-notice"><ShieldCheck size={20}/><div><b>{Number(framework.circulating_supply_units || 0).toLocaleString()} ORB registered supply</b><p>Account positions below are filtered to the signed-in owner's accessible ledger records. The global supply figure is not treated as one treasury cash balance, and this connection does not move or reassign ownership.</p></div></div>
        {allocationError ? <p className="error" role="alert">Allocation register could not be read: {allocationError}</p> : orbAllocations.length ? <div className="orac-stat-grid">{orbAllocations.filter(a => Number(a.normal_balance_minor) !== 0).map(a => <article className="card" key={a.account_id}><span className="orac-stat-label">{a.account_name}</span><strong>{(Number(a.normal_balance_minor) / 100).toLocaleString(undefined, {maximumFractionDigits: 2})} ORB</strong><small>{a.account_type} · {a.account_class} · {label(a.account_status)} · {a.posted_journal_count} posted journals</small></article>)}</div> : <div className="card"><p>No non-zero ORB allocations are visible to this member session.</p></div>}
      
        <div className="orac-status-grid">
          <article className="orac-status-card"><span>FRAMEWORK</span><b className={statusTone(frameworkStatus)}>{label(frameworkStatus)}</b><small>Registry configuration only</small></article>
          <article className="orac-status-card"><span>RESERVE POSITION</span><b className={statusTone(reserveStatus)}>{label(reserveStatus)}</b><small>Not evidence of available funds</small></article>
          <article className="orac-status-card"><span>BACKING POLICY</span><b className={statusTone(backingStatus)}>{label(backingStatus)}</b><small>Requires independent verification</small></article>
          <article className="orac-status-card"><span>ISSUANCE GATE</span><b className={framework.issuance_enabled ? 'orac-status-danger' : 'orac-status-good'}>{framework.issuance_enabled ? 'Enabled' : 'Disabled'}</b><small>Issuance remains gated unless formally approved</small></article>
        </div>

        <div className="orac-stat-grid">
          <article className="card"><span className="orac-stat-label">VERIFIED RESERVE AMOUNT</span><strong>{Number(framework.verified_reserve_amount || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ETB</strong><small>Registry-reported amount only; independent evidence and custody confirmation are still required.</small></article>
          <article className="card"><span className="orac-stat-label">ASSET ROWS VISIBLE TO THIS SESSION</span><strong>{assetCount === null ? 'Restricted' : assetCount.toLocaleString()}</strong><small>{assetCount === null ? 'Not readable by this member session.' : 'Rows visible to this session only; zero does not prove that no assets exist.'}</small></article>
          <article className="card"><span className="orac-stat-label">VERIFICATION ROWS VISIBLE TO THIS SESSION</span><strong>{verificationCount === null ? 'Restricted' : verificationCount.toLocaleString()}</strong><small>{verificationCount === null ? 'Independent verification detail is restricted.' : 'Rows visible to this session only; zero does not prove that no verification exists.'}</small></article>
          <article className="card"><span className="orac-stat-label">CIRCULATING SUPPLY IN REGISTRY</span><strong>{Number(framework.circulating_supply_units || 0).toLocaleString()}</strong><small>Registry supply field; internal member ledger entries are not external issuance.</small></article>
        </div>
      </>}

      <div className="orac-head">
        <div><span className="orac-eyebrow">LIVE ON-CHAIN DATA</span><h3>TON Mainnet treasury</h3></div>
        <span className={treasurySnapshot ? 'orac-status-good' : 'orac-status-pending'}>{treasuryBusy ? 'Checking chain…' : treasurySnapshot ? 'Indexer response received' : 'Snapshot unavailable'}</span>
      </div>
      {treasuryError && <p className="error" role="alert">{treasuryError}</p>}
      {treasurySnapshot && <div className="orac-stat-grid">
        <article className="card"><span className="orac-stat-label">TREASURY TON BALANCE</span><strong>{Number(treasurySnapshot.native_ton.amount).toLocaleString(undefined, { maximumFractionDigits: 9 })} TON</strong><small>Live TON Center snapshot · {new Date(treasurySnapshot.observed_at).toLocaleString()}</small></article>
        <article className="card"><span className="orac-stat-label">TREASURY USDT BALANCE</span><strong>{Number(treasurySnapshot.usdt_ton.amount).toLocaleString(undefined, { maximumFractionDigits: 6 })} USDT</strong><small>TON Jetton master verified by the treasury status reader</small></article>
        <article className="card"><span className="orac-stat-label">NETWORK</span><strong>{treasurySnapshot.network}</strong><small>Read-only on-chain balance observation</small></article>
        <article className="card"><span className="orac-stat-label">TREASURY ADDRESS</span><strong style={{fontSize: '0.78rem', overflowWrap: 'anywhere'}}>{treasurySnapshot.treasury_address}</strong><small>Configured ORBIT treasury destination</small></article>
      </div>}
      <p className="orac-footnote">On-chain balances are displayed as observed, not automatically converted into ETB or ORB reserves. Reserve admission still requires matching settled-deposit evidence and independent verification.</p>

      <div className="orac-section-grid">
        <article className="card">
          <div className="orac-section-title"><FileCheck2 size={19}/><h3>Asset evidence requirements</h3></div>
          <ul><li>Legal ownership or enforceable control.</li><li>Independent valuation with a date and methodology.</li><li>Custody evidence and confirmation of encumbrances.</li><li>Liquidity classification, haircut and valuation expiry.</li><li>Independent verifier and report reference.</li></ul>
        </article>
        <article className="card">
          <div className="orac-section-title"><LockKeyhole size={19}/><h3>Issuance and redemption gates</h3></div>
          <ul><li>Written legal classification and regulator approval where required.</li><li>Verified reserves after liabilities, haircuts and liquidity buffers.</li><li>Separate authorization by independent reviewers.</li><li>Reconciliation and audit evidence before any issuance.</li><li>Documented holder rights and redemption liquidity.</li></ul>
        </article>
      </div>

      <div className="orac-warning">
        <AlertTriangle size={19}/>
        <p><b>Configured target assumptions:</b> the current registry contains a USD 5 billion target valuation, an ETB 795 per-unit backing target, and an ETB 2.385 quadrillion reserve target. These are hard-coded planning assumptions only—not assets, verified reserves, market prices, or a promise of value. They require independent financial, legal and regulatory review before they can be used for any decision.</p>
      </div>

      <div className="orac-warning">
        <AlertTriangle size={19}/>
        <p><b>Important current finding:</b> the live ORB registry reports issuance disabled, reserve status unfunded, zero verified reserves, and a target-only valuation status. These are configuration statuses—not evidence that ORB has a birr value or is redeemable. No new asset or reserve records have been created by this screen.</p>
      </div>
      <p className="orac-footnote"><CircleDollarSign size={15}/> Updated from the ORBIT database {framework?.updated_at ? new Date(framework.updated_at).toLocaleString() : 'when available'}. Read-only member view · No financial operations.</p>
    </section>
  );
}
