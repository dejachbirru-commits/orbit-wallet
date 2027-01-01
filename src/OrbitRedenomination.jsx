import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ArrowLeftRight, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import './OrbitRedenomination.css';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const fmtOrbMinor = value => {
  const n = BigInt(value || 0);
  return (n / 100n).toLocaleString('en-US') + '.' + (n % 100n).toString().padStart(2, '0') + ' ORB';
};
const fmtEtb = santim => {
  const n = BigInt(santim || 0);
  return (n / 100n).toLocaleString('en-US') + '.' + (n % 100n).toString().padStart(2, '0') + ' ETB';
};

export default function OrbitRedenomination() {
  const [session, setSession] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [buckets, setBuckets] = useState({});
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [sourceBucket, setSourceBucket] = useState('POSTED');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data: { session: current }, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      setSession(current || null);
      if (!current?.user?.id) { setAccounts([]); setBuckets({}); return; }
      const { data, error: accountError } = await supabase.from('orbit_account_balances')
        .select('account_id,owner_id,name,account_type,account_class,normal_balance,currency_code,status,net_debit_minor')
        .eq('owner_id', current.user.id).eq('status', 'active');
      if (accountError) throw accountError;
      const { data: bucketRows, error: bucketError } = await supabase.from('orbit_wallet_bucket_state')
        .select('account_id,spendable_verified_minor,reserved_minor,version')
        .eq('owner_id', current.user.id);
      if (bucketError) throw bucketError;
      setAccounts(data || []);
      setBuckets(Object.fromEntries((bucketRows || []).map(row => [row.account_id, row])));
      setSourceId(old => old || (data || []).find(a => a.currency_code === 'ORB' && a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit')?.account_id || '');
      setDestinationId(old => old || (data || []).find(a => a.currency_code === 'ETB' && a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit')?.account_id || '');
    } catch (e) { setError(e.message || 'Could not load conversion wallets.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => load());
    return () => subscription.unsubscribe();
  }, [load]);

  const orbWallets = useMemo(() => accounts.filter(a => a.currency_code === 'ORB' && a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit'), [accounts]);
  const etbWallets = useMemo(() => accounts.filter(a => a.currency_code === 'ETB' && a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit'), [accounts]);
  const source = orbWallets.find(a => a.account_id === sourceId);
  const destination = etbWallets.find(a => a.account_id === destinationId);
  const postedMinor = source ? BigInt(Math.max(0, -Number(source.net_debit_minor || 0))) : 0n;
  const bucket = source ? buckets[source.account_id] : null;
  const spendableMinor = BigInt(bucket?.spendable_verified_minor || 0);
  const reservedMinor = BigInt(bucket?.reserved_minor || 0);
  const availableMinor = sourceBucket === 'POSTED'
    ? (postedMinor > spendableMinor ? postedMinor - spendableMinor : 0n)
    : (spendableMinor > reservedMinor ? spendableMinor - reservedMinor : 0n);
  const amountBig = /^\d+$/.test(amount.trim()) ? BigInt(amount.trim()) : 0n;
  const amountMinor = amountBig * 100n;
  const preview = amountMinor * 5n / 2n;

  async function convert(event) {
    event.preventDefault(); setBusy(true); setError(''); setReceipt(null);
    try {
      if (!source || !destination) throw new Error('Choose an active personal ORB wallet and an active personal ETB wallet.');
      if (!/^\d+$/.test(amount.trim()) || amountBig <= 0n) throw new Error('Enter a positive whole-number ORB amount.');
      if (amountMinor > availableMinor) throw new Error('The selected source bucket does not have enough available ORB.');
      const idempotencyKey = 'fx-' + crypto.randomUUID();
      const { data, error: rpcError } = await supabase.rpc('orbit_convert_orb_to_etb_v3', {
        p_source_account_id: source.account_id,
        p_destination_account_id: destination.account_id,
        p_orb_amount_minor: amountMinor.toString(),
        p_source_bucket: sourceBucket,
        p_idempotency_key: idempotencyKey
      });
      if (rpcError) throw rpcError;
      setReceipt(data);
      setAmount('');
      await load();
    } catch (e) { setError(e.message || 'Conversion could not be posted.'); }
    finally { setBusy(false); }
  }

  async function convertSuite() {
    setBusy(true); setError(''); setReceipt(null);
    try {
      if (!destination) throw new Error('Choose an active personal ETB destination wallet.');
      const idempotencyKey = 'orbit-suite-' + crypto.randomUUID();
      const { data, error: rpcError } = await supabase.rpc('orbit_convert_orb_wallet_suite_to_etb', {
        p_destination_account_id: destination.account_id,
        p_idempotency_key: idempotencyKey
      });
      if (rpcError) throw rpcError;
      setReceipt(data);
      await load();
    } catch (e) { setError(e.message || 'Wallet suite conversion could not be posted.'); }
    finally { setBusy(false); }
  }

  if (!session && !loading) return <section className="card orbit-redenom"><h2>ORB → ETB conversion</h2><p>Sign in to access your conversion wallets.</p></section>;

  return <main className="orbit-redenom">
    <header className="orbit-redenom-hero"><div><small>INTERNAL LEDGER CONVERSION</small><h2>ORB to ETB</h2><p>Convert verified ORB wallet balances into an internal ETB wallet credit.</p></div><ArrowLeftRight size={34}/></header>
    {error && <p className="orbit-red-alert error" role="alert">{error}</p>}
    {receipt && <section className="orbit-red-receipt"><div><CheckCircle2/><b>Conversion journal posted</b></div>
      {receipt.total_etb_santim !== undefined
        ? <><strong>{fmtEtb(receipt.total_etb_santim)}</strong><small>Wallet suite: {receipt.conversion_count} conversion entries · Total ORB: {fmtOrbMinor(receipt.total_orb_minor)}</small></>
        : <><strong>{fmtEtb(receipt.etb_amount_minor)}</strong><small>Reference: {receipt.conversion_id}</small><small>Source: {receipt.source_bucket}</small></>}
      <small>Rate: 1 ORB = 2.50 ETB</small><small>ETB status: posted, not yet spendable. External settlement: not performed.</small>
    </section>}
    <form className="card orbit-red-form" onSubmit={convert}>
      <label>Source ORB wallet<select value={sourceId} onChange={e => setSourceId(e.target.value)} required><option value="">Choose ORB wallet</option>{orbWallets.map(a => <option key={a.account_id} value={a.account_id}>{a.name} · {a.account_id.slice(0,8)}</option>)}</select></label>
      <label>Source balance type<select value={sourceBucket} onChange={e => setSourceBucket(e.target.value)}><option value="POSTED">Posted, not spendable</option><option value="SPENDABLE">Spendable, unreserved</option></select></label>
      <div className="orbit-red-balance"><span>Available {sourceBucket === 'POSTED' ? 'posted' : 'spendable'} ORB</span><b>{fmtOrbMinor(availableMinor)}</b>
        <small>Posted: {fmtOrbMinor(postedMinor)} · Spendable: {fmtOrbMinor(spendableMinor)} · Reserved: {fmtOrbMinor(reservedMinor)}</small></div>
      <label>Destination ETB wallet<select value={destinationId} onChange={e => setDestinationId(e.target.value)} required><option value="">Choose ETB wallet</option>{etbWallets.map(a => <option key={a.account_id} value={a.account_id}>{a.name} · {a.account_id.slice(0,8)}</option>)}</select></label>
      <label>ORB amount (whole units)<input inputMode="numeric" pattern="[0-9]*" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter ORB amount" required/></label>
      <div className="orbit-red-preview"><small>ETB conversion preview</small><strong>{fmtEtb(preview)}</strong><small>1 ORB = 250 santim = 2.50 ETB</small></div>
      <button type="submit" disabled={busy || loading || !source || !destination || amountBig <= 0n || amountMinor > availableMinor}>{busy ? 'Posting securely…' : 'Review and post conversion'}</button>
    </form>
    <button className="orbit-red-refresh" type="button" onClick={convertSuite} disabled={busy || loading || !destination}>
      {busy ? 'Converting wallet suite…' : 'Convert all eligible ORB wallets'}
    </button>
    <p className="orbit-red-info"><ShieldCheck size={17}/> Wallet-suite conversion is one atomic Supabase transaction. It uses verified posted and unreserved spendable balances, leaves reservations untouched, and applies persistent idempotency. ETB remains internal ledger value, not proof of bank cash or external settlement.</p>
    <button className="orbit-red-refresh" type="button" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Refresh balances</button>
  </main>;
}
