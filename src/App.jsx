import React, { Suspense, lazy, useState } from 'react';
import { Globe2, Wallet, Handshake, ArrowLeftRight, ArrowDownToLine, CreditCard, Landmark, ShieldCheck, RefreshCw, MoreHorizontal, X, Store } from 'lucide-react';

const OrbitLedger = lazy(() => import('./OrbitLedger.jsx'));
const OrbitConnect = lazy(() => import('./OrbitConnect.jsx'));
const OrbitInternal = lazy(() => import('./OrbitInternal.jsx'));
const ChapaPayments = lazy(() => import('./ChapaPayments.jsx'));
const PhonePayments = lazy(() => import('./PhonePayments.jsx'));

const NAV = [
  { label: 'Accounts', icon: Wallet },
  { label: 'Market', icon: Store },
  { label: 'Transfers', icon: ArrowLeftRight },
  { label: 'Receive', icon: ArrowDownToLine },
  { label: 'Payments', icon: CreditCard },
  { label: 'Phone payments', icon: RefreshCw },
  { label: 'Messages', icon: Globe2 },
  { label: 'Lending', icon: Handshake },
  { label: 'Approvals', icon: ShieldCheck },
  { label: 'ORBIT Ledger', icon: Landmark }
];
const MOBILE_PRIMARY = ['Accounts', 'Market', 'Transfers', 'Receive'];
const MOBILE_MORE = NAV.filter(({ label }) => !MOBILE_PRIMARY.includes(label));

export default function App() {
  const [tab, setTab] = useState('Accounts');
  const [notice, setNotice] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const openTab = (next) => { setTab(next); setNotice(''); setMoreOpen(false); };

  return (
    <div className="layout">
      <aside><div className="brand"><Globe2 /><b>ORBIT</b></div><nav aria-label="Main navigation">
        {NAV.map(({ label, icon: Icon }) => <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}><Icon size={16} /> {label}</button>)}
      </nav><div className="muted" style={{ padding: 12, fontSize: 12 }}>ORBIT World · Internal member economy</div></aside>
      <main>
        <header><div><small>ORBIT WORLD FINANCIAL NETWORK</small><h1>{tab}</h1></div><span aria-label="Current environment">Internal marketplace stage</span></header>
        <section className="bank-welcome"><div><span className="bank-eyebrow">ONE FINANCIAL WORKSPACE</span><h2>Your money. Your world.</h2><p>Build your member economy with ORB listings, account records and secure financial workflows.</p></div><div className="bank-seal"><Globe2 size={48}/><span>ORBIT</span><small>YOUR WORLD</small></div></section>
        {notice && <p className="notice" role="status">{notice}</p>}
        {tab === 'Accounts' && <Suspense fallback={<p className="loading-panel">Opening secure account workspace…</p>}><OrbitLedger /></Suspense>}
        {tab === 'ORBIT Ledger' && <Suspense fallback={<p className="loading-panel">Opening ledger…</p>}><OrbitLedger /></Suspense>}
        {tab === 'Market' && <Suspense fallback={<p className="loading-panel">Opening ORBIT World…</p>}><OrbitInternal tab="Market" /></Suspense>}
        {tab === 'Transfers' && <section className="card"><h2>Internal and external transfers</h2><p>Member-to-member transfer requests are available in the ORBIT World workspace. Atomic ORB settlement remains gated until funded member balances and ledger posting are enabled.</p><p className="muted">No bank, mobile-money or cash settlement provider is activated in this environment.</p><button className="primary" onClick={() => openTab('Market')}>Open ORBIT World</button></section>}
        {tab === 'Receive' && <Suspense fallback={<p className="loading-panel">Opening receiving workspace…</p>}><OrbitInternal tab="Receive" /></Suspense>}
        {tab === 'Payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><ChapaPayments /></Suspense>}
        {tab === 'Phone payments' && <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}><PhonePayments /></Suspense>}
        {tab === 'Lending' && <Suspense fallback={<p className="loading-panel">Opening lending workspace…</p>}><OrbitInternal tab="Lending" /></Suspense>}
        {['Messages', 'Approvals'].includes(tab) && <Suspense fallback={<p className="loading-panel">Opening ORBIT network…</p>}><OrbitConnect key={tab} initialTab={tab} /></Suspense>}
        <section className="card" style={{ marginTop: 20 }}><h3><ShieldCheck size={17}/> ORBIT service status</h3><p>Sepolia and Bitcoin testnet customer flows remain excluded. ORB is an internal unit with no assumed exchange rate; planned treasury allocation is not a spendable balance.</p><p className="muted">Live cash settlement, external transfers and lending disbursement require authorized partners, required approvals, verified funds and successful end-to-end tests.</p></section>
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