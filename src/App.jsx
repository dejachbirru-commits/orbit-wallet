import React, { Suspense, lazy, useState } from 'react';
import { Globe2, Wallet, Handshake, ArrowLeftRight, ArrowDownToLine, CreditCard, Landmark, ShieldCheck, RefreshCw, MoreHorizontal, X } from 'lucide-react';

const OrbitLedger = lazy(() => import('./OrbitLedger.jsx'));
const OrbitConnect = lazy(() => import('./OrbitConnect.jsx'));
const OrbitInternal = lazy(() => import('./OrbitInternal.jsx'));
const ChapaPayments = lazy(() => import('./ChapaPayments.jsx'));
const PhonePayments = lazy(() => import('./PhonePayments.jsx'));

const NAV = [
  { label: 'Accounts', icon: Wallet },
  { label: 'Transfers', icon: ArrowLeftRight },
  { label: 'Receive', icon: ArrowDownToLine },
  { label: 'Payments', icon: CreditCard },
  { label: 'Phone payments', icon: RefreshCw },
  { label: 'Messages', icon: Globe2 },
  { label: 'Lending', icon: Handshake },
  { label: 'Approvals', icon: ShieldCheck },
  { label: 'ORBIT Ledger', icon: Landmark }
];
const MOBILE_PRIMARY = ['Accounts', 'Transfers', 'Receive', 'Payments'];
const MOBILE_MORE = NAV.filter(({ label }) => !MOBILE_PRIMARY.includes(label));

export default function App() {
  const [tab, setTab] = useState('Accounts');
  const [notice, setNotice] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);

  const openTab = (next) => {
    setTab(next);
    setNotice('');
    setMoreOpen(false);
  };

  return (
    <div className="layout">
      <aside>
        <div className="brand"><Globe2 /><b>ORBIT</b></div>
        <nav aria-label="Main navigation">
          {NAV.map(({ label, icon: Icon }) => (
            <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}>
              <Icon size={16} /> {label}
            </button>
          ))}
        </nav>
        <div className="muted" style={{ padding: 12, fontSize: 12 }}>
          Multi-currency account and payment workspace
        </div>
      </aside>
      <main>
        <header>
          <div>
            <small>ORBIT FINANCIAL NETWORK</small>
            <h1>{tab}</h1>
          </div>
          <span aria-label="Current environment">Partner integration stage</span>
        </header>

        <section className="bank-welcome">
          <div>
            <span className="bank-eyebrow">ONE FINANCIAL WORKSPACE</span>
            <h2>Your money. Your world.</h2>
            <p>Manage account records and prepare secure connections to regulated financial partners.</p>
          </div>
          <div className="bank-seal"><Globe2 size={48} /><span>ORBIT</span><small>FINANCIAL NETWORK</small></div>
        </section>

        {notice && <p className="notice" role="status">{notice}</p>}

        {tab === 'Accounts' && (
          <Suspense fallback={<p className="loading-panel">Opening secure account workspace…</p>}>
            <OrbitLedger />
          </Suspense>
        )}
        {tab === 'ORBIT Ledger' && (
          <Suspense fallback={<p className="loading-panel">Opening ledger…</p>}>
            <OrbitLedger />
          </Suspense>
        )}
        {tab === 'Transfers' && (
          <section className="card">
            <h2>International and domestic transfers</h2>
            <p>ORBIT is preparing partner-based transfer routing. No bank, mobile-money or cash settlement provider is activated in this environment.</p>
            <p className="muted">Transfer orders must be funded, screened, submitted to an authorized provider, confirmed by signed provider events and reconciled before they can be marked paid.</p>
            <button className="primary" onClick={() => openTab('ORBIT Ledger')}>Open account ledger</button>
          </section>
        )}
        {tab === 'Receive' && (
          <Suspense fallback={<p className="loading-panel">Opening receiving workspace…</p>}>
            <OrbitInternal tab="Receive" />
          </Suspense>
        )}
        {tab === 'Payments' && (
          <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}>
            <ChapaPayments />
          </Suspense>
        )}
        {tab === 'Phone payments' && (
          <Suspense fallback={<p className="loading-panel">Opening payment workspace…</p>}>
            <PhonePayments />
          </Suspense>
        )}
        {['Messages', 'Approvals', 'Lending'].includes(tab) && (
          <Suspense fallback={<p className="loading-panel">Opening ORBIT network…</p>}>
            <OrbitConnect key={tab} initialTab={tab === 'Lending' ? 'Lending market' : tab} />
          </Suspense>
        )}

        <section className="card" style={{ marginTop: 20 }}>
          <h3><ShieldCheck size={17} /> Real-money service status</h3>
          <p>Sepolia and Bitcoin testnet customer flows have been removed from this stage. ORBIT does not currently claim to hold customer deposits or execute live bank/mobile-money transfers.</p>
          <p className="muted">Live receiving, withdrawals and international settlement require an authorized financial institution or payment partner, production credentials, approved compliance controls, backend event verification and successful end-to-end settlement tests.</p>
        </section>
        <footer>ORBIT · Multi-currency ledger foundation · Partner activation required for real-money services</footer>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV.filter(({ label }) => MOBILE_PRIMARY.includes(label)).map(({ label, icon: Icon }) => (
          <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}>
            <Icon size={19} /><span>{label}</span>
          </button>
        ))}
        <button className={moreOpen || MOBILE_MORE.some(({ label }) => label === tab) ? 'selected' : ''} onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}>
          {moreOpen ? <X size={19} /> : <MoreHorizontal size={19} />}<span>More</span>
        </button>
      </nav>
      {moreOpen && (
        <>
          <button className="mobile-more-backdrop" aria-label="Close menu" onClick={() => setMoreOpen(false)} />
          <section className="mobile-more-sheet" aria-label="More ORBIT sections">
            <div className="mobile-more-heading"><b>More ORBIT services</b><button onClick={() => setMoreOpen(false)} aria-label="Close menu"><X size={18} /></button></div>
            <div className="mobile-more-grid">
              {MOBILE_MORE.map(({ label, icon: Icon }) => (
                <button key={label} className={tab === label ? 'selected' : ''} onClick={() => openTab(label)}>
                  <Icon size={19} /><span>{label}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
