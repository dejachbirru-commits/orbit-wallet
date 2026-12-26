import React, { useState } from 'react';
import { ShieldCheck, Wallet, Copy, Check, ExternalLink } from 'lucide-react';
import { TonConnectButton, useIsConnectionRestored, useTonWallet } from '@tonconnect/ui-react';

const USDT_TON_MASTER = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';

export default function OrbitTelegramWallet() {
  const wallet = useTonWallet();
  const restored = useIsConnectionRestored();
  const [copied, setCopied] = useState('');

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('Copy unavailable — select the address manually.');
    }
  }

  const address = wallet?.account?.address || '';
  const isMainnet = wallet?.account?.chain === '-239';

  return (
    <section className="orbit-ledger">
      <div className="future-hero">
        <div>
          <span className="future-kicker">ORBIT EXTERNAL WALLET CONNECTION · TON</span>
          <h2>TON + USDT wallet bridge</h2>
          <p>Connect Telegram Wallet or another TON Connect-compatible wallet. Receive TON and TON-network USDT at the connected address.</p>
        </div>
        <Wallet size={36} />
      </div>

      <div className="card">
        <h3><ShieldCheck size={18} /> Secure wallet connection</h3>
        {!restored ? <p className="muted">Restoring any previous wallet connection…</p> : <TonConnectButton />}
        {wallet ? (
          <div className="notice" role="status">
            <b>Wallet connected</b>
            <p>Wallet app: {wallet.device?.appName || 'TON wallet'}</p>
            <p>Network: {isMainnet ? 'TON Mainnet' : wallet.account?.chain === '-3' ? 'TON Testnet' : 'Unknown / unsupported network'}</p>
            <p className="muted" style={{ overflowWrap: 'anywhere' }}>Connected address: {address}</p>
            <button type="button" onClick={() => copy(address, 'Wallet address copied.')}>
              {copied === 'Wallet address copied.' ? <Check size={15}/> : <Copy size={15}/>} {copied === 'Wallet address copied.' ? 'Copied' : 'Copy wallet address'}
            </button>
          </div>
        ) : (
          <p className="muted">Connect your wallet to display its receiving address for both supported assets.</p>
        )}
        {copied && copied !== 'Wallet address copied.' && <p className="error" role="alert">{copied}</p>}
      </div>

      {wallet && (
        <div className="card">
          <h3>Receive supported assets</h3>
          <article>
            <b>TON</b>
            <p>Send TON on the TON Mainnet to the connected address above.</p>
            <small className="muted">Network: TON · Asset: TON</small>
          </article>
          <article>
            <b>USDT</b>
            <p>Send USDT as a TON Jetton to the same connected address. Select the TON network in the sending wallet.</p>
            <small className="muted">Network: TON · Asset: USD₮ · Jetton master: {USDT_TON_MASTER}</small>
            <button type="button" onClick={() => copy(USDT_TON_MASTER, 'USDT contract copied.')}>
              {copied === 'USDT contract copied.' ? <Check size={15}/> : <Copy size={15}/>} {copied === 'USDT contract copied.' ? 'Contract copied' : 'Copy USDT contract'}
            </button>
          </article>
          {!isMainnet && <p className="error" role="alert">This wallet is not connected to TON Mainnet. Do not send real assets until you connect to Mainnet.</p>}
          <p className="muted">Only send TON and TON-network USDT. Assets sent on another network may not arrive at this address.</p>
        </div>
      )}

      <div className="card">
        <h3>ORBIT settlement and verification</h3>
        <p><b>On-chain deposits are not yet auto-credited to ORBIT.</b> The wallet connection and receiving address are available, but ORBIT must still verify each transaction on-chain, confirm its finality and asset contract, and reconcile it before updating any internal ledger.</p>
        <p className="muted">This screen does not custody wallet keys, initiate a transfer, create ORB, or claim that a deposit has settled. Never share your recovery phrase or private key.</p>
        <p className="muted"><ExternalLink size={14}/> USDT Jetton master contract on TON: {USDT_TON_MASTER}</p>
      </div>
    </section>
  );
}
