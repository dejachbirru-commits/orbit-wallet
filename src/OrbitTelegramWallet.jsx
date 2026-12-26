import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  TonConnectButton,
  toUserFriendlyAddress,
  useIsConnectionRestored,
  useTonConnectUI,
  useTonWallet,
} from '@tonconnect/ui-react';
import { ArrowDownToLine, ArrowUpRight, Check, Copy, ExternalLink, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';

const USDT_TON_MASTER = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

function toAtomicAmount(value, decimals) {
  const text = String(value).trim();
  const pattern = decimals === 0
    ? /^(?:0|[1-9][0-9]*)$/
    : new RegExp('^(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,' + decimals + '})?$');
  if (!pattern.test(text)) throw new Error('Enter a positive amount with no more than ' + decimals + ' decimal places.');
  const [whole, fraction = ''] = text.split('.');
  const atomic = BigInt(whole) * (10n ** BigInt(decimals)) +
    BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0');
  if (atomic <= 0n) throw new Error('Amount must be greater than zero.');
  return atomic.toString();
}

function validFriendlyAddress(value) {
  return /^[A-Za-z0-9_-]{48}$/.test(String(value || '').trim());
}

function supportsJettonItems(wallet) {
  const features = wallet?.device?.features || [];
  return features.some(feature =>
    feature && typeof feature === 'object' &&
    feature.name === 'SendTransaction' &&
    Array.isArray(feature.itemTypes) &&
    feature.itemTypes.includes('jetton')
  );
}

export default function OrbitTelegramWallet() {
  const wallet = useTonWallet();
  const restored = useIsConnectionRestored();
  const [tonConnectUI] = useTonConnectUI();
  const [copied, setCopied] = useState('');
  const [asset, setAsset] = useState('TON');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState('');

  const address = useMemo(() => {
    if (!wallet?.account?.address) return '';
    try { return toUserFriendlyAddress(wallet.account.address); }
    catch { return wallet.account.address; }
  }, [wallet?.account?.address]);
  const isMainnet = wallet?.account?.chain === '-239';
  const canSendUsdt = supportsJettonItems(wallet);

  const loadActivity = useCallback(async () => {
    if (!wallet) return;
    setActivityError('');
    const { data, error: queryError } = await db
      .from('orbit_ton_transfer_activity')
      .select('id,asset_code,amount_display,recipient_address,status,created_at,tonconnect_trace_id,chain_transaction_hash')
      .order('created_at', { ascending: false })
      .limit(15);
    if (queryError) setActivityError(queryError.message);
    else setActivity(data || []);
  }, [wallet?.account?.address]);

  useEffect(() => { loadActivity(); }, [loadActivity]);

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('Copy unavailable — select the address manually.');
    }
  }

  async function verifyActivity(activityId) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const { data, error: verifyError } = await db.functions.invoke('orbit-ton-verify-transfer', {
        body: { activity_id: activityId },
      });
      if (verifyError) throw verifyError;
      setNotice(data?.message || ('Verification status: ' + (data?.status || 'pending')));
      await loadActivity();
    } catch (verifyError) {
      setError(verifyError?.message || 'Could not verify this transfer on TON Mainnet.');
    } finally {
      setBusy(false);
    }
  }

  async function sendAsset(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!wallet || !address) return setError('Connect your TON wallet first.');
    if (!isMainnet) return setError('Connect to TON Mainnet before sending real assets.');
    const target = recipient.trim();
    if (!validFriendlyAddress(target)) return setError('Enter a valid 48-character TON user-friendly destination address.');
    if (target === address) return setError('The destination is the same as your connected wallet.');
    if (asset === 'USDT' && !canSendUsdt) {
      return setError('This connected wallet does not advertise TON Connect Jetton transfer support. Use its native USDT send screen, or connect a wallet that supports Jetton transfers.');
    }

    setBusy(true);
    try {
      const decimals = asset === 'TON' ? 9 : 6;
      const atomic = toAtomicAmount(amount, decimals);
      let result;
      if (asset === 'TON') {
        result = await tonConnectUI.sendTransaction({
          validUntil: Math.floor(Date.now() / 1000) + 300,
          network: '-239',
          messages: [{ address: target, amount: atomic }],
        });
      } else {
        result = await tonConnectUI.sendTransaction({
          validUntil: Math.floor(Date.now() / 1000) + 300,
          network: '-239',
          items: [{
            type: 'jetton',
            master: USDT_TON_MASTER,
            destination: target,
            amount: atomic,
          }],
        });
      }

      const idempotencyKey = crypto.randomUUID();
      const { data: recorded, error: recordError } = await db.functions.invoke('orbit-ton-record-transfer', {
        body: {
          idempotency_key: idempotencyKey,
          wallet_address: address,
          network: '-239',
          asset_code: asset,
          recipient_address: target,
          amount_atomic: atomic,
          amount_display: amount.trim(),
          transaction_boc: result?.boc || null,
          tonconnect_trace_id: result?.traceId || null,
        },
      });

      if (recordError) {
        setNotice('Your wallet accepted the transaction request. ORBIT could not save its activity record; keep this reference: ' + (result?.traceId || 'no trace ID returned') + '. Check the blockchain before treating it as confirmed.');
      } else {
        setNotice(asset + ' transaction request submitted from your connected wallet. ORBIT activity status: ' + (recorded?.status || 'submitted_unverified') + '. Blockchain confirmation is still pending.');
      }
      setAmount('');
      await loadActivity();
    } catch (sendError) {
      setError(sendError?.message || 'The wallet transaction request failed or was rejected.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="orbit-ledger">
      <div className="future-hero">
        <div>
          <span className="future-kicker">ORBIT EXTERNAL WALLET CONNECTION · TON</span>
          <h2>TON + USDT wallet bridge</h2>
          <p>Connect Telegram Wallet or another TON Connect-compatible wallet to receive and send TON and official USDT on TON Mainnet.</p>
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
          <p className="muted">Connect Telegram Wallet to display your receiving address and enable wallet-signed transfers.</p>
        )}
        {copied && copied !== 'Wallet address copied.' && <p className="error" role="alert">{copied}</p>}
      </div>

      {wallet && (
        <>
          <div className="card">
            <h3><ArrowDownToLine size={18}/> Receive TON and USDT</h3>
            <p>Share your connected wallet address with the sender. It can receive TON and TON-network USDT.</p>
            <p style={{ overflowWrap: 'anywhere' }}><b>{address}</b></p>
            <button type="button" onClick={() => copy(address, 'Wallet address copied.')}>
              <Copy size={15}/> Copy receiving address
            </button>
            <p className="muted">Only send assets on the TON Mainnet to this address. This is your connected wallet address, not an ORBIT-controlled custody address.</p>
          </div>

          <form className="card" onSubmit={sendAsset}>
            <h3><ArrowUpRight size={18}/> Send from Telegram Wallet</h3>
            <label htmlFor="orbit-ton-asset">Asset</label>
            <select id="orbit-ton-asset" value={asset} onChange={e => setAsset(e.target.value)}>
              <option value="TON">TON</option>
              <option value="USDT">USDT · TON Jetton</option>
            </select>
            {asset === 'USDT' && <p className="muted">Official Tether TON Jetton master: {USDT_TON_MASTER} · 6 decimal places. {canSendUsdt ? 'This wallet advertises Jetton transfer support.' : 'This wallet has not advertised Jetton transfer support.'}</p>}
            <label htmlFor="orbit-ton-recipient">Recipient TON address</label>
            <input id="orbit-ton-recipient" required autoComplete="off" spellCheck="false" value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="EQ… or UQ…"/>
            <label htmlFor="orbit-ton-amount">Amount ({asset})</label>
            <input id="orbit-ton-amount" required inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} placeholder={asset === 'TON' ? '0.1' : '1.00'}/>
            <button className="primary" type="submit" disabled={busy || !isMainnet || (asset === 'USDT' && !canSendUsdt)}>
              {busy ? 'Waiting for wallet…' : 'Review and send ' + asset}
            </button>
            {!isMainnet && <p className="error">Sending is disabled until the wallet is connected to TON Mainnet.</p>}
            <p className="muted">The wallet will show the transaction for your review and signature. Check the recipient and amount carefully; blockchain transfers can be irreversible.</p>
          </form>

          <div className="card">
            <div className="oc-panel-head">
              <h3>ORBIT transfer activity</h3>
              <button type="button" onClick={loadActivity}><RefreshCw size={15}/> Refresh</button>
            </div>
            {activityError && <p className="error" role="alert">{activityError}</p>}
            {activity.length === 0 ? <p className="muted">No TON or USDT transfer requests have been recorded yet.</p> : activity.map(item => (
              <article key={item.id}>
                <b>{item.amount_display} {item.asset_code}</b>
                <span>To: {item.recipient_address}</span>
                <span>{item.status.replaceAll('_', ' ')} · {new Date(item.created_at).toLocaleString()}</span>
                {item.tonconnect_trace_id && <small className="muted">Trace: {item.tonconnect_trace_id}</small>}
                {item.chain_transaction_hash && <small className="muted">Chain transaction: {item.chain_transaction_hash}</small>}
                {item.status === 'submitted_unverified' && <button type="button" disabled={busy} onClick={() => verifyActivity(item.id)}>Verify on TON Mainnet</button>}
              </article>
            ))}
            <p className="muted">A recorded request is not a blockchain confirmation. ORBIT does not credit its internal ledger from this activity log.</p>
          </div>
        </>
      )}

      <div className="card">
        <h3>ORBIT settlement and verification</h3>
        <p><b>Automatic deposit crediting and withdrawals from ORBIT custody are not active yet.</b> The current integration connects your own wallet, supports wallet-signed TON transfers, and supports USDT transfers only when the connected wallet advertises Jetton transfer capability.</p>
        <p className="muted">No private keys or recovery phrases are collected. ORBIT does not custody these connected-wallet assets. Incoming deposits to a personal wallet are not ORBIT treasury funds.</p>
        <p className="muted"><ExternalLink size={14}/> Official USDT TON Jetton master: {USDT_TON_MASTER}</p>
      </div>
    </section>
  );
}
