import React, { useEffect, useState } from 'react';
import { TonConnectButton, toUserFriendlyAddress, useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Copy, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';

const TESTNET = '-3';

export default function OrbitJettonTestnet() {
  const wallet = useTonWallet();
  const [ui] = useTonConnectUI();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!wallet) {
      try { ui.setConnectionNetwork(TESTNET); }
      catch (e) { setError(e?.message || 'Could not select TON Testnet.'); }
    }
  }, [ui, wallet]);

  const isTestnet = wallet?.account?.chain === TESTNET;
  const address = wallet?.account?.address
    ? (() => { try { return toUserFriendlyAddress(wallet.account.address); } catch { return wallet.account.address; } })()
    : '';

  async function resetToTestnet() {
    setError('');
    setNotice('');
    try {
      if (wallet) await ui.disconnect();
      ui.setConnectionNetwork(TESTNET);
      setNotice('Testnet selected. Connect a TON Testnet wallet below.');
    } catch (e) {
      setError(e?.message || 'Could not reset the wallet connection.');
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setNotice('Public Testnet address copied.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard unavailable. Select and copy the address manually.');
    }
  }

  return (
    <section className="orbit-ledger">
      <div className="future-hero">
        <div>
          <span className="future-kicker">ORBIT TOKEN ENGINEERING · TON TESTNET</span>
          <h2>ORB Testnet launch console</h2>
          <p>Connect a dedicated TON Testnet wallet for ORB contract deployment and controlled transfer testing. This workspace cannot submit Mainnet transactions.</p>
        </div>
        <Wallet size={36} />
      </div>

      <div className="card">
        <h3><ShieldCheck size={18}/> Testnet wallet connection</h3>
        {wallet && !isTestnet ? (
          <>
            <p className="error" role="status">A wallet is connected on a different network. Disconnect it before connecting a Testnet wallet.</p>
            <button type="button" className="primary" onClick={resetToTestnet}><RefreshCw size={16}/> Disconnect and select Testnet</button>
          </>
        ) : (
          <>
            <p><b>Required network:</b> TON Testnet (chain ID -3)</p>
            <TonConnectButton />
          </>
        )}
        {wallet && isTestnet && (
          <div className="notice" role="status">
            <b>Testnet wallet connected</b>
            <p>Wallet app: {wallet.device?.appName || 'TON wallet'}</p>
            <p style={{ overflowWrap: 'anywhere' }}>Public address: {address}</p>
            <button type="button" onClick={copyAddress}><Copy size={15}/> {copied ? 'Copied' : 'Copy public address'}</button>
          </div>
        )}
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      <div className="card">
        <h3>Deployment gate</h3>
        <p><b>Configured ORB supply target:</b> 6,000,000,000,000 ORB · 9 decimals.</p>
        <p><b>Current deployment state:</b> No ORB Jetton master contract deployed; no ORB minted.</p>
        <p className="muted">The next operation requires a verified Testnet admin wallet, a separately selected small test mint recipient, generated contract build artifacts, and an explicit wallet signature. Do not share a seed phrase or private key.</p>
        <p className="muted">Testnet tokens have no Mainnet value and do not create ETB backing or redemption rights.</p>
      </div>
    </section>
  );
}
