import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import OrbitAuthGate from './OrbitAuthGate.jsx';
import OrbitCommandDashboard from './OrbitCommandDashboard.jsx';
import './OrbitUnifiedTheme.css';
import { Globe2, Wallet, Handshake, ArrowLeftRight, ArrowDownToLine, CreditCard, Landmark, ShieldCheck, RefreshCw, MoreHorizontal, X, Store, Megaphone, Building2, Banknote, Search, Sparkles } from 'lucide-react';

const OrbitLedger = lazy(() => import('./OrbitLedger.jsx'));
const OrbitLiveMarket = lazy(() => import('./OrbitLiveMarket.jsx'));
const OrbitRevenueEngine = lazy(() => import('./OrbitRevenueEngine.jsx'));
const OrbitAdvertisingConnectHub = lazy(() => import('./OrbitAdvertisingConnectHub.jsx'));
const OrbitSecurityCenter = lazy(() => import('./OrbitSecurityCenter.jsx'));
const OrbitTrustEngine = lazy(() => import('./OrbitTrustEngine.jsx'));
const OrbitConnect = lazy(() => import('./OrbitConnect.jsx'));
const OrbitInternal = lazy(() => import('./OrbitInternal.jsx'));
const OrbitTransfers = lazy(() => import('./OrbitTransfers.jsx'));
const OrbitExternalTransfers = lazy(() => import('./OrbitExternalTransfers.jsx'));
const OrbitX1 = lazy(() => import('./OrbitX1.jsx'));
const ChapaPayments = lazy(() => import('./ChapaPayments.jsx'));
const OrbitGlobalCommerce = lazy(() => import('./OrbitGlobalCommerce.jsx'));
const PhonePayments = lazy(() => import('./PhonePayments.jsx'));
const PhoneAddress = lazy(() => import('./PhoneAddress.jsx'));
const OrbitExchange = lazy(() => import('./OrbitExchange.jsx'));
const OrbitTelegramWallet = lazy(() => import('./OrbitTelegramWalletRoute.jsx'));
const OrbitSelfConnectors = lazy(() => import('./OrbitSelfConnectorsRoute.jsx'));
const OrbitJettonTestnet = lazy(() => import('./OrbitJettonTestnetRoute.jsx'));
const OrbitMerchantReview = lazy(() => import('./OrbitMerchantReview.jsx'));
const OrbitAssetReserveCenter = lazy(() => import('./OrbitAssetReserveCenter.jsx'));
const OrbitRedemption = lazy(() => import('./OrbitRedemption.jsx'));
const OrbitEtbTransfers = lazy(() => import('./OrbitEtbTransfers.jsx'));
const OrbitMonetaryEngine = lazy(() => import('./OrbitMonetaryEngine.jsx'));
const OrbitUltraConverter = lazy(() => import('./OrbitUltraConverter.jsx'));
const OrbitSpendableConsole = lazy(() => import('./OrbitSpendableConsole.jsx'));

