import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ShieldCheck, RefreshCw, CheckCircle2, XCircle, Clock3 } from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export default function OrbitMerchantReview({ session }) {
  const [items, setItems] = useState([]);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase.rpc('orbit_list_pending_merchant_reviews');
    if (loadError) {
      setError(loadError.message || 'Could not load the reviewer queue. Confirm that the reviewer-list migration is deployed and that this account is an active reviewer.');
      setItems([]);
    } else {
      setItems(data || []);
    }
    setLoading(false);
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  async function decide(item, decision) {
    const note = (notes[item.merchant_id] || '').trim();
    if (note.length > 1000) {
      setError('Review notes must be 1,000 characters or fewer.');
      return;
    }
    if (decision === 'approved' && !item.receiving_wallet_eligible) {
      setError('This registration cannot be approved because its receiving wallet did not pass the eligibility check.');
      return;
    }
    setBusyId(item.merchant_id);
    setError('');
    setNotice('');
    const { error: reviewError } = await supabase.rpc('orbit_review_merchant_registration', {
      p_merchant_id: item.merchant_id,
      p_decision: decision,
      p_note: note
    });
    if (reviewError) {
      setError(reviewError.message || 'The review decision could not be saved.');
    } else {
      setNotice(`${item.merchant_name}: ${decision}. The decision was recorded; merchant payments were not enabled.`);
      setNotes(current => ({ ...current, [item.merchant_id]: '' }));
      await load();
    }
    setBusyId('');
  }

  return <section className="card orbit-merchant-review" aria-labelledby="orbit-merchant-review-title">
    <div className="oc-heading">
      <div>
        <span className="oc-eyebrow"><ShieldCheck size={14}/> INDEPENDENT REVIEW</span>
        <h2 id="orbit-merchant-review-title">Merchant Review</h2>
        <p>Pending merchant registrations for active independent approvers.</p>
      </div>
      <button type="button" onClick={load} disabled={loading || !!busyId} aria-label="Refresh review queue"><RefreshCw size={16}/> Refresh</button>
    </div>
    <p className="muted">Signed in: {session?.user?.email || 'ORBIT reviewer'}</p>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {loading ? <p className="loading-panel">Loading pending registrations…</p> :
      items.length === 0 ? <div className="card"><Clock3 size={20}/><h3>No pending registrations</h3><p className="muted">There are no merchant registrations awaiting your independent review.</p></div> :
      <div className="orbit-merchant-review-list">
        {items.map(item => <article className="card" key={item.merchant_id}>
          <div className="oc-heading">
            <div><h3>{item.merchant_name}</h3><p className="muted">Submitted {item.submitted_at ? new Date(item.submitted_at).toLocaleString() : 'date unavailable'}</p></div>
            <span className="oc-preview">Pending</span>
          </div>
          <p className={item.receiving_wallet_eligible ? 'notice' : 'error'}>
            {item.receiving_wallet_eligible ? 'Receiving ORB wallet eligibility verified.' : 'Receiving wallet is not currently eligible for approval.'}
          </p>
          <label htmlFor={`merchant-review-note-${item.merchant_id}`}>Review note (optional)</label>
          <textarea id={`merchant-review-note-${item.merchant_id}`} maxLength={1000} rows={3}
            value={notes[item.merchant_id] || ''}
            onChange={event => setNotes(current => ({ ...current, [item.merchant_id]: event.target.value }))}
            placeholder="Record the reason for your decision." />
          <div className="oc-actions">
            <button type="button" className="primary" disabled={!!busyId || !item.receiving_wallet_eligible}
              onClick={() => decide(item, 'approved')}><CheckCircle2 size={16}/> {busyId === item.merchant_id ? 'Saving…' : 'Approve'}</button>
            <button type="button" disabled={!!busyId} onClick={() => decide(item, 'rejected')}><XCircle size={16}/> Reject</button>
          </div>
        </article>)}
      </div>}
    <p className="muted">Approval records the independent review only. It does not activate merchant payments, create ORB balances, or post ledger entries.</p>
  </section>;
}
