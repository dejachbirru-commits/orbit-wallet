import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpRight, RefreshCw, ShieldCheck,
  Wallet, Activity, Store, MoreHorizontal
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

function minorToMoney(value) {
  const amount = typeof value === 'bigint' ? value : BigInt(value || 0);
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  return `${negative ? '-' : ''}${(absolute / 100n).toLocaleString()}.${(absolute % 100n).toString().padStart(2, '0')}`;
}

export default function OrbitHome({ session, onNavigate }) {
  const [accounts, setAccounts] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: queryError } = await db
        .from('orbit_account_balances')
        .select('account_id,name,account_type,account_class,currency_code,status,normal_balance,total_debits_minor,total_credits_minor')
        .eq('owner_id', session.user.id)
        .order('name');
      if (queryError) throw queryError;
      setAccounts(data || []);
    } catch (e) {
      setError(e?.message || 'Your wallet summary could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  const personalAccounts = useMemo(
    () => accounts.filter(a => a.status === 'active' && a.account_type === 'personal' && a.account_class === 'liability' && a.normal_balance === 'credit'),
    [accounts]
  );
  const balanceFor = currency => personalAccounts
    .filter(a => a.currency_code === currency)
    .reduce((total, a) => total + BigInt(a.total_credits_minor || 0) - BigInt(a.total_debits_minor || 0), 0n);
  const orbBalance = balanceFor('ORB');
  const etbBalance = balanceFor('ETB');

  const actions = [
    { label: 'Send', description: 'Send ORB to a member', tab: 'Transfers', Icon: ArrowUpRight },
    { label: 'Receive', description: 'Your receiving options', tab: 'Receive', Icon: ArrowDownToLine },
    { label: 'Exchange', description: 'Swap through member offers', tab: 'Exchange', Icon: ArrowLeftRight }
  ];
  const services = [
    { label: 'Accounts', tab: 'Accounts', Icon: Wallet },
    { label: 'Activity', tab: 'ORBIT Ledger', Icon: Activity },
    { label: 'Marketplace', tab: 'Market', Icon: Store },
    { label: 'All services', tab: 'More', Icon: MoreHorizontal }
  ];

  return (
    <section className="oh-home-simple" aria-label="ORBIT wallet">
      <div className="oh-greeting">
        <div>
          <span className="oh-kicker">YOUR WALLET</span>
          <h2>Hello</h2>
          <p>{session?.user?.email || 'Your secure ORBIT account'}</p>
        </div>
        <button className="oh-refresh" type="button" onClick={load} disabled={busy}>
          <RefreshCw size={15} className={busy ? 'oh-spin' : ''} />
          {busy ? 'Updating' : 'Refresh'}
        </button>
      </div>

      {error && <div className="oh-error" role="alert">{error} <button type="button" onClick={load}>Try again</button></div>}

      <article className="oh-balance-card">
        <div className="oh-balance-top"><span>YOUR ORB BALANCE</span><span className="oh-ledger-pill">POSTED LEDGER</span></div>
        <strong>{busy ? '—' : error ? 'Unavailable' : minorToMoney(orbBalance)} <small>ORB</small></strong>
        <p>Internal ORBIT wallet balance</p>
        <button type="button" onClick={() => onNavigate('Accounts')}>View accounts <ArrowUpRight size={15} /></button>
      </article>

      <div className="oh-footnote">
        <ShieldCheck size={17} />
        <p>ETB wallet: <b>{busy ? '—' : error ? 'Unavailable' : `ETB ${minorToMoney(etbBalance)}`}</b>. ORB and ETB balances are shown separately. Only posted ledger entries count.</p>
      </div>

      <section className="oh-action-section">
        <div className="oh-section-heading"><h3>What do you want to do?</h3></div>
        <div className="oh-action-grid">
          {actions.map(({ label, description, tab, Icon }) => (
            <button key={label} type="button" className={label === 'Send' ? 'oh-action-card primary' : 'oh-action-card'} onClick={() => onNavigate(tab)}>
              <span className="oh-action-icon"><Icon size={20} /></span>
              <b>{label}</b><small>{description}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="oh-action-section">
        <div className="oh-section-heading"><h3>More</h3><span>Other wallet areas</span></div>
        <div className="oh-service-list">
          {services.map(({ label, tab, Icon }) => (
            <button key={label} type="button" onClick={() => onNavigate(tab)}>
              <span><Icon size={18} /></span><b>{label}</b><ArrowUpRight size={15} />
            </button>
          ))}
        </div>
      </section>
    </section>
  );
}
