import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import OrbitAuthGate from './OrbitAuthGate.jsx';
import OrbitHome from './OrbitHome.jsx';
import { Globe2, Wallet, Handshake, ArrowLeftRight, ArrowDownToLine, CreditCard, Landmark, ShieldCheck, RefreshCw, MoreHorizontal, X, Store, Megaphone } from 'lucide-react';

const OrbitLedger = lazy(() => import('./OrbitLedger.jsx'));
const OrbitRevenueEngine = lazy(() => import('./OrbitRevenueEngine.jsx'));
const OrbitAdvertisingConnectHub = lazy(() => import('./OrbitAdvertisingConnectHub.jsx'));
const OrbitSecurityCenter = lazy(() => import('./OrbitSecurityCenter.jsx'));
const OrbitTrustEngine = lazy(() => import('./OrbitTrustEngine.jsx'));
const OrbitConnect = lazy(() => import('./OrbitConnect.jsx'));
const OrbitInternal = lazy(() => import('./OrbitInternal.jsx'));
const OrbitTransfers = lazy(() => import('./OrbitTransfers.jsx'));
const ChapaPayments = lazy(() => import('./ChapaPayments.jsx'));
const OrbitGlobalCommerce = lazy(() => import('./OrbitGlobalCommerce.jsx'));
const PhonePayments = lazy(() => import('./PhonePayments.jsx'));
const PhoneAddress = lazy(() => import('./PhoneAddress.jsx'));
const OrbitExchange = lazy(() => import('./OrbitExchange.jsx'));
const OrbitTelegramWallet = lazy(() => import('./OrbitTelegramWallet.jsx'));
const OrbitMerchantReview = lazy(() => import('./OrbitMerchantReview.jsx'));

