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
const ORBIT_TREASURY_ADDRESS = 'UQCa9-qxIxHNihV97visfhyYNQr5ANvrUR3TPfLXEBpBrFwi';
function rawTonAddress(value) {
  if (typeof value !== 'string') throw new Error('Invalid TON address.');
  if (/^-?[0-9]+:[0-9a-f]{64}$/i.test(value)) return value.toLowerCase();
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const decoded = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  if (decoded.length !== 36) throw new Error('Invalid TON address encoding.');
  const b = decoded.charCodeAt(1), wc = b > 127 ? b - 256 : b;
  const hash = Array.from(decoded.slice(2, 34)).map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return wc + ':' + hash;
}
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
  const [recipient, setRecipient] = useState('UQDqDqWT18_0i4lr-M1Q4w3K-20ZrmLI-EtMCQ51dlnqtA_e');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState('');
  const [deposits, setDeposits] = useState([]);
  const [depositError, setDepositError] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [internalConversion, setInternalConversion] = useState(null);
  const [internalTonBalance, setInternalTonBalance] = useState('0.000000000');
  const [conversionBusy, setConversionBusy] = useState(false);
  const [conversionError, setConversionError] = useState('');
  const [conversionNotice, setConversionNotice] = useState('');
  const [conversionMfaFactorId, setConversionMfaFactorId] = useState('');
  const [conversionMfaChallengeId, setConversionMfaChallengeId] = useState('');
  const [conversionMfaCode, setConversionMfaCode] = useState('');
  const [conversionMfaBusy, setConversionMfaBusy] = useState(false);

  const address = useMemo(() => {
    if (!wallet?.account?.address) return '';
    try { return toUserFriendlyAddress(wallet.account.address); }
    catch { return wallet.account.address; }
  }, [wallet?.account?.address]);
  const isMainnet = wallet?.account?.chain === '-239';
  const canSendUsdt = supportsJettonItems(wallet);
  const isOrbitTreasuryWallet = useMemo(() => {
    if (!wallet?.account?.address) return false;
    try { return rawTonAddress(wallet.account.address) === rawTonAddress(ORBIT_TREASURY_ADDRESS); }
    catch { return false; }
  }, [wallet?.account?.address]);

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

  const loadDeposits = useCallback(async () => {
    setDepositError('');
    const { data, error: queryError } = await db
      .from('orbit_ton_deposit_events')
      .select('id,asset_code,amount_display,sender_address,status,transaction_hash,transaction_utime,detected_at')
      .order('detected_at', { ascending: false })
      .limit(20);
    if (queryError) setDepositError(queryError.message);
    else setDeposits(data || []);
  }, []);

  const scanTreasuryDeposits = useCallback(async () => {
    setScanBusy(true);
    setDepositError('');
    setScanNotice('');
    try {
      const { data, error: scanError } = await db.functions.invoke('orbit-ton-scan-deposits', { body: {} });
      if (scanError) throw scanError;
      setScanNotice(
        'Scan complete · TON: ' + (data?.ton?.newly_detected ?? 0) +
        ' new · USDT: ' + (data?.usdt?.newly_detected ?? 0) +
        ' new. Detected deposits remain unsettled until ledger controls are enabled.'
      );
      await loadDeposits();
    } catch (scanError) {
      setDepositError(scanError?.message || 'Could not scan ORBIT Treasury deposits.');
    } finally {
      setScanBusy(false);
    }
  }, [loadDeposits]);


  const loadInternalConversion = useCallback(async () => {
    setConversionError('');
    const instructionId = '6508d596-d43f-4ae2-a603-88d56d5e7a08';
    const { data: instruction, error: instructionError } = await db
      .from('orbit_ton_conversion_instructions')
      .select('id,source_amount,reference_rate,quoted_destination_amount,status,ledger_debit_posted,blockchain_payout_posted,execution_enabled')
      .eq('id', instructionId)
      .maybeSingle();
    if (instructionError) {
      setConversionError(instructionError.message);
      return;
    }
    setInternalConversion(instruction || null);

    const { data: tonAccount, error: accountError } = await db
      .from('orbit_accounts')
      .select('id')
      .eq('currency_code', 'TON')
      .eq('name', 'ORBIT Internal TON Wallet')
      .eq('status', 'active')
      .maybeSingle();
    if (accountError) {
      setConversionError(accountError.message);
      return;
    }
    if (!tonAccount?.id) {
      setInternalTonBalance('0.000000000');
      return;
    }
    const { data: lines, error: linesError } = await db
      .from('orbit_internal_ton_ledger_lines')
      .select('debit_atomic,credit_atomic')
      .eq('account_id', tonAccount.id);
    if (linesError) {
      setConversionError(linesError.message);
      return;
    }
    const atomic = (lines || []).reduce((sum, line) =>
      sum + BigInt(line.credit_atomic || '0') - BigInt(line.debit_atomic || '0'), 0n);
    const whole = atomic / 1000000000n;
    const fraction = (atomic % 1000000000n).toString().padStart(9, '0');
    setInternalTonBalance(whole.toString() + '.' + fraction);
  }, []);

  const executeInternalConversion = useCallback(async () => {
    if (!internalConversion || internalConversion.status !== 'pending_liquidity') return;
    setConversionError('');
    try {
      const { data: assurance, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assurance?.currentLevel !== 'aal2') {
        const { data: factors, error: factorsError } = await db.auth.mfa.listFactors();
        if (factorsError) throw factorsError;
        const verifiedFactor = (factors?.totp || []).find(factor => factor.status === 'verified');
        if (!verifiedFactor) throw new Error('No verified authenticator factor is available. Open Security Center and complete authenticator setup first.');
        const { data: challenge, error: challengeError } = await db.auth.mfa.challenge({ factorId: verifiedFactor.id });
        if (challengeError) throw challengeError;
        setConversionMfaFactorId(verifiedFactor.id);
        setConversionMfaChallengeId(challenge.id);
        setConversionMfaCode('');
        setConversionNotice('Enter the current code from your authenticator app to authorize this conversion.');
        return;
      }
    } catch (mfaError) {
      setConversionError(mfaError?.message || 'Could not start authenticator verification.');
      return;
    }
    const approved = window.confirm(
      'Convert 2,000,000,000,000 ORB into 10,000,000,000 ORBIT-internal TON units at 0.005? This debits ORB and credits non-withdrawable internal units only. No blockchain TON will be sent and no cash redemption is available.'
    );
    if (!approved) return;
    setConversionBusy(true);
    setConversionError('');
    setConversionNotice('');
    try {
      const { data, error: rpcError } = await db.rpc('orbit_execute_internal_ton_conversion', {
        p_instruction_id: internalConversion.id,
      });
      if (rpcError) throw rpcError;
      setConversionNotice('Internal conversion posted. Journal reference: ' + data + '. No external TON transfer was made.');
      await loadInternalConversion();
    } catch (e) {
      setConversionError(e?.message || 'Internal conversion could not be posted.');
    } finally {
      setConversionBusy(false);
    }
  }, [internalConversion, loadInternalConversion]);

  const verifyConversionMfa = useCallback(async () => {
    if (!conversionMfaFactorId || !conversionMfaChallengeId || !/^\d{6}$/.test(conversionMfaCode.trim())) {
      setConversionError('Enter the six-digit code from your authenticator app.');
      return;
    }
    setConversionMfaBusy(true);
    setConversionError('');
    try {
      const { error: verifyError } = await db.auth.mfa.verify({
        factorId: conversionMfaFactorId,
        challengeId: conversionMfaChallengeId,
        code: conversionMfaCode.trim(),
      });
      if (verifyError) throw verifyError;
      const { data: assurance, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assurance?.currentLevel !== 'aal2') throw new Error('Authenticator was accepted, but this session has not upgraded to AAL2. Refresh the session and try again.');
      setConversionMfaFactorId('');
      setConversionMfaChallengeId('');
      setConversionMfaCode('');
      setConversionNotice('Authenticator verified. Select Review and execute internal conversion again to continue.');
    } catch (verifyError) {
      setConversionError(verifyError?.message || 'Authenticator verification failed.');
    } finally {
      setConversionMfaBusy(false);
    }
  }, [conversionMfaFactorId, conversionMfaChallengeId, conversionMfaCode]);

  useEffect(() => { loadInternalConversion(); }, [loadInternalConversion]);

  useEffect(() => { loadActivity(); }, [loadActivity]);
  useEffect(() => { loadDeposits(); }, [loadDeposits]);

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
    if (!isOrbitTreasuryWallet) return setError('For this ORBIT Treasury route, connect the wallet that controls the registered ORBIT Treasury address. A personal wallet cannot spend ORBIT Treasury assets.');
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


      <div className="card">
        <div className="oc-panel-head">
          <h3><ShieldCheck size={18}/> ORBIT internal TON conversion</h3>
          <button type="button" onClick={loadInternalConversion}><RefreshCw size={15}/> Refresh</button>
        </div>
        <p><b>Internal reference rate:</b> 1 ORB = 0.005 ORBIT-internal TON</p>
        <p><b>Conversion instruction:</b> 2,000,000,000,000 ORB → 10,000,000,000.000000000 internal units</p>
        <p><b>Current internal TON balance:</b> {internalTonBalance}</p>
        {internalConversion ? (
          <>
            <p><b>Status:</b> {internalConversion.status.replaceAll('_', ' ')}</p>
            <p className="muted">Internal units only. They are not TON Mainnet assets, cannot be withdrawn to a blockchain wallet, and cannot be redeemed for cash.</p>
            {internalConversion.status === 'pending_liquidity' && (
              <>
                {conversionMfaChallengeId && (
                  <div className="notice" role="group" aria-label="Authenticator verification">
                    <label htmlFor="orbit-conversion-mfa-code">Authenticator code</label>
                    <input
                      id="orbit-conversion-mfa-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={conversionMfaCode}
                      onChange={event => setConversionMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit code"
                    />
                    <button type="button" className="primary" disabled={conversionMfaBusy || conversionMfaCode.length !== 6} onClick={verifyConversionMfa}>
                      {conversionMfaBusy ? 'Verifying…' : 'Verify authenticator'}
                    </button>
                  </div>
                )}
                <button type="button" className="primary" disabled={conversionBusy || conversionMfaBusy || Boolean(conversionMfaChallengeId)} onClick={executeInternalConversion}>
                {conversionBusy ? 'Posting securely…' : 'Review and execute internal conversion'}
                </button>
              </>
            )}
            {internalConversion.status === 'converted_internal' && <p className="notice">Internal conversion posted. External blockchain payout remains disabled.</p>}
          </>
        ) : <p className="muted">No conversion instruction is available for this signed-in account.</p>}
        {conversionNotice && <p className="notice" role="status">{conversionNotice}</p>}
        {conversionError && <p className="error" role="alert">{conversionError}</p>}
      </div>

      <div className="card">
        <div className="oc-panel-head">
          <h3><ShieldCheck size={18}/> ORBIT Treasury deposits</h3>
          <button type="button" onClick={scanTreasuryDeposits} disabled={scanBusy}>
            <RefreshCw size={15}/> {scanBusy ? 'Scanning Mainnet…' : 'Scan deposits'}
          </button>
        </div>
        <p><b>TON Mainnet treasury</b></p>
        <p style={{ overflowWrap: 'anywhere' }}>UQCa9-qxIxHNihV97visfhyYNQr5ANvrUR3TPfLXEBpBrFwi</p>
        <p className="muted">This is the separately registered ORBIT Treasury address. Scans cover the most recent seven days and check native TON plus official TON USDT.</p>
        {scanNotice && <p className="notice" role="status">{scanNotice}</p>}
        {depositError && <p className="error" role="alert">{depositError}</p>}
        {deposits.length === 0 ? <p className="muted">No treasury deposit events recorded yet. Run a scan to check Mainnet.</p> : deposits.map(item => (
          <article key={item.id}>
            <b>{item.amount_display} {item.asset_code}</b>
            <span>{item.status.replaceAll('_', ' ')} · {item.transaction_utime ? new Date(item.transaction_utime * 1000).toLocaleString() : new Date(item.detected_at).toLocaleString()}</span>
            {item.sender_address && <small className="muted">From: {item.sender_address}</small>}
            <small className="muted">Transaction: {item.transaction_hash}</small>
            <a href={'https://tonviewer.com/transaction/' + encodeURIComponent(item.transaction_hash)} target="_blank" rel="noreferrer">View on TON Explorer</a>
          </article>
        ))}
        <p className="muted">Detection is not settlement. These events are not added to ORB, ETB, or another wallet balance. Ledger posting remains disabled until the corresponding TON and USDT asset accounts and reconciliation controls are configured.</p>
      </div>

      <div className="card">
        <h3><ShieldCheck size={18}/> Send from ORBIT Treasury</h3>
        <p><b>Registered treasury:</b></p>
        <p style={{ overflowWrap: 'anywhere' }}>{ORBIT_TREASURY_ADDRESS}</p>
        {wallet && isMainnet && isOrbitTreasuryWallet ? (
          <form onSubmit={sendAsset}>
            <p className="notice">Treasury wallet connected. Transfers will be signed by the connected treasury wallet and checked against TON Mainnet.</p>
            <label htmlFor="orbit-treasury-asset">Asset</label>
            <select id="orbit-treasury-asset" value={asset} onChange={event => setAsset(event.target.value)}>
              <option value="TON">TON</option>
              <option value="USDT" disabled={!canSendUsdt}>USDT {!canSendUsdt ? '(wallet does not support Jetton send)' : ''}</option>
            </select>
            <label htmlFor="orbit-treasury-recipient">External recipient TON address</label>
            <input id="orbit-treasury-recipient" value={recipient} onChange={event => setRecipient(event.target.value)} placeholder="Telegram Wallet TON Mainnet address" autoComplete="off" required />
            <label htmlFor="orbit-treasury-amount">Amount ({asset})</label>
            <input id="orbit-treasury-amount" value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" placeholder={asset === 'TON' ? '0.01' : '1.00'} required />
            <button type="submit" className="primary" disabled={busy || (asset === 'USDT' && !canSendUsdt)}>
              <ArrowUpRight size={16}/> {busy ? 'Waiting for treasury wallet…' : 'Review and send from ORBIT Treasury'}
            </button>
            <p className="muted">The treasury wallet itself displays the transaction for signing. Verify recipient and amount there. Network fees apply. This sends treasury TON/USDT; it does not debit ORB ledger units.</p>
          </form>
        ) : (
          <>
            <p className="error" role="status">{wallet ? (isMainnet ? 'Connected wallet does not control the registered ORBIT Treasury address. Treasury spending is locked to the exact configured treasury account.' : 'Connect the registered treasury wallet on TON Mainnet.') : 'Connect the wallet that controls the registered ORBIT Treasury address using the secure wallet connector above.'}</p>
            <p className="muted">No seed phrase or private key is requested or stored by ORBIT.</p>
          </>
        )}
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

          <div className="card">
            <h3><ArrowUpRight size={18}/> External wallet sending paused</h3>
            <p className="muted">This connected-wallet route is hidden to prevent confusion. Your requested transfer must debit ORBIT Treasury, not your personal Telegram-connected wallet.</p>
            <p className="muted">Use the ORBIT Treasury transfer panel above. It remains disabled until a secure Treasury signer, verified spendable Mainnet balance, fee quote, and authorized submission service are configured.</p>
          </div>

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
        <p><b>Automatic ledger settlement and withdrawals from ORBIT custody are not active yet.</b> The treasury scanner above records verified candidate deposits separately from your connected personal wallet. The current integration supports wallet-signed TON transfers and USDT transfers only when the connected wallet advertises Jetton transfer capability. These are sent from the connected external wallet, not from ORBIT Treasury.</p>
        <p className="muted">No private keys or recovery phrases are collected. ORBIT does not custody these connected-wallet assets. Incoming deposits to a personal wallet are not ORBIT treasury funds.</p>
        <p className="muted"><ExternalLink size={14}/> Official USDT TON Jetton master: {USDT_TON_MASTER}</p>
      </div>
    </section>
  );
}
