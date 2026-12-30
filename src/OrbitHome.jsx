import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpRight, RefreshCw, ShieldCheck,
  ShoppingBag, Wallet, Users, HandCoins, Heart, Zap, Landmark, Activity
} from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

function minorToMoney(value) {
  const amount = typeof value === 'bigint' ? value : BigInt(value || 0);
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  return `${negative ? '-' : ''}${(absolute / 100n).toLocaleString() }.${(absolute % 100n).toString().padStart(2, '0')}`;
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
  const etbBalance = balanceFor('ETB');
  const orbBalance = balanceFor('ORB');

  const primaryActions = [
    { label: 'Send', description: 'Transfer ETB to a member', tab: 'ETB Payments', Icon: ArrowUpRight, primary: true },
    { label: 'Receive', description: 'View your receiving options', tab: 'Receive', Icon: ArrowDownToLine },
    { label: 'Exchange', description: 'Browse member offers', tab: 'Exchange', Icon: ArrowLeftRight }
  ];
  const services = [
    { label: 'All accounts', tab: 'Accounts', Icon: Wallet },
    { label: 'Activity', tab: 'ORBIT Ledger', Icon: Activity },
    { label: 'Phone payments', tab: 'Phone payments', Icon: Zap },
    { label: 'Marketplace', tab: 'Market', Icon: ShoppingBag },
    { label: 'People & messages', tab: 'Messages', Icon: Users },
    { label: 'Lending', tab: 'Lending', Icon: HandCoins },
    { label: 'Community aid', tab: 'Prosperity', Icon: Heart },
    { label: 'Security', tab: 'Security', Icon: ShieldCheck },
    { label: 'Assets & reserves', tab: 'Asset & Reserves', Icon: Landmark }
  ];

  return (
    <section className="oh-dashboard" aria-label="ORBIT wallet overview">
      <div className="oh-dashboard-heading">
        <div>
          <span className="oh-eyebrow">YOUR ORBIT WALLET</span>
          <h2>Welcome back</h2>
          <p>{session?.user?.email || 'Your secure member account'}</p>
        </div>
        <button className="oh-refresh" type="button" onClick={load} disabled={busy}>
          <RefreshCw size={15} className={busy ? 'oh-spin' : ''} />
          {busy ? 'Updating' : 'Refresh'}
        </button>
      </div>

      {error && <div className="oh-error" role="alert">{error} <button type="button" onClick={load}>Try again</button></div>}

      <div className="oh-overview-grid">
        <article className="oh-money-card oh-money-card-main">
          <div className="oh-money-label"><span>AVAILABLE ETB</span><span className="oh-status-dot">POSTED BALANCE</span></div>
          <strong>{busy ? '—' : error ? 'Unavailable' : minorToMoney(etbBalance)} <small>ETB</small></strong>
          <p>Funds recorded in your active personal ETB accounts.</p>
          <button type="button" onClick={() => onNavigate('Accounts')}>View ETB accounts <ArrowUpRight size={15} /></button>
        </article>
        <article className="oh-money-card oh-money-card-secondary">
          <div className="oh-money-label"><span>INTERNAL ORB</span><span className="oh-status-dot">SEPARATE UNIT</span></div>
          <strong>{busy ? '—' : error ? 'Unavailable' : minorToMoney(orbBalance)} <small>ORB</small></strong>
          <p>Internal ORBIT ledger balance. Not an ETB or external cash balance.</p>
          <button type="button" onClick={() => onNavigate('Accounts')}>View ORB accounts <ArrowUpRight size={15} /></button>
        </article>
      </div>

      <div className="oh-trust-note">
        <ShieldCheck size={18} />
        <p><b>Clear, verified balances.</b> Only posted ledger entries are counted. Pending requests and valuation targets are never shown as available money.</p>
      </div>

      <section className="oh-dashboard-section">
        <div className="oh-dashboard-section-title"><h3>Quick actions</h3><span>What would you like to do?</span></div>
        <div className="oh-primary-actions">
          {primaryActions.map(({ label, description, tab, Icon, primary }) => (
            <button key={label} type="button" className={primary ? 'oh-primary-action is-primary' : 'oh-primary-action'} onClick={() => onNavigate(tab)}>
              <span className="oh-primary-action-icon"><Icon size={20} /></span>
              <span className="oh-primary-action-copy"><b>{label}</b><small>{description}</small></span>
              <ArrowUpRight className="oh-action-arrow" size={16} />
            </button>
          ))}
        </div>
      </section>

      <section className="oh-dashboard-section">
        <div className="oh-dashboard-section-title"><h3>Explore services</h3><span>{personalAccounts.length} active personal account{personalAccounts.length === 1 ? '' : 's'}</span></div>
        <div className="oh-service-grid">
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
