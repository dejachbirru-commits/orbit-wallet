import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { RefreshCw, ShieldCheck, Info } from 'lucide-react';

const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export default function OrbitSandboxWallet({ session }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const loadBalance = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    setError('');
    const { data, error: queryError } = await db
      .from('orbit_wallet_sandbox_ledger')
      .select('debit_units,credit_units,entry_type,reference,created_at,is_simulation')
      .eq('owner_id', session.user.id)
      .order('created_at', { ascending: true });
    if (queryError) {
      setError(queryError.message || 'Sandbox wallet balance could not be loaded.');
      setRows([]);
    } else {
      setRows(data || []);
      setUpdatedAt(new Date().toISOString());
    }
    setLoading(false);
  }, [session?.user?.id]);

  useEffect(() => { loadBalance(); }, [loadBalance]);

  const balance = useMemo(() => rows.reduce(
    (total, row) => total + BigInt(row.credit_units || 0) - BigInt(row.debit_units || 0),
    0n
  ), [rows]);
  const isSimulation = rows.length > 0 && rows.every(row => row.is_simulation === true);

  return (
    <section className="card orbit-sandbox-wallet" aria-label="ORBIT sandbox wallet balance">
      <div className="orbit-sandbox-head">
        <div>
          <span className="orbit-sandbox-kicker"><ShieldCheck size={13}/> OWNER WALLET · PRIVATE SANDBOX</span>
          <h2>Sandbox ORB balance</h2>
          <p>Separate from the production monetary ledger.</p>
        </div>
        <button type="button" className="orbit-sandbox-refresh" onClick={loadBalance} disabled={loading} aria-label="Refresh sandbox balance">
          <RefreshCw size={16}/> {loading ? 'Loading' : 'Refresh'}
        </button>
      </div>
      <div className="orbit-sandbox-amount" aria-live="polite">
        {loading ? 'Loading…' : error ? 'Unavailable' : balance.toLocaleString('en-US') + ' ORB'}
      </div>
      <div className="orbit-sandbox-status">
        <span className="orbit-sandbox-pill">SIMULATION ONLY</span>
        <span>{rows.length} ledger {rows.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      {error && <p className="error" role="alert">Could not read the private sandbox ledger: {error}</p>}
      {!loading && !error && rows.length === 0 && <p className="muted">No sandbox allocation is recorded for this signed-in account.</p>}
      <p className="orbit-sandbox-disclaimer"><Info size={14}/> {isSimulation ? 'This displayed balance is an internal simulated allocation. It is not issued money, reserve-backed, redeemable, externally transferable or currently spendable.' : 'Sandbox records are isolated from the production ledger and do not represent real funds.'}</p>
      {updatedAt && <small className="orbit-sandbox-updated">Read from Supabase · {new Date(updatedAt).toLocaleTimeString()}</small>}
    </section>
  );
}
