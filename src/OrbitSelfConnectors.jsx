import React, { useMemo, useState } from 'react';
import { TonConnectButton, useIsConnectionRestored, useTonConnectUI, useTonWallet, toUserFriendlyAddress } from '@tonconnect/ui-react';
import { ArrowUpRight, ShieldCheck, Wallet, AlertCircle } from 'lucide-react';

const USDT_TON_MASTER = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const friendlyAddress = (value) => /^[A-Za-z0-9_-]{48}$/.test(String(value || '').trim());
function atomicAmount(value, decimals) {
  const text = String(value || '').trim();
  const re = decimals === 9 ? /^(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,9})?$/ : /^(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,6})?$/;
  if (!re.test(text)) throw new Error('Enter a positive amount with a valid number of decimal places.');
  const [whole, fraction = ''] = text.split('.');
  const result = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0');
  if (result <= 0n) throw new Error('Amount must be greater than zero.');
  return result.toString();
}
function supportsJettons(wallet) {
  return (wallet?.device?.features || []).some(feature => feature?.name === 'SendTransaction' && Array.isArray(feature.itemTypes) && feature.itemTypes.includes('jetton'));
}

export default function OrbitSelfConnectors() {
  const wallet = useTonWallet();
  const restored = useIsConnectionRestored();
  const [tonConnectUI] = useTonConnectUI();
  const [asset, setAsset] = useState('TON');
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const address = useMemo(() => {
    if (!wallet?.account?.address) return '';
    try { return toUserFriendlyAddress(wallet.account.address); } catch { return wallet.account.address; }
  }, [wallet?.account?.address]);
  const mainnet = wallet?.account?.chain === '-239';

  async function send(event) {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!wallet || !address) return setError('Connect your own TON wallet first.');
    if (!mainnet) return setError('Switch the connected wallet to TON Mainnet.');
    const target = recipient.trim();
    if (!friendlyAddress(target)) return setError('Enter a valid 48-character TON destination address.');
    if (target === address) return setError('Recipient must be different from the sending wallet.');
    if (asset === 'USDT' && !supportsJettons(wallet)) return setError('This wallet does not advertise TON Connect Jetton-send support. Use its native USDT transfer screen or a compatible wallet.');
    setBusy(true);
    try {
      const atomic = atomicAmount(amount, asset === 'TON' ? 9 : 6);
      const tx = asset === 'TON'
        ? await tonConnectUI.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 300, network: '-239', messages: [{ address: target, amount: atomic }] })
        : await tonConnectUI.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 300, network: '-239', items: [{ type: 'jetton', master: USDT_TON_MASTER, destination: target, amount: atomic }] });
      setResult({ asset, amount, recipient: target, traceId: tx?.traceId || '', boc: tx?.boc || '' });
      setAmount('');
    } catch (e) {
      setError(e?.message || 'Wallet rejected or failed to submit the transaction.');
    } finally { setBusy(false); }
  }

  return <section className="orbit-ledger">
    <div className="future-hero"><div><span className="future-kicker">ORBIT · OWNER-CONTROLLED CONNECTORS</span><h2>Self Connectors</h2><p>Pay an external TON address directly from a wallet you control. The connected wallet signs every transaction.</p></div><Wallet size={36}/></div>
    <div className="card"><h3><ShieldCheck size={18}/> Connect your own wallet</h3>{!restored ? <p className="muted">Restoring wallet connection…</p> : <TonConnectButton/>}
      {wallet && <div className="notice"><b>Connected wallet</b><p>{wallet.device?.appName || 'TON wallet'} · {mainnet ? 'TON Mainnet' : 'Not on Mainnet'}</p><p style={{overflowWrap:'anywhere'}}>{address}</p></div>}
    </div>
    <form className="card" onSubmit={send}><h3><ArrowUpRight size={18}/> Send to an external wallet</h3>
      <label>Asset</label><select value={asset} onChange={e=>setAsset(e.target.value)}><option value="TON">TON</option><option value="USDT">USDT on TON</option></select>
      <label>Amount</label><input value={amount} onChange={e=>setAmount(e.target.value)} inputMode="decimal" placeholder={asset === 'TON' ? '0.1' : '10.00'} required/>
      <label>Recipient TON address</label><input value={recipient} onChange={e=>setRecipient(e.target.value)} autoComplete="off" placeholder="Paste recipient address" required/>
      <p className="muted">Review network fees and recipient details in your wallet before approving. ORBIT cannot sign or spend without your wallet's confirmation.</p>
      <button className="primary" type="submit" disabled={busy || !wallet || !mainnet}>{busy ? 'Waiting for wallet…' : 'Review and send'}</button>
      {error && <p className="error" role="alert"><AlertCircle size={16}/> {error}</p>}
      {result && <div className="notice" role="status"><b>Wallet accepted the transaction request.</b><p>{result.amount} {result.asset} → {result.recipient}</p><p>Blockchain confirmation is not yet independently verified. Check the transaction in your wallet or TON explorer.</p>{result.traceId && <p>Trace: {result.traceId}</p>}</div>}
    </form>
    <div className="card"><h3>Other payment rails</h3><p><b>TON / USDT:</b> wallet-signed connector available.</p><p><b>ETB / Telebirr / bank:</b> connector interface can be added, but a real payout requires an authorized, funded settlement endpoint. ORBIT will not simulate a payout.</p></div>
  </section>;
}
