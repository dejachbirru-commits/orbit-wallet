import React, { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Phone, ShieldCheck } from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX'
);

export default function PhoneAddress({ session }) {
  const [phone, setPhone] = useState('+251918871908');
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState('ready');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function sendCode() {
    setBusy(true); setError(''); setMessage('');
    const normalized = phone.replace(/[\\s()-]/g, '');
    if (!/^\\+[1-9]\\d{7,14}$/.test(normalized)) {
      setError('Enter a valid international number, such as +251918871908.');
      setBusy(false); return;
    }
    const { error: sendError } = await supabase.auth.updateUser({ phone: normalized });
    if (sendError) setError(sendError.message);
    else { setStage('verify'); setMessage('Verification code requested. Check your phone and enter the code here.'); }
    setBusy(false);
  }

  async function verifyCode() {
    setBusy(true); setError(''); setMessage('');
    const normalized = phone.replace(/[\\s()-]/g, '');
    const { data, error: verifyError } = await supabase.auth.verifyOtp({ phone: normalized, token: otp.trim(), type: 'phone_change' });
    if (verifyError) setError(verifyError.message);
    else if (data?.user?.phone_confirmed_at) {
      setStage('verified');
      setMessage('Phone number verified on your ORBIT sign-in account. It is not yet an external mobile-money payout connection.');
    } else setError('The provider did not confirm this phone number. Please try again.');
    setBusy(false);
  }

  return <section className="phone-payments">
    <div className="phone-pay-hero"><div><span className="phone-pay-kicker">ORBIT PAYMENT IDENTITY</span><h2>Register your phone payment address</h2><p>Verify ownership of your phone number before using it as an ORBIT account identifier.</p></div><div className="phone-pay-mark"><Phone size={42}/><small>PHONE ID</small></div></div>
    <article className="phone-pay-panel" style={{maxWidth:640}}>
      <div className="phone-pay-panel-head"><span><ShieldCheck size={20}/></span><div><h3>Primary receiving number</h3><p>Signed in as {session?.user?.email || 'ORBIT member'}</p></div></div>
      <label>Phone number (international format)</label>
      <input value={phone} onChange={e=>setPhone(e.target.value)} disabled={stage==='verified'} autoComplete="tel" placeholder="+2519XXXXXXXX"/>
      {stage==='ready' && <button className="phone-pay-prepare" disabled={busy} onClick={sendCode}>{busy?'Requesting code…':'Send verification code'}</button>}
      {stage==='verify' && <>
        <label>SMS verification code</label>
        <input value={otp} onChange={e=>setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Enter the code sent to your phone"/>
        <button className="phone-pay-prepare" disabled={busy || !otp.trim()} onClick={verifyCode}>{busy?'Verifying…':'Verify phone number'}</button>
      </>}
      {stage==='verified' && <p className="notice" role="status">Verified phone: {phone}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <p className="phone-pay-disclaimer">SMS delivery requires phone authentication to be enabled and configured for this Supabase project. Verification associates the number with your signed-in ORBIT account; it does not activate Telebirr, bank payouts or cross-network transfers. Never share your OTP.</p>
    </article>
  </section>;
}
