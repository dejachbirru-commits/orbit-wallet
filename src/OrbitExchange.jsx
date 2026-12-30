import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ArrowLeftRight, RefreshCw, PlusCircle, CheckCircle2, XCircle, Info } from 'lucide-react';
import { parseMinorUnits, formatMinorUnits } from './money.js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
const decimals = code => code === 'JPY' ? 0 : 2;
const display = (minor, code) => {
  try { return formatMinorUnits(minor, decimals(code)); }
  catch { return '—'; }
};
const exchangeRate = (offerMinor, offerCode, wantMinor, wantCode) => {
  const offered = Number(offerMinor) / (10 ** decimals(offerCode));
  const wanted = Number(wantMinor) / (10 ** decimals(wantCode));
  if (!Number.isFinite(offered) || !Number.isFinite(wanted) || offered <= 0 || wanted <= 0) return '—';
  return new Intl.NumberFormat(undefined, { maximumSignificantDigits: 8 }).format(wanted / offered);
};

export default function OrbitExchange() {
  const [session, setSession] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [offers, setOffers] = useState([]);
  const [orbAllocations, setOrbAllocations] = useState([]);
  const [allocationError, setAllocationError] = useState('');
  const [offerAccount, setOfferAccount] = useState('');
  const [receiveAccount, setReceiveAccount] = useState('');
  const [offerAmount, setOfferAmount] = useState('');
  const [wantAmount, setWantAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [selections, setSelections] = useState({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const wallets = useMemo(() => accounts.filter(a =>
    a.status === 'active' && a.account_type === 'personal' &&
    a.account_class === 'liability' && a.normal_balance === 'credit'
  ), [accounts]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: { session: current }, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      setSession(current || null);
      if (!current?.user?.id) { setAccounts([]); setOffers([]); setOrbAllocations([]); return; }
      const [accountResult, offerResult, allocationResult] = await Promise.all([
        supabase.from('orbit_account_balances')
          .select('account_id,owner_id,name,account_type,account_class,normal_balance,currency_code,status,net_debit_minor')
          .eq('owner_id', current.user.id).eq('status', 'active').order('name'),
        supabase.from('orbit_exchange_offers')
          .select('id,maker_id,offer_currency,want_currency,offer_amount_minor,want_amount_minor,status,memo,expires_at,created_at')
          .eq('status', 'open').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(100),
        supabase.from('orbit_orb_allocation_register')
          .select('account_id,account_name,account_type,account_class,account_status,normal_balance_minor,posted_journal_count')
          .eq('owner_id', current.user.id).order('account_name')
      ]);
      if (accountResult.error) throw accountResult.error;
      if (offerResult.error) throw offerResult.error;
      setAccounts(accountResult.data || []);
      setOffers(offerResult.data || []);
      setOrbAllocations(allocationResult.error ? [] : (allocationResult.data || []));
      setAllocationError(allocationResult.error?.message || '');
    } catch (e) {
      setError(e.message || 'Could not load the ORBIT exchange book.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => load());
    return () => subscription.unsubscribe();
  }, [load]);

  const selectedOffer = wallets.find(a => a.account_id === offerAccount);
  const receiveOptions = wallets.filter(a => a.account_id !== offerAccount && a.currency_code !== selectedOffer?.currency_code);

  async function createOffer(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const makerWallet = wallets.find(a => a.account_id === offerAccount);
      const receiveWallet = wallets.find(a => a.account_id === receiveAccount);
      if (!makerWallet || !receiveWallet) throw new Error('Choose both of your exchange wallets.');
      const offerMinor = parseMinorUnits(offerAmount, decimals(makerWallet.currency_code));
      const wantMinor = parseMinorUnits(wantAmount, decimals(receiveWallet.currency_code));
      const { data, error: rpcError } = await supabase.rpc('orbit_create_exchange_offer', {
        p_offer_account_id: makerWallet.account_id,
        p_receive_account_id: receiveWallet.account_id,
        p_offer_amount_minor: offerMinor.toString(),
        p_want_amount_minor: wantMinor.toString(),
        p_memo: memo.trim(),
        p_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      });
      if (rpcError) throw rpcError;
      setOfferAmount(''); setWantAmount(''); setMemo('');
      setNotice('Exchange offer published to the ORBIT member book. Funds are checked again at settlement.');
      await load();
    } catch (e) { setError(e.message || 'Could not publish exchange offer.'); }
    finally { setBusy(false); }
  }

  async function acceptOffer(offer) {
    const choice = selections[offer.id] || {};
    if (!choice.pay || !choice.receive) {
      setError('Select your wallet for the requested currency and your wallet to receive the offered currency.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('orbit_accept_exchange_offer', {
        p_offer_id: offer.id,
        p_taker_offer_account_id: choice.pay,
        p_taker_receive_account_id: choice.receive
      });
      if (rpcError) throw rpcError;
      setNotice('Exchange settled. Both currency ledgers were posted atomically.');
      await load();
    } catch (e) { setError(e.message || 'Exchange settlement failed.'); }
    finally { setBusy(false); }
  }

  async function cancelOffer(id) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('orbit_cancel_exchange_offer', { p_offer_id: id });
      if (rpcError) throw rpcError;
      if (!data) throw new Error('Offer could not be cancelled; it may already be filled.');
      setNotice('Your exchange offer was cancelled.');
      await load();
    } catch (e) { setError(e.message || 'Could not cancel offer.'); }
    finally { setBusy(false); }
  }

  if (!session && !loading) return <section className="card orbit-exchange"><h2>ORBIT member exchange</h2><p>Sign in to create offers and exchange between member wallets.</p></section>;

  return <section className="orbit-exchange-market">
    <div className="orbit-exchange-hero">
      <div><small>ORBIT MEMBER EXCHANGE</small><h2>Exchange on your terms.</h2><p>Publish the currencies and amounts you want to exchange. Another member can accept your exact offer.</p></div>
      <ArrowLeftRight size={32}/>
    </div>
    {error && <p className="orbit-exchange-alert error" role="alert">{error}</p>}
    {notice && <p className="orbit-exchange-alert success" role="status"><CheckCircle2 size={16}/>{notice}</p>}
    <div className="card orbit-exchange-allocation">
      <div className="orbit-exchange-section-title"><Info size={19}/><div><h3>ORBIT supply allocation · connected ledger</h3><p>Owner-visible posted ORB account positions from the master allocation register.</p></div></div>
      {allocationError ? <p className="muted">Allocation register is not available to this session: {allocationError}</p> : orbAllocations.length ? <div className="orbit-exchange-offers">{orbAllocations.filter(a => Number(a.normal_balance_minor) !== 0).map(a => <div className="orbit-exchange-offer" key={a.account_id}><b>{a.account_name}</b><small>{a.account_type} · {a.account_class} · {a.account_status}</small><strong>{display(a.normal_balance_minor, 'ORB')} ORB</strong><small>{a.posted_journal_count} posted journals</small></div>)}</div> : <p className="muted">No non-zero ORB allocations are visible to this member session.</p>}
      <small className="muted">This is an ownership-filtered view, not the global 6T supply total. Frozen balances remain visible but cannot be offered until the account is active and transfer rules permit it.</small>
    </div>
    <div className="orbit-exchange-info"><Info size={17}/><span>Settlement is peer-to-peer between existing ORBIT personal wallet balances. Both sides are checked and posted together; no new currency is created by a trade.</span></div>

    <form className="card orbit-exchange-create" onSubmit={createOffer}>
      <div className="orbit-exchange-section-title"><PlusCircle size={19}/><div><h3>Publish an exchange offer</h3><p>Set your own exchange terms.</p></div></div>
      <div className="orbit-exchange-form-grid">
        <label>Currency you offer
          <select value={offerAccount} onChange={e => { setOfferAccount(e.target.value); setReceiveAccount(''); }} required>
            <option value="">Choose wallet</option>
            {wallets.map(a => <option key={a.account_id} value={a.account_id}>{a.currency_code} · {a.name} · {display(Math.max(0, Number(a.net_debit_minor || 0) * -1), a.currency_code)}</option>)}
          </select>
        </label>
        <label>Currency you want
          <select value={receiveAccount} onChange={e => setReceiveAccount(e.target.value)} required>
            <option value="">Choose receiving wallet</option>
            {receiveOptions.map(a => <option key={a.account_id} value={a.account_id}>{a.currency_code} · {a.name}</option>)}
          </select>
        </label>
        <label>Amount you offer
          <input inputMode="decimal" value={offerAmount} onChange={e => setOfferAmount(e.target.value)} placeholder="0.00" required/>
        </label>
        <label>Amount you want
          <input inputMode="decimal" value={wantAmount} onChange={e => setWantAmount(e.target.value)} placeholder="0.00" required/>
        </label>
      </div>
      {offerAmount && wantAmount && Number(offerAmount) > 0 && Number(wantAmount) > 0 && selectedOffer && wallets.find(a => a.account_id === receiveAccount) && <p className="orbit-exchange-info"><Info size={16}/><span>Indicative offer rate: 1 {selectedOffer.currency_code} = {exchangeRate(Number(offerAmount) * (10 ** decimals(selectedOffer.currency_code)), selectedOffer.currency_code, Number(wantAmount) * (10 ** decimals(wallets.find(a => a.account_id === receiveAccount).currency_code)), wallets.find(a => a.account_id === receiveAccount).currency_code)} {wallets.find(a => a.account_id === receiveAccount).currency_code}. This is your proposed price, not a market guarantee.</span></p>}
      <label>Offer note (optional)<input value={memo} onChange={e => setMemo(e.target.value)} maxLength={250} placeholder="Terms or details for the other member"/></label>
      <button type="submit" disabled={busy || loading || !wallets.length}>{busy ? 'Processing…' : 'Publish exchange offer'}</button>
      {!wallets.length && <small className="muted">Create or fund personal wallets in two different currencies before publishing an offer.</small>}
    </form>

    <div className="orbit-exchange-book-head"><div><small>LIVE MEMBER OFFERS</small><h3>Exchange book</h3></div><button type="button" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Refresh</button></div>
    {loading ? <p className="card">Loading exchange offers…</p> : offers.length === 0 ? <div className="card orbit-exchange-empty"><ArrowLeftRight size={25}/><b>No open offers yet</b><p>Publish the first offer. Other ORBIT members can accept its exact terms.</p></div> : <div className="orbit-exchange-offers">
      {offers.map(offer => {
        const own = offer.maker_id === session?.user?.id;
        const payOptions = wallets.filter(a => a.currency_code === offer.want_currency);
        const receiveWallets = wallets.filter(a => a.currency_code === offer.offer_currency);
        const choice = selections[offer.id] || {};
        return <article className="card orbit-exchange-offer" key={offer.id}>
          <div className="orbit-exchange-offer-top"><span>{own ? 'YOUR OFFER' : 'MEMBER OFFER'}</span><small>{new Date(offer.created_at).toLocaleString()}</small></div>
          <div className="orbit-exchange-pair"><div><small>OFFERED</small><b>{display(offer.offer_amount_minor,offer.offer_currency)} {offer.offer_currency}</b></div><ArrowLeftRight size={20}/><div><small>REQUESTED</small><b>{display(offer.want_amount_minor,offer.want_currency)} {offer.want_currency}</b></div></div>
          <small className="muted">Offer rate: 1 {offer.offer_currency} = {exchangeRate(offer.offer_amount_minor, offer.offer_currency, offer.want_amount_minor, offer.want_currency)} {offer.want_currency}</small>
          {offer.memo && <p className="orbit-exchange-memo">{offer.memo}</p>}
          <small className="muted">Expires {new Date(offer.expires_at).toLocaleString()}</small>
          {own ? <button type="button" className="secondary" disabled={busy} onClick={() => cancelOffer(offer.id)}><XCircle size={15}/> Cancel offer</button> : <div className="orbit-exchange-accept">
            <label>Your {offer.want_currency} wallet
              <select value={choice.pay || ''} onChange={e => setSelections(s => ({...s,[offer.id]:{...s[offer.id],pay:e.target.value}}))}>
                <option value="">Choose payment wallet</option>
                {payOptions.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
              </select>
            </label>
            <label>Your {offer.offer_currency} receiving wallet
              <select value={choice.receive || ''} onChange={e => setSelections(s => ({...s,[offer.id]:{...s[offer.id],receive:e.target.value}}))}>
                <option value="">Choose receiving wallet</option>
                {receiveWallets.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
              </select>
            </label>
            <button type="button" disabled={busy || !payOptions.length || !receiveWallets.length} onClick={() => acceptOffer(offer)}><CheckCircle2 size={15}/> Accept and settle</button>
          </div>}
        </article>;
      })}
    </div>}
    <p className="orbit-exchange-foot"><Info size={15}/> A posted exchange creates balanced journal entries in both currencies in one database transaction. Available balances are rechecked at acceptance. Cash redemption and external currency payout are separate rails and are not represented as completed by this member-to-member exchange.</p>
  </section>;
}
