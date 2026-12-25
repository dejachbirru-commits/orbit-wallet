import React from 'react';
import { ShieldCheck, Wallet, ExternalLink } from 'lucide-react';
import { TonConnectButton, useIsConnectionRestored, useTonWallet } from '@tonconnect/ui-react';

export default function OrbitTelegramWallet() {
  const wallet = useTonWallet();
  const restored = useIsConnectionRestored();

  return (
    <section className="orbit-ledger">
      <div className="future-hero">
        <div>
          <span className="future-kicker">ORBIT EXTERNAL WALLET CONNECTION · TON</span>
          <h2>Telegram Wallet connection</h2>
          <p>Connect a TON-compatible wallet to verify wallet connectivity. This does not transfer ORB or other assets.</p>
        </div>
        <Wallet size={36} />
      </div>

      <div className="card">
        <h3><ShieldCheck size={18} /> Connection controls</h3>
        {!restored ? (
          <p className="muted">Restoring any previous wallet connection…</p>
        ) : (
          <TonConnectButton />
        )}
        {wallet ? (
          <div className="notice" role="status">
            <b>Wallet connected</b>
            <p>Wallet app: {wallet.device?.appName || 'TON wallet'}</p>
            <p>Network: {wallet.account?.chain === '-239' ? 'TON Mainnet' : wallet.account?.chain === '-3' ? 'TON Testnet' : 'Unknown / unsupported network'}</p>
            <p className="muted" style={{ overflowWrap: 'anywhere' }}>Connected address: {wallet.account?.address}</p>
          </div>
        ) : (
          <p className="muted">No external wallet is connected. Choose Connect Wallet to approve a connection in your wallet app.</p>
        )}
      </div>

      <div className="card">
        <h3>External transfer status</h3>
        <p><b>Disabled.</b> ORBIT will not request transaction signatures, send TON, transfer tokens, bridge ORB, or change your internal ORB ledger through this connection module.</p>
        <p className="muted">Connecting shares the wallet address and wallet metadata with this app. Disconnect at any time using the wallet menu above.</p>
        <p className="muted"><ExternalLink size={14} /> A wallet connection is not proof of asset ownership, funds, regulatory approval, or transfer eligibility.</p>
      </div>
    </section>
  );
}
