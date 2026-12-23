import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { BadgeDollarSign, Building2, MousePointerClick, ShieldCheck, WalletCards, Plus, RefreshCw } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX'
);
const money = (value, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value || 0));

export default function OrbitRevenueEngine({ session }) {
  const [access, setAccess] = useState('checking');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [advertisers, setAdvertisers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [events, setEvents] = useState([]);
  const [revenue, setRevenue] = useState([]);
  const [rewards, setRewards] = useState([]);
  const [showAdvertiser, setShowAdvertiser] = useState(false);
  const [showCampaign, setShowCampaign] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [advertiserForm, setAdvertiserForm] = useState({ business_name: '', contact_email: '', website_url: '' });
  const [campaignForm, setCampaignForm] = useState({ advertiser_id: '', title: '', destination_url: '', budget_amount: '', rate_amount: '', currency_code: 'ETB', charge_model: 'cpc' });
  const [paymentForm, setPaymentForm] = useState({ advertiser_id: '', amount: '', currency_code: 'ETB', external_reference: '', evidence_note: '' });

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true); setError('');
    try {
      const { data: role, error: roleError } = await db.from('orbit_revenue_owner_roles')
        .select('user_id, role, active').eq('user_id', session.user.id).eq('active', true).maybeSingle();
      if (roleError) throw roleError;
      if (!role || role.role !== 'owner') { setAccess('denied'); return; }
      setAccess('owner');
      const [a, c, e, r, w] = await Promise.all([
        db.from('orbit_advertisers').select('*').order('created_at', { ascending: false }).limit(500),
        db.from('orbit_ad_campaigns').select('*').order('created_at', { ascending: false }).limit(500),
        db.from('orbit_ad_click_events').select('id, campaign_id, validation_status, created_at').order('created_at', { ascending: false }).limit(1000),
        db.from('orbit_ad_revenue_ledger').select('*').order('created_at', { ascending: false }).limit(1000),
        db.from('orbit_viewer_reward_liabilities').select('*').order('created_at', { ascending: false }).limit(1000)
      ]);
      for (const result of [a, c, e, r, w]) if (result.error) throw result.error;
      setAdvertisers(a.data || []); setCampaigns(c.data || []); setEvents(e.data || []);
      setRevenue(r.data || []); setRewards(w.data || []);
    } catch (err) { setError(err.message || 'Could not load the Revenue Engine.'); }
    finally { setLoading(false); }
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const currencies = [...new Set([...revenue.map(x => x.currency_code), ...rewards.map(x => x.currency_code)])];
    return currencies.map(currency => ({
      currency,
      confirmed: revenue.filter(x => x.currency_code === currency && ['verified', 'paid'].includes(x.status) && x.source_type === 'advertiser_payment').reduce((s, x) => s + Number(x.amount), 0),
      pending: revenue.filter(x => x.currency_code === currency && x.status === 'pending_verification').reduce((s, x) => s + Number(x.amount), 0),
      rewards: rewards.filter(x => x.currency_code === currency && ['pending', 'approved'].includes(x.status)).reduce((s, x) => s + Number(x.amount), 0)
    }));
  }, [revenue, rewards]);

  async function saveAdvertiser(event) {
    event.preventDefault(); setError(''); setNotice('');
    const { error: saveError } = await db.from('orbit_advertisers').insert({ ...advertiserForm, created_by: session.user.id });
    if (saveError) { setError(saveError.message); return; }
    setAdvertiserForm({ business_name: '', contact_email: '', website_url: '' }); setShowAdvertiser(false);
    setNotice('Advertiser saved. No payment or campaign delivery is implied.'); await load();
  }
  async function saveCampaign(event) {
    event.preventDefault(); setError(''); setNotice('');
    const payload = { ...campaignForm, budget_amount: Number(campaignForm.budget_amount || 0), rate_amount: Number(campaignForm.rate_amount || 0), created_by: session.user.id };
    const { error: saveError } = await db.from('orbit_ad_campaigns').insert(payload);
    if (saveError) { setError(saveError.message); return; }
    setCampaignForm({ advertiser_id: '', title: '', destination_url: '', budget_amount: '', rate_amount: '', currency_code: 'ETB', charge_model: 'cpc' });
    setShowCampaign(false); setNotice('Campaign saved as a draft. Payment verification and ad delivery are not connected yet.'); await load();
  }
  async function submitPayment(event) {
    event.preventDefault(); setError(''); setNotice('');
    const { error: saveError } = await db.from('orbit_ad_revenue_ledger').insert({
      advertiser_id: paymentForm.advertiser_id || null, source_type: 'advertiser_payment',
      amount: Number(paymentForm.amount), currency_code: paymentForm.currency_code,
      status: 'pending_verification', external_reference: paymentForm.external_reference || null,
      evidence_note: paymentForm.evidence_note || null, created_by: session.user.id
    });
    if (saveError) { setError(saveError.message); return; }
    setPaymentForm({ advertiser_id: '', amount: '', currency_code: 'ETB', external_reference: '', evidence_note: '' });
    setShowPayment(false); setNotice('Payment claim recorded as pending. It is excluded from confirmed revenue until independently verified.'); await load();
  }

  if (access === 'checking') return <section className="card orbit-revenue"><p>Checking owner authorization…</p></section>;
  if (access === 'denied') return <section className="card orbit-revenue"><h2>Private owner workspace</h2><p>This Revenue Engine is restricted to the authorized ORBIT owner account.</p></section>;

  return <section className="orbit-revenue">
    <div className="orbit-revenue-hero"><div><span>PRIVATE OWNER CONSOLE</span><h2>Revenue Engine</h2><p>Manage advertisers, promotions, verified income and viewer reward obligations.</p></div><button type="button" onClick={load} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="orbit-revenue-kpis">
      <article><Building2/><b>{advertisers.length}</b><span>Advertisers</span></article>
      <article><BadgeDollarSign/><b>{campaigns.length}</b><span>Campaign records</span></article>
      <article><MousePointerClick/><b>{events.filter(x => x.validation_status === 'valid').length}</b><span>Validated clicks</span></article>
      <article><WalletCards/><b>{revenue.filter(x => x.status === 'pending_verification').length}</b><span>Payment claims pending</span></article>
    </div>
    <div className="card"><div className="oc-panel-head"><h3>Revenue and obligations</h3><span className="muted">Grouped by currency</span></div>
      {totals.length ? <div className="orbit-revenue-total-grid">{totals.map(row => <article key={row.currency}><b>{row.currency}</b><span>Verified advertiser payments: {money(row.confirmed, row.currency)}</span><span>Awaiting verification: {money(row.pending, row.currency)}</span><span>Unpaid viewer rewards: {money(row.rewards, row.currency)}</span></article>)}</div> : <p className="muted">No revenue or reward entries have been recorded. No earnings are assumed.</p>}
      <p className="muted">Confirmed revenue excludes pending claims. Clicks do not become money until a real advertiser payment or contractually earned fee is verified.</p>
    </div>
    <div className="orbit-revenue-actions">
      <button type="button" onClick={() => setShowAdvertiser(v => !v)}><Plus size={16}/> Add advertiser</button>
      <button type="button" onClick={() => setShowCampaign(v => !v)} disabled={!advertisers.length}><Plus size={16}/> Create campaign</button>
      <button type="button" onClick={() => setShowPayment(v => !v)} disabled={!advertisers.length}><Plus size={16}/> Record payment claim</button>
    </div>
    {showAdvertiser && <form className="card orbit-revenue-form" onSubmit={saveAdvertiser}><h3>New advertiser</h3>
      <label>Business name<input required minLength="2" maxLength="160" value={advertiserForm.business_name} onChange={e => setAdvertiserForm({ ...advertiserForm, business_name: e.target.value })}/></label>
      <label>Contact email<input type="email" value={advertiserForm.contact_email} onChange={e => setAdvertiserForm({ ...advertiserForm, contact_email: e.target.value })}/></label>
      <label>Website<input type="url" placeholder="https://" value={advertiserForm.website_url} onChange={e => setAdvertiserForm({ ...advertiserForm, website_url: e.target.value })}/></label>
      <button className="primary" type="submit">Save advertiser</button></form>}
    {showCampaign && <form className="card orbit-revenue-form" onSubmit={saveCampaign}><h3>New campaign draft</h3>
      <label>Advertiser<select required value={campaignForm.advertiser_id} onChange={e => setCampaignForm({ ...campaignForm, advertiser_id: e.target.value })}><option value="">Choose advertiser</option>{advertisers.map(a => <option key={a.id} value={a.id}>{a.business_name}</option>)}</select></label>
      <label>Campaign title<input required minLength="3" maxLength="160" value={campaignForm.title} onChange={e => setCampaignForm({ ...campaignForm, title: e.target.value })}/></label>
      <label>Destination URL<input required type="url" placeholder="https://" value={campaignForm.destination_url} onChange={e => setCampaignForm({ ...campaignForm, destination_url: e.target.value })}/></label>
      <div className="orbit-revenue-form-row"><label>Billing model<select value={campaignForm.charge_model} onChange={e => setCampaignForm({ ...campaignForm, charge_model: e.target.value })}><option value="cpc">Cost per click</option><option value="cpm">Cost per 1,000 views</option><option value="flat">Fixed campaign fee</option></select></label><label>Currency<select value={campaignForm.currency_code} onChange={e => setCampaignForm({ ...campaignForm, currency_code: e.target.value })}><option>ETB</option><option>USD</option><option>EUR</option></select></label></div>
      <div className="orbit-revenue-form-row"><label>Rate<input type="number" min="0" step="0.01" value={campaignForm.rate_amount} onChange={e => setCampaignForm({ ...campaignForm, rate_amount: e.target.value })}/></label><label>Budget<input type="number" min="0" step="0.01" value={campaignForm.budget_amount} onChange={e => setCampaignForm({ ...campaignForm, budget_amount: e.target.value })}/></label></div>
      <p className="muted">Every promotion must be labeled Sponsored. Saving creates a draft only; it does not publish ads or collect money.</p><button className="primary" type="submit">Save draft</button></form>}
    {showPayment && <form className="card orbit-revenue-form" onSubmit={submitPayment}><h3>Advertiser payment claim</h3>
      <label>Advertiser<select value={paymentForm.advertiser_id} onChange={e => setPaymentForm({ ...paymentForm, advertiser_id: e.target.value })}><option value="">Not linked</option>{advertisers.map(a => <option key={a.id} value={a.id}>{a.business_name}</option>)}</select></label>
      <div className="orbit-revenue-form-row"><label>Amount<input required type="number" min="0.01" step="0.01" value={paymentForm.amount} onChange={e => setPaymentForm({ ...paymentForm, amount: e.target.value })}/></label><label>Currency<select value={paymentForm.currency_code} onChange={e => setPaymentForm({ ...paymentForm, currency_code: e.target.value })}><option>ETB</option><option>USD</option><option>EUR</option></select></label></div>
      <label>Payment reference<input value={paymentForm.external_reference} onChange={e => setPaymentForm({ ...paymentForm, external_reference: e.target.value })}/></label>
      <label>Evidence note<textarea value={paymentForm.evidence_note} onChange={e => setPaymentForm({ ...paymentForm, evidence_note: e.target.value })}/></label>
      <p className="muted">This creates a pending claim only. The amount will not count as income until an authorized independent verification process confirms receipt.</p><button className="primary" type="submit">Submit for verification</button></form>}
    <div className="card"><div className="oc-panel-head"><h3>Advertisers</h3><span className="muted">{advertisers.length} records</span></div>
      {advertisers.length ? advertisers.map(a => <div className="orbit-revenue-list-row" key={a.id}><div><b>{a.business_name}</b><small>{a.contact_email || 'No contact email'} · {a.status}</small></div><span>{campaigns.filter(c => c.advertiser_id === a.id).length} campaigns</span></div>) : <p className="muted">No advertisers added yet.</p>}</div>
    <div className="card"><div className="oc-panel-head"><h3>Campaigns</h3><span className="muted">{campaigns.length} records</span></div>
      {campaigns.length ? campaigns.map(c => <div className="orbit-revenue-list-row" key={c.id}><div><b>{c.title}</b><small>{advertisers.find(a => a.id === c.advertiser_id)?.business_name || 'Advertiser'} · {c.charge_model.toUpperCase()} · {money(c.budget_amount, c.currency_code)}</small></div><span className="orbit-revenue-status">{c.status.replace('_', ' ')}</span></div>) : <p className="muted">No campaigns created yet.</p>}</div>
    <div className="card orbit-revenue-safety"><h3><ShieldCheck size={18}/> Integrity controls</h3><ul><li>Owner-only data access is enforced by Supabase Row Level Security.</li><li>Payment claims stay pending until independently verified.</li><li>Click events are server-written; browser code cannot manufacture validated clicks.</li><li>Viewer rewards are liabilities, not income, and are not created automatically.</li><li>Sponsored content and any reward conditions must be disclosed to members.</li></ul></div>
  </section>;
}