const NAV = [
  { label: 'Home', icon: Globe2 },
  { label: 'Accounts', icon: Wallet },
  { label: 'Market', icon: Store },
  { label: 'Global commerce', icon: Globe2 },
  { label: 'Prosperity', icon: Handshake },
  { label: 'Transfers', icon: ArrowLeftRight },
  { label: 'Exchange', icon: RefreshCw },
  { label: 'Receive', icon: ArrowDownToLine },
  { label: 'Payments', icon: CreditCard },
  { label: 'Phone payments', icon: RefreshCw },
  { label: 'Phone address', icon: CreditCard },
  { label: 'Messages', icon: Globe2 },
  { label: 'Lending', icon: Handshake },
  { label: 'Approvals', icon: ShieldCheck },
  { label: 'Merchant Review', icon: ShieldCheck },
  { label: 'ORBIT Ledger', icon: Landmark },
  { label: 'Revenue Engine', icon: Landmark },
  { label: 'Ad Connect Hub', icon: Megaphone },
  { label: 'Security', icon: ShieldCheck },
  { label: 'Trust Engine', icon: ShieldCheck },
  { label: 'Telegram Wallet', icon: Wallet }
];
const MOBILE_PRIMARY = ['Home', 'Accounts', 'Market', 'Transfers'];
const MOBILE_MORE = NAV.filter(({ label }) => !MOBILE_PRIMARY.includes(label));
const authClient = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [mfaChecking, setMfaChecking] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaEnrollmentRequired, setMfaEnrollmentRequired] = useState(false);
  const [mfaCheckError, setMfaCheckError] = useState('');
  const [tab, setTab] = useState('Home');
  const [notice, setNotice] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const openTab = (next) => { setTab(next); setNotice(''); setMoreOpen(false); };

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

  useEffect(() => {
    if (!session?.access_token) {
      setMfaRequired(false);
      setMfaEnrollmentRequired(false);
      setMfaChecking(false);
      setMfaCheckError('');
      return;
    }
    let active = true;
    setMfaChecking(true);
    setMfaCheckError('');
    Promise.all([
      authClient.auth.mfa.listFactors(),
      authClient.auth.mfa.getAuthenticatorAssuranceLevel()
    ]).then(([factorResult, assuranceResult]) => {
      if (!active) return;
      if (factorResult.error) {
        setMfaCheckError(factorResult.error.message || 'Could not check authenticator setup.');
        return;
      }
      if (assuranceResult.error) {
        setMfaCheckError(assuranceResult.error.message || 'Could not verify your authentication level.');
        return;
      }
      const hasVerifiedAuthenticator = (factorResult.data?.totp || []).some(factor => factor.status === 'verified');
      if (!hasVerifiedAuthenticator) {
        setMfaEnrollmentRequired(true);
        setMfaRequired(false);
        return;
      }
      setMfaEnrollmentRequired(false);
      setMfaRequired(assuranceResult.data?.nextLevel === 'aal2' && assuranceResult.data?.currentLevel !== 'aal2');
    }).catch((error) => {
      if (active) setMfaCheckError(error.message || 'Could not verify your authentication level.');
    }).finally(() => {
      if (active) setMfaChecking(false);
    });
    return () => { active = false; };
  }, [session?.access_token]);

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

  if (mfaChecking) return <main className="orbit-auth-loading"><p>Checking your additional account protection…</p></main>;
  if (mfaCheckError) return <main className="orbit-auth-loading"><section className="card"><h2>Security check unavailable</h2><p>{mfaCheckError}</p><button type="button" onClick={signOut}>Sign out</button></section></main>;
  if (mfaEnrollmentRequired) return <Suspense fallback={<main className="orbit-auth-loading"><p>Preparing required account protection…</p></main>}><OrbitSecurityCenter session={session} requireEnrollment onVerified={() => { setMfaEnrollmentRequired(false); setMfaRequired(false); }} /></Suspense>;
  if (mfaRequired) return <Suspense fallback={<main className="orbit-auth-loading"><p>Opening secure verification…</p></main>}><OrbitSecurityCenter session={session} requireMfa onVerified={() => setMfaRequired(false)} /></Suspense>;
  return (
    <div className="layout">
      <main>
        <header><div><small>ORBIT WORLD FINANCIAL NETWORK</small><h1>{tab}</h1><small className="orbit-session-email">Signed in: {session.user?.email || 'ORBIT member'}</small></div><button type="button" className="orbit-global-signout" onClick={signOut}>Sign out</button></header>
        <section className="bank-welcome"><div><span className="bank-eyebrow">ONE FINANCIAL WORKSPACE</span><h2>Your money. Your world.</h2><p>Build your member economy with ORB listings, account records and secure financial workflows.</p></div><div className="bank-seal"><Globe2 size={48}/><span>ORBIT</span><small>YOUR WORLD</small></div></section>
        {notice && <p className="notice" role="status">{notice}</p>}
        {tab === 'Home' && <OrbitHome session={session} onNavigate={openTab} />}
        {tab === 'Accounts' && <Suspense fallback={<p className="loading-panel">Opening secure account workspace…</p>}><OrbitLedger onNavigate={openTab} /></Suspense>}
        {tab === 'ORBIT Ledger' && <Suspense fallback={<p className="loading-panel">Opening ledger…</p>}><OrbitLedger onNavigate={openTab} /></Suspense>}
        {tab === 'Revenue Engine' && <Suspense fallback={<p className="loading-panel">Opening private revenue console…</p>}><OrbitRevenueEngine session={session} /></Suspense>}
        {tab === 'Ad Connect Hub' && <Suspense fallback={<p className="loading-panel">Opening advertising connection hub…</p>}><OrbitAdvertisingConnectHub /></Suspense>}
        {tab === 'Security' && <Suspense fallback={<p className="loading-panel">Opening security centre…</p>}><OrbitSecurityCenter session={session} /></Suspense>}
        {tab === 'Trust Engine' && <Suspense fallback={<p className="loading-panel">Starting adaptive trust checks…</p>}><OrbitTrustEngine session={session} /></Suspense>}
        {tab === 'Prosperity' && <Suspense fallback={<p className="loading-panel">Opening community prosperity hub…</p>}><OrbitInternal tab="Aid" /></Suspense>}
        {tab === 'Market' && <Suspense fallback={<p className="loading-panel">Opening ORBIT World…</p>}><OrbitInternal tab="Market" /></Suspense>}
        {tab === 'Global commerce' && <Suspense fallback={<p className="loading-panel">Opening global commerce gateway…</p>}><OrbitGlobalCommerce /></Suspense>}
        {tab === 'Transfers' && <Suspense fallback={<p className="loading-panel">Opening ORB transfer workspace…</p>}><OrbitTransfers /></Suspense>}
        {tab === 'Exchange' && <Suspense fallback={<p className="loading-panel">Opening exchange desk…</p>}><OrbitExchange /></Suspense>}
        {tab === 'Telegram Wallet' && <Suspense fallback={<p className="loading-panel">Opening TON wallet connection…</p>}><OrbitTelegramWallet /></Suspense>}
        {tab === 'Receive' && <Suspense fallback={<p className="loading-panel">Opening receiving workspace…</p>}><OrbitInternal tab="Receive" /></Suspense>}
        {tab === 'Payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><ChapaPayments /></Suspense>}
        {tab === 'Phone payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><PhonePayments /></Suspense>}
        {tab === 'Phone address' && <Suspense fallback={<p className="loading-panel">Opening phone verification…</p>}><PhoneAddress session={session} /></Suspense>}
        {tab === 'Lending' && <Suspense fallback={<p className="loading-panel">Opening lending workspace…</p>}><OrbitInternal tab="Lending" /></Suspense>}
        {tab === 'Merchant Review' && <Suspense fallback={<p className="loading-panel">Opening independent merchant review…</p>}><OrbitMerchantReview session={session} /></Suspense>}
        {['Messages', 'Approvals'].includes(tab) && <Suspense fallback={<p className="loading-panel">Opening ORBIT network…</p>}><OrbitConnect key={tab} initialTab={tab} /></Suspense>}
        <section className="card" style={{ marginTop: 20 }}><h3><ShieldCheck size={17}/> ORBIT service status</h3><p>Sepolia and Bitcoin testnet customer flows remain excluded. ORB is an internal unit. Planned treasury allocation is not a spendable balance.</p><p className="muted">Live cash settlement, external transfers and lending disbursement require authorized partners, required approvals, verified funds and successful end-to-end tests.</p></section>
        <footer>ORBIT · Internal marketplace and ledger foundation · External partner activation required for real-money services</footer>
      </main>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV.filter(({ label }) => MOBILE_PRIMARY.includes(label)).map(({ label, icon: Icon }) => <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}><Icon size={19}/><span>{label}</span></button>)}
        <button className={moreOpen || MOBILE_MORE.some(({ label }) => label === tab) ? 'selected' : ''} onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen}>{moreOpen ? <X size={19}/> : <MoreHorizontal size={19}/>}<span>More</span></button>
      </nav>
      {moreOpen && <><button className="mobile-more-backdrop" aria-label="Close menu" onClick={() => setMoreOpen(false)}/><section className="mobile-more-sheet" aria-label="More ORBIT sections"><div className="mobile-more-heading"><b>More ORBIT services</b><button onClick={() => setMoreOpen(false)} aria-label="Close menu"><X size={18}/></button></div><div className="mobile-more-grid">{MOBILE_MORE.map(({ label, icon: Icon }) => <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}><Icon size={19}/><span>{label}</span></button>)}</div></section></>}
    </div>
  );
}
