import React from 'react';
import {createRoot} from 'react-dom/client';
import InstallApp from './InstallApp.jsx';
import './style.css';

class OrbitErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('ORBIT interface failed to render:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#090d18',color:'#edf2ff',fontFamily:'sans-serif'}}>
          <section style={{width:'min(100%,440px)',padding:24,border:'1px solid #713d50',borderRadius:18,background:'#111a2b'}}>
            <div style={{fontSize:12,letterSpacing:3,color:'#9eb1ff',fontWeight:700}}>ORBIT WALLET · STARTUP ERROR</div>
            <h1 style={{fontSize:24}}>The interface could not load</h1>
            <p style={{color:'#b9c5d9',lineHeight:1.6}}>ORBIT caught an app startup error instead of showing a blank screen. Please share this diagnostic with support.</p>
            <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:12,borderRadius:10,background:'#090d18',color:'#ffb6c5',fontSize:12}}>{String(this.state.error?.message || this.state.error)}</pre>
            <button style={{padding:'12px 16px',border:0,borderRadius:10,background:'#8298ff',color:'#081020',fontWeight:700}} onClick={() => window.location.reload()}>Restart ORBIT</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

// Disable the old cache-first PWA worker while startup performance is stabilized.
// Remove previously cached app shells so GitHub Pages always serves the current build.
if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
  navigator.serviceWorker.getRegistrations()
    .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
    .catch((error) => console.warn('ORBIT service-worker cleanup:', error));
  if ('caches' in window) {
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('orbit-')).map((key) => caches.delete(key))))
      .catch((error) => console.warn('ORBIT cache cleanup:', error));
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = createRoot(rootElement);
  root.render(
    <main style={{minHeight:'100vh',display:'grid',placeItems:'center',background:'#090d18',color:'#edf2ff',fontFamily:'system-ui,sans-serif'}}>
      <section style={{textAlign:'center',padding:28}}>
        <div style={{fontSize:28,fontWeight:800,letterSpacing:8}}>ORBIT</div>
        <p style={{color:'#9eacc5'}}>Loading your wallet…</p>
      </section>
    </main>
  );
  import('./App.jsx').then(({default: App}) => {
    root.render(
      <OrbitErrorBoundary>
        <InstallApp />
        <App />
      </OrbitErrorBoundary>
    );
  }).catch((error) => {
    console.error('ORBIT app bundle failed to load:', error);
    root.render(
      <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#090d18',color:'#edf2ff',fontFamily:'sans-serif'}}>
        <section style={{maxWidth:440,padding:24,border:'1px solid #713d50',borderRadius:18,background:'#111a2b'}}>
          <h1>ORBIT could not start</h1>
          <p style={{color:'#b9c5d9'}}>The wallet app bundle did not load. Check your connection and retry.</p>
          <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,color:'#ffb6c5'}}>{String(error?.message || error)}</pre>
          <button onClick={() => window.location.reload()}>Retry</button>
        </section>
      </main>
    );
  });
} else {
  document.body.innerHTML = '<main style="padding:24px;color:white;background:#090d18;font-family:sans-serif">ORBIT startup error: app root element is missing. Please reinstall the latest build.</main>';
}
