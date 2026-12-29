import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Activity, ShieldCheck, LockKeyhole, RefreshCw, Landmark, AlertTriangle } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

const pretty = value => String(value ?? 'Not available').replaceAll('_', ' ');
const amount = value => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function OrbitMonetaryEngine({ session }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: rpcError } = await db.rpc('orbit_get_monetary_engine_status');
      if (rpcError) throw rpcError;
      if (!data || typeof data !== 'object') throw new Error('The monetary engine returned an incomplete status response.');
      setStatus(data);
    } catch (e) {
      setError(e?.message || 'Could not load the monetary engine status.');
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  if (!session?.user?.id) return <section className="card"><p>Sign in to view the monetary engine.</p></section>;

  return (
    <section className="orbit-asset-reserve">
      <div className="orac-hero">
        <div>
          <span className="orac-eyebrow">ORBIT MONETARY TECHNOLOGY</span>
          <h2>Monetary Engine</h2>
          <p>Central control view for issuance workflow, reserve verification, independent approvals and treasury reconciliation.</p>
        </div>
        <div className="orac-mark"><Landmark size={34}/><small>MONETARY CORE</small></div>
      </div>

      <div className="orac-notice">
        <ShieldCheck size={20}/>
        <div><b>ETB remains ORBIT's primary wallet denomination</b><p>This dashboard reports the existing legacy ORB initial-issuance control separately. It does not create ETB, issue legal tender, alter balances or move funds.</p></div>
      </div>

      <div className="orac-head">
        <div><span className="orac-eyebrow">LIVE DATABASE CONTROL</span><h3>Issuance and treasury gate</h3></div>
        <button type="button" onClick={load} disabled={busy}><RefreshCw size={15} className={busy ? 'orac-spin' : ''}/> Refresh</button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {busy && !status && <div className="card"><p>Loading live monetary controls…</p></div>}

      {status && <>
        <div className="orac-status-grid">
          <article className="orac-status-card"><span>WORKFLOW</span><b className={status.workflow_enabled ? 'orac-status-good' : 'orac-status-pending'}>{status.workflow_enabled ? 'Enabled' : 'Disabled'}</b><small>Request workflow configuration</small></article>
          <article className="orac-status-card"><span>EXECUTION GATE</span><b className={status.execution_enabled ? 'orac-status-danger' : 'orac-status-good'}>{status.execution_enabled ? 'Enabled' : 'Locked'}</b><small>No issuance execution from this dashboard</small></article>
          <article className="orac-status-card"><span>INDEPENDENT APPROVALS</span><b>{status.required_independent_approvals ?? '—'} required</b><small>Separate reviewers are required by control</small></article>
          <article className="orac-status-card"><span>ACTIVE APPROVER ROLES</span><b>{status.active_approvers ?? 0}</b><small>Configured active roles in database</small></article>
        </div>

        <div className="orac-stat-grid">
          <article className="card"><span className="orac-stat-label">PENDING ISSUANCE REQUESTS</span><strong>{status.pending_requests ?? 0}</strong><small>Requests awaiting review</small></article>
          <article className="card"><span className="orac-stat-label">APPROVAL RECORDS</span><strong>{status.approval_records ?? 0}</strong><small>Recorded reviewer decisions</small></article>
          <article className="card"><span className="orac-stat-label">TREASURY ISSUANCE RECORDS</span><strong>{status.treasury_issuance_records ?? 0}</strong><small>Posted issuance records</small></article>
          <article className="card"><span className="orac-stat-label">VERIFIED ETB RESERVE RECORDS</span><strong>{amount(status.verified_etb_reserves)} ETB</strong><small>Sum of current verified reserve records only</small></article>
        </div>

        <div className="orac-section-grid">
          <article className="card">
            <div className="orac-section-title"><Activity size={19}/><h3>Framework parameters</h3></div>
            <p><b>Primary wallet denomination:</b> {status.primary_wallet_denomination}</p>
            <p><b>Issuance unit:</b> {status.issuance_unit_code}</p>
            <p><b>Lifetime control ceiling:</b> {amount(status.maximum_lifetime_issuance_units)} {status.issuance_unit_code}</p>
            <p><b>One-time execution recorded:</b> {status.one_time_executed ? 'Yes' : 'No'}</p>
          </article>
          <article className="card">
            <div className="orac-section-title"><LockKeyhole size={19}/><h3>Operational gates</h3></div>
            <p><b>Reserve status:</b> {pretty(status.reserve_status)}</p>
            <p><b>Spendable balance source:</b> verified posted ETB ledger only</p>
            <p><b>Framework:</b> {status.issuance_framework}</p>
          </article>
        </div>
      </>}

      <div className="orac-warning">
        <AlertTriangle size={19}/>
        <p><b>Execution remains locked.</b> Reserve records, independent reviewer appointments, documented issuance authority and a tested approval-to-ledger reconciliation process must be established before any issuance capability can be considered. A request, approval record or valuation is not a posted wallet balance.</p>
      </div>
      <p className="orac-footnote">Read-only status dashboard · Authenticated RPC · No money created, no ledger posting and no payout initiated.</p>
    </section>
  );
}
