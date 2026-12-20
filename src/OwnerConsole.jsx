import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const sections = [
  ['orbit_profiles', 'User profiles'],
  ['orbit_memberships', 'Access roles'],
  ['orbit_projects', 'Aid and projects'],
  ['orbit_ledger_entries', 'Ledger entries'],
  ['orbit_reconciliations', 'Reconciliations'],
  ['orbit_audit_log', 'Audit events'],
];

export default function OwnerConsole() {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [active, setActive] = useState(false);
  const [counts, setCounts] = useState({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    if (!supabase) { setError('Supabase is not configured. Connect a real project to enable account administration.'); setBusy(false); return; }
    setBusy(true); setError('');
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sign in to your ORBIT account first.');
      setUser(auth.user);
      const { data: membership, error: membershipError } = await supabase
        .from('orbit_memberships').select('role,active').eq('user_id', auth.user.id).maybeSingle();
      if (membershipError) throw membershipError;
      setRole(membership?.role || 'unassigned');
      setActive(Boolean(membership?.active));
      if (membership?.role === 'owner' && membership.active) {
        const results = await Promise.all(sections.map(async ([table]) => {
          const { count, error: countError } = await supabase.from(table).select('*', { count: 'exact', head: true });
          if (countError) throw countError;
          return [table, count ?? 0];
        }));
        setCounts(Object.fromEntries(results));
      } else setCounts({});
    } catch (e) { setError(e.message || 'Could not load ORBIT permissions.'); }
    finally { setBusy(false); }
  }

  useEffect(() => { load(); }, []);

  return <section className="card">
    <h2>ORBIT · Owner console</h2>
    <p className="muted">Administrative access is determined by the authenticated Supabase membership record. This screen cannot grant itself Owner privileges.</p>
    {busy ? <p>Checking your signed-in identity and server-side role…</p> : <>
      {user && <p><b>Signed in:</b> {user.email || user.id}</p>}
      <p><b>Server role:</b> {role || 'not checked'} · <b>Status:</b> {active ? 'Active' : 'Not active'}</p>
      {error && <p className="error">{error}</p>}
      {role === 'owner' && active ? <>
        <h3>System overview</h3>
        {sections.map(([table, label]) => <article key={table}><b>{label}</b><p className="muted">{counts[table] ?? '—'} records visible under Owner permissions</p></article>)}
        <p className="notice">Owner identity verified by the backend. Sensitive actions remain subject to database policies, approval RPCs, and audit logging.</p>
      </> : <div className="card">
        <h3>Owner access not assigned</h3>
        <p>Your account is not currently an active Owner. Ask the Supabase project administrator to bootstrap the verified account in the SQL Editor. Do not use a display name or client-side setting to grant authority.</p>
      </div>}
      <button onClick={load}>Refresh permissions</button>
    </>}
    <p className="muted">This is a role-verification and overview screen, not a completed user-management or banking console. Database migration, RLS validation, and end-to-end testing are still required.</p>
  </section>;
}