const NAV = [
  { label: 'Home', icon: Globe2 },
  { label: 'Accounts', icon: Wallet },
  { label: 'Market', icon: Store },
  { label: 'Global commerce', icon: Globe2 },
  { label: 'Prosperity', icon: Handshake },
  { label: 'Transfers', icon: ArrowLeftRight },
  { label: 'External Transfer', icon: Globe2 },
  { label: 'Self Connectors', icon: Wallet },
  { label: 'ORBIT-X1', icon: ShieldCheck },
  { label: 'ETB Payments', icon: Banknote },
  { label: 'Exchange', icon: RefreshCw },
  { label: 'Redemption', icon: Banknote },
  { label: 'Posted → Spendable', icon: ArrowLeftRight },
  { label: 'Receive', icon: ArrowDownToLine },
  { label: 'Payments', icon: CreditCard },
  { label: 'Phone payments', icon: RefreshCw },
  { label: 'Phone address', icon: CreditCard },
  { label: 'Messages', icon: Globe2 },
  { label: 'Lending', icon: Handshake },
  { label: 'Approvals', icon: ShieldCheck },
  { label: 'Merchant Review', icon: ShieldCheck },
  { label: 'ORBIT Ledger', icon: Landmark },
  { label: 'Asset & Reserves', icon: Building2 },
  { label: 'Monetary Engine', icon: Landmark },
  { label: 'ULTRA Converter', icon: ArrowLeftRight },
  { label: 'Revenue Engine', icon: Landmark },
  { label: 'Ad Connect Hub', icon: Megaphone },
  { label: 'Security', icon: ShieldCheck },
  { label: 'Trust Engine', icon: ShieldCheck },
  { label: 'Telegram Wallet', icon: Wallet },
  { label: 'ORB Testnet', icon: ShieldCheck }
];
const MOBILE_PRIMARY = ['Home', 'Accounts', 'Transfers', 'ORBIT Ledger'];
const MOBILE_MORE = NAV.filter(({ label }) => !MOBILE_PRIMARY.includes(label));
const NAV_GROUPS = [
  { title: 'YOUR ORBIT', items: ['Home', 'Accounts', 'ORBIT Ledger'] },
  { title: 'MOVE VALUE', items: ['Transfers', 'External Transfer', 'Self Connectors', 'ETB Payments', 'Exchange', 'Redemption', 'Posted → Spendable', 'Receive', 'Payments', 'Phone payments', 'Phone address', 'Telegram Wallet'] },
  { title: 'WORLD & COMMUNITY', items: ['Market', 'Global commerce', 'Prosperity', 'Messages', 'Lending', 'Approvals', 'Merchant Review'] },
  { title: 'INTELLIGENCE & CONTROL', items: ['ULTRA Converter', 'ORBIT-X1', 'Monetary Engine', 'Asset & Reserves', 'Revenue Engine', 'Ad Connect Hub', 'Security', 'Trust Engine', 'ORB Testnet'] }
];
const authClient = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState('Home');
  const [notice, setNotice] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');
  const openTab = (next) => { if (next === 'More') { setMoreOpen(true); return; } setTab(next); setNotice(''); setMoreOpen(false); setMenuQuery(''); };

  useEffect(() => {
    let alive = true;
    authClient.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setAuthError(error.message);
      setSession(data?.session || null);
      setAuthLoading(false);
    }).catch((error) => {
      if (!alive) return;
      setAuthError(error.message || 'Could not verify your ORBIT session.');
      setAuthLoading(false);
    });
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      setAuthError('');
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  async function signOut() {
    setAuthError('');
    const { error } = await authClient.auth.signOut();
    if (error) setAuthError(error.message || 'Could not sign out.');
    else { setSession(null); setTab('Accounts'); setMoreOpen(false); }
  }

  if (authLoading) return <main className="orbit-auth-loading"><p>Checking your secure ORBIT session…</p></main>;
  if (!session) return <div className="orbit-app-auth">
    {authError && <p className="error" role="alert">{authError}</p>}
    <OrbitAuthGate title="Welcome to ORBIT" description="Sign in or create your ORBIT member account to access the wallet, accounts, marketplace and transfers." onAuthenticated={setSession} />
  </div>;

  const matchesMenu = (label) => label.toLowerCase().includes(menuQuery.trim().toLowerCase());
  return (
    <div className={`layout orbit-cosmos-layout ${tab === 'ULTRA Converter' ? 'orbit-ultra-reference-mode' : ''}`}>
      <aside className="orbit-side-rail" aria-label="ORBIT navigation">
        <div className="orbit-rail-brand"><span>∞</span><div><b>ORBIT</b><small>UNIVERSAL NETWORK</small></div></div>
        <div className="orbit-rail-search"><Search size={16}/><input aria-label="Search ORBIT services" placeholder="Find a service…" value={menuQuery} onChange={e => setMenuQuery(e.target.value)}/></div>
        <nav className="orbit-rail-nav">
          {NAV_GROUPS.map(group => <section key={group.title}><small>{group.title}</small>{NAV.filter(item => group.items.includes(item.label) && matchesMenu(item.label)).map(({label,icon:Icon}) => <button key={label} className={tab===label?'active':''} onClick={()=>openTab(label)}><Icon size={17}/><span>{label}</span></button>)}</section>)}
        </nav>
        <div className="orbit-rail-foot"><Sparkles size={15}/> One network. Many possibilities.</div>
      </aside>
      <main>
        <header className="orbit-app-header"><div><small>ORBIT WALLET</small><h1>{tab === 'Transfers' ? 'Send & transfer' : tab === 'ORBIT Ledger' ? 'Activity' : tab}</h1></div><button type="button" className="orbit-global-signout" onClick={signOut}>Sign out</button></header>
        {notice && <p className="notice" role="status">{notice}</p>}
        {tab === 'Home' && <OrbitCommandDashboard session={session} onNavigate={openTab} />}
        {tab === 'Accounts' && <Suspense fallback={<p className="loading-panel">Opening secure account workspace…</p>}><OrbitLedger onNavigate={openTab} /></Suspense>}
        {tab === 'ORBIT Ledger' && <Suspense fallback={<p className="loading-panel">Opening ledger…</p>}><OrbitLedger onNavigate={openTab} /></Suspense>}
        {tab === 'Asset & Reserves' && <Suspense fallback={<p className="loading-panel">Opening asset and reserve centre…</p>}><OrbitAssetReserveCenter session={session} /></Suspense>}
        {tab === 'Monetary Engine' && <Suspense fallback={<p className="loading-panel">Opening monetary engine…</p>}><OrbitMonetaryEngine session={session} /></Suspense>}
        {tab === 'ULTRA Converter' && <Suspense fallback={<p className="loading-panel">Opening ULTRA converter…</p>}><OrbitUltraConverter onNavigate={openTab} /></Suspense>}
        {tab === 'Posted → Spendable' && <Suspense fallback={<p className="loading-panel">Opening settlement engine…</p>}><OrbitSpendableConsole session={session} /></Suspense>}
        {tab === 'Revenue Engine' && <Suspense fallback={<p className="loading-panel">Opening private revenue console…</p>}><OrbitRevenueEngine session={session} /></Suspense>}
        {tab === 'Ad Connect Hub' && <Suspense fallback={<p className="loading-panel">Opening advertising connection hub…</p>}><OrbitAdvertisingConnectHub /></Suspense>}
        {tab === 'Security' && <Suspense fallback={<p className="loading-panel">Opening security centre…</p>}><OrbitSecurityCenter session={session} /></Suspense>}
        {tab === 'Trust Engine' && <Suspense fallback={<p className="loading-panel">Starting adaptive trust checks…</p>}><OrbitTrustEngine session={session} /></Suspense>}
        {tab === 'Prosperity' && <Suspense fallback={<p className="loading-panel">Opening community prosperity hub…</p>}><OrbitInternal tab="Aid" /></Suspense>}
        {tab === 'Market' && <Suspense fallback={<p className="loading-panel">Connecting to live market feeds…</p>}><OrbitLiveMarket onNavigate={openTab} /></Suspense>}
        {tab === 'Global commerce' && <Suspense fallback={<p className="loading-panel">Opening global commerce gateway…</p>}><OrbitGlobalCommerce /></Suspense>}
        {tab === 'Transfers' && <Suspense fallback={<p className="loading-panel">Opening legacy ORB transfer workspace…</p>}><OrbitTransfers /></Suspense>}
        {tab === 'External Transfer' && <Suspense fallback={<p className="loading-panel">Checking external network routes…</p>}><OrbitExternalTransfers /></Suspense>}
        {tab === 'Self Connectors' && <Suspense fallback={<p className="loading-panel">Opening self connectors…</p>}><OrbitSelfConnectors /></Suspense>}
        {tab === 'ORBIT-X1' && <Suspense fallback={<p className="loading-panel">Opening ORBIT-X1 protocol…</p>}><OrbitX1 /></Suspense>}
        {tab === 'ETB Payments' && <Suspense fallback={<p className="loading-panel">Opening ETB payment workspace…</p>}><OrbitEtbTransfers /></Suspense>}
        {tab === 'Exchange' && <Suspense fallback={<p className="loading-panel">Opening exchange desk…</p>}><OrbitExchange /></Suspense>}
        {tab === 'Redemption' && <Suspense fallback={<p className="loading-panel">Opening redemption desk…</p>}><OrbitRedemption /></Suspense>}
        {tab === 'Telegram Wallet' && <Suspense fallback={<p className="loading-panel">Opening TON wallet connection…</p>}><OrbitTelegramWallet /></Suspense>}
        {tab === 'ORB Testnet' && <Suspense fallback={<p className="loading-panel">Opening ORB Testnet launch console…</p>}><OrbitJettonTestnet /></Suspense>}
        {tab === 'Receive' && <Suspense fallback={<p className="loading-panel">Opening receiving workspace…</p>}><OrbitInternal tab="Receive" /></Suspense>}
        {tab === 'Payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><ChapaPayments /></Suspense>}
        {tab === 'Phone payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><PhonePayments /></Suspense>}
        {tab === 'Phone address' && <Suspense fallback={<p className="loading-panel">Opening phone verification…</p>}><PhoneAddress session={session} /></Suspense>}
        {tab === 'Lending' && <Suspense fallback={<p className="loading-panel">Opening lending workspace…</p>}><OrbitInternal tab="Lending" /></Suspense>}
        {tab === 'Merchant Review' && <Suspense fallback={<p className="loading-panel">Opening independent merchant review…</p>}><OrbitMerchantReview session={session} /></Suspense>}
        {['Messages', 'Approvals'].includes(tab) && <Suspense fallback={<p className="loading-panel">Opening ORBIT network…</p>}><OrbitConnect key={tab} initialTab={tab} /></Suspense>}
        <footer className="orbit-app-footer">ORBIT Wallet · Secure member workspace</footer>
      </main>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV.filter(({ label }) => MOBILE_PRIMARY.includes(label)).map(({ label, icon: Icon }) => <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}><Icon size={19}/><span>{label === 'Transfers' ? 'Send' : label === 'ORBIT Ledger' ? 'Activity' : label}</span></button>)}
        <button className={moreOpen || MOBILE_MORE.some(({ label }) => label === tab) ? 'selected' : ''} onClick={() => {setMoreOpen(open => !open);setMenuQuery('');}} aria-expanded={moreOpen}>{moreOpen ? <X size={19}/> : <MoreHorizontal size={19}/>}<span>More</span></button>
      </nav>
      {moreOpen && <><button className="mobile-more-backdrop" aria-label="Close menu" onClick={() => setMoreOpen(false)}/><section className="mobile-more-sheet" aria-label="More ORBIT sections"><div className="mobile-more-heading"><b>Explore ORBIT</b><button onClick={() => {setMoreOpen(false);setMenuQuery('');}} aria-label="Close menu"><X size={18}/></button></div><div className="orbit-mobile-search"><Search size={16}/><input aria-label="Search services" placeholder="Search services…" value={menuQuery} onChange={e=>setMenuQuery(e.target.value)}/></div>{NAV_GROUPS.map(group=><section className="orbit-mobile-group" key={group.title}><small>{group.title}</small><div className="mobile-more-grid">{MOBILE_MORE.filter(item=>group.items.includes(item.label)&&matchesMenu(item.label)).map(({label,icon:Icon})=><button key={label} className={tab===label?'selected':''} onClick={()=>openTab(label)}><Icon size={19}/><span>{label}</span></button>)}</div></section>)}</section></>}
    </div>
  );
}
