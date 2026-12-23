import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { ShieldCheck, ShieldAlert, Smartphone, LogOut, RefreshCw, LockKeyhole, AlertTriangle, CheckCircle2 } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX'
);

export default function OrbitSecurityCenter({ session, requireMfa = false, requireEnrollment = false, onVerified }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [events, setEvents] = useState([]);
  const [isOwner, setIsOwner] = useState(false);
  const [factors, setFactors] = useState([]);
  const [qr, setQr] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [showSetupSecret, setShowSetupSecret] = useState(false);
  const [factorId, setFactorId] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true); setError('');
    try {
      const [factorResult, roleResult, eventResult] = await Promise.all([
        db.auth.mfa.listFactors(),
        db.from('orbit_revenue_owner_roles').select('role').eq('user_id', session.user.id).eq('active', true).maybeSingle(),
        db.from('orbit_security_events').select('id,user_id,event_type,severity,summary,details,status,created_at,handled_at').order('created_at', { ascending: false }).limit(100)
      ]);
      if (factorResult.error) throw factorResult.error;
      if (roleResult.error && roleResult.error.code !== 'PGRST116') throw roleResult.error;
      if (eventResult.error) throw eventResult.error;
      setFactors(factorResult.data?.totp || []);
      setIsOwner(roleResult.data?.role === 'owner');
      setEvents(eventResult.data || []);
    } catch (e) { setError(e.message || 'Could not load security status.'); }
    finally { setLoading(false); }
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  async function beginEnrollment() {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data: existing, error: listError } = await db.auth.mfa.listFactors();
      if (listError) throw listError;
      for (const factor of (existing?.totp || []).filter(f => f.status !== 'verified')) {
        const { error: removeError } = await db.auth.mfa.unenroll({ factorId: factor.id });
        if (removeError) throw new Error('ORBIT could not clear an unfinished authenticator setup. Sign out and sign back in, then retry. Details: ' + removeError.message);
      }
      const { data: remaining, error: refreshError } = await db.auth.mfa.listFactors();
      if (refreshError) throw refreshError;
      if ((remaining?.totp || []).some(f => f.status !== 'verified')) {
        throw new Error('An unfinished authenticator record is still present. Please retry setup or contact ORBIT support; do not delete a verified factor.');
      }
      const { data, error: enrollError } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ORBIT Wallet' });
      if (enrollError) throw enrollError;
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSetupSecret(data.totp.secret || '');
      setShowSetupSecret(false);
      setChallengeId('');
      setNotice('Scan this QR code with an authenticator app, then enter its current six-digit code.');
    } catch (e) { setError(e.message || 'Could not start authenticator setup.'); }
    finally { setBusy(false); }
  }

  async function verifyCode(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      let activeFactorId = factorId;
      if (!activeFactorId) {
        const verified = factors.find(f => f.status === 'verified') || factors[0];
        if (!verified) throw new Error('No authenticator factor is available. Set one up first.');
        activeFactorId = verified.id;
      }
      let challenge = challengeId;
      if (!challenge) {
        const { data, error: challengeError } = await db.auth.mfa.challenge({ factorId: activeFactorId });
        if (challengeError) throw challengeError;
        challenge = data.id;
      }
      const { error: verifyError } = await db.auth.mfa.verify({ factorId: activeFactorId, challengeId: challenge, code: code.trim() });
      if (verifyError) throw verifyError;
      setQr(''); setSetupSecret(''); setShowSetupSecret(false); setCode(''); setChallengeId(''); setFactorId('');
      setNotice('Authenticator verified. This session now has the stronger authentication level.');
      await load();
      onVerified?.();
    } catch (e) { setError(e.message || 'Authenticator verification failed.'); }
    finally { setBusy(false); }
  }

  async function signOutOtherSessions() {
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: signOutError } = await db.auth.signOut({ scope: 'others' });
      if (signOutError) throw signOutError;
      setNotice('Other sessions have been signed out. This device remains signed in.');
    } catch (e) { setError(e.message || 'Could not revoke other sessions.'); }
    finally { setBusy(false); }
  }

  async function handleEvent(id, status) {
    setError('');
    const { error: updateError } = await db.from('orbit_security_events')
      .update({ status, handled_by: session.user.id, handled_at: new Date().toISOString() }).eq('id', id);
    if (updateError) { setError(updateError.message); return; }
    await load();
  }

  const openEvents = events.filter(e => e.status === 'open').length;
  const verifiedFactor = factors.some(f => f.status === 'verified');

  if (requireMfa || requireEnrollment) return <main className="orbit-security-gate">
    <section className="card orbit-security-card">
      <div className="orbit-security-icon"><LockKeyhole size={30}/></div>
      <span className="orbit-security-kicker">{requireEnrollment ? 'WALLET SETUP SECURITY REQUIRED' : 'ADDITIONAL VERIFICATION REQUIRED'}</span>
      <h1>{requireEnrollment ? 'Set up wallet protection' : 'Verify your identity'}</h1>
      <p>{requireEnrollment ? 'ORBIT requires an authenticator app before you can open the wallet or post transactions. This protects your balance if your password is stolen.' : 'Enter your six-digit authenticator code before opening the wallet.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {requireEnrollment && !qr && <button className="primary" type="button" onClick={beginEnrollment} disabled={busy}>{busy ? 'Preparing secure setup…' : 'Set up authenticator'}</button>}
      {qr && <div className="orbit-security-enroll">
        <p>Scan this QR code with your authenticator app:</p>
        <img src={qr} alt="Authenticator setup QR code"/>
        {setupSecret && <div className="orbit-security-manual-key">
          <p><b>Can't scan? Enter setup key manually.</b></p>
          <label htmlFor="orbit-mfa-secret">Account name</label>
          <input id="orbit-mfa-account" readOnly value="ORBIT Wallet"/>
          <label htmlFor="orbit-mfa-secret">Your key (secret)</label>
          <input id="orbit-mfa-secret" type={showSetupSecret ? 'text' : 'password'} readOnly value={setupSecret} onFocus={e => e.target.select()} autoComplete="off" spellCheck="false"/>
          <div className="orbit-security-key-actions">
            <button type="button" onClick={() => setShowSetupSecret(v => !v)}>{showSetupSecret ? 'Hide key' : 'Show key'}</button>
            <button type="button" onClick={() => navigator.clipboard?.writeText(setupSecret).then(() => setNotice('Setup key copied. Paste it only into your authenticator app.')).catch(() => setError('Copy was unavailable. Reveal the key and copy it manually.'))}>Copy setup key</button>
          </div>
          <p>In Google Authenticator choose Enter a setup key, name it ORBIT Wallet, and select Time based. The QR code and key are equivalent credentials. Never share, message, or screenshot either one.</p>
        </div>}
      </div>}
      {(!requireEnrollment || qr) && <form onSubmit={verifyCode} className="orbit-security-form">
        <label htmlFor="orbit-mfa-code">Six-digit authenticator code</label>
        <input id="orbit-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0,6))} placeholder="000000"/>
        <button className="primary" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : requireEnrollment ? 'Enable protection and open wallet' : 'Verify and open wallet'}</button>
      </form>}
      <button type="button" className="orbit-security-link" onClick={() => db.auth.signOut()}>Sign out instead</button>
    </section>
  </main>;

  return <section className="orbit-security">
    <div className="orbit-security-hero"><div><span>ORBIT PROTECTION CENTRE</span><h2>Security & fraud alerts</h2><p>Layered account protection, suspicious-click monitoring and incident review.</p></div><button type="button" onClick={load} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="orbit-security-stats">
      <article><ShieldAlert/><b>{openEvents}</b><span>Open alerts</span></article>
      <article><ShieldCheck/><b>{verifiedFactor ? 'ON' : 'OFF'}</b><span>Authenticator MFA</span></article>
      <article><AlertTriangle/><b>{events.filter(e => e.severity === 'high' || e.severity === 'critical').length}</b><span>High priority alerts</span></article>
    </div>
    <div className="card orbit-security-card">
      <div className="orbit-security-section-title"><LockKeyhole/><div><h3>Two-factor authentication</h3><p>Use an authenticator app to add a second login factor.</p></div></div>
      {verifiedFactor ? <p className="orbit-security-good"><CheckCircle2 size={17}/> Authenticator is enabled for this account.</p> : <><p className="muted">Not enabled yet. Add an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</p><button type="button" className="primary" onClick={beginEnrollment} disabled={busy}>Set up authenticator</button></>}
      {qr && <div className="orbit-security-enroll"><p>Scan this code in your authenticator app:</p><img src={qr} alt="Authenticator setup QR code"/>{setupSecret && <div className="orbit-security-manual-key"><label htmlFor="orbit-security-secret">Your key (secret)</label><input id="orbit-security-secret" type={showSetupSecret ? 'text' : 'password'} readOnly value={setupSecret} onFocus={e => e.target.select()} autoComplete="off" spellCheck="false"/><div className="orbit-security-key-actions"><button type="button" onClick={() => setShowSetupSecret(v => !v)}>{showSetupSecret ? 'Hide key' : 'Show key'}</button><button type="button" onClick={() => navigator.clipboard?.writeText(setupSecret).then(() => setNotice('Setup key copied. Paste it only into your authenticator app.')).catch(() => setError('Copy was unavailable. Reveal the key and copy it manually.'))}>Copy setup key</button></div><p>Use Time based in your authenticator app. The QR code and key are equivalent credentials; keep both private.</p></div>}<form onSubmit={verifyCode}><label htmlFor="orbit-enroll-code">Six-digit code</label><input id="orbit-enroll-code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" required value={code} onChange={e => setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/><button className="primary" type="submit" disabled={busy || code.length !== 6}>Confirm authenticator</button></form></div>}
    </div>
    <div className="card orbit-security-card">
      <div className="orbit-security-section-title"><Smartphone/><div><h3>Session protection</h3><p>Revoke other active sessions if you suspect another device has access.</p></div></div>
      <button type="button" onClick={signOutOtherSessions} disabled={busy}> <LogOut size={16}/> Sign out other sessions</button>
      <p className="muted">This keeps the current device signed in. For a lost or stolen device, change your password too.</p>
    </div>
    <div className="card orbit-security-card">
      <div className="orbit-security-section-title"><ShieldAlert/><div><h3>{isOwner ? 'All-wallet security incidents' : 'Your security alerts'}</h3><p>{isOwner ? 'Owner view across member accounts. Sensitive details are minimized.' : 'Alerts associated with your own account.'}</p></div></div>
      {loading ? <p>Loading alerts…</p> : events.length ? events.map(e => <article className="orbit-security-event" key={e.id}><div className="orbit-security-event-top"><span className={'orbit-security-severity severity-'+e.severity}>{e.severity}</span><span>{new Date(e.created_at).toLocaleString()}</span></div><b>{e.summary}</b><small>{e.event_type.replaceAll('_',' ')}{isOwner && e.user_id ? ' · member '+e.user_id.slice(0,8) : ''}</small><div className="orbit-security-event-actions"><span className="orbit-security-state">{e.status}</span>{isOwner && e.status !== 'resolved' && <button type="button" onClick={() => handleEvent(e.id, 'resolved')}>Mark resolved</button>}</div></article>) : <p className="muted">No security alerts have been recorded.</p>}
    </div>
    <div className="card orbit-security-note"><h3>Protection status and limits</h3><ul><li>Rapid duplicate campaign clicks and unusually high member click bursts are rejected before they can count as payable traffic.</li><li>Security events are written by trusted database logic; members cannot create or edit their own alerts.</li><li>Supabase authentication rate limits remain active. CAPTCHA and leaked-password protection require provider dashboard configuration.</li><li>Never share passwords, authenticator codes, recovery codes or private keys with anyone.</li></ul></div>
  </section>;
}
