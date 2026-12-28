import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { parseMinorUnits } from './money.js';
import { createClient } from '@supabase/supabase-js';
import OrbitReceipt from './OrbitReceipt.jsx';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co';
// Supabase publishable keys are intended for browser use; access remains governed by RLS.
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX';
const configured = Boolean(supabaseUrl && supabaseAnonKey);
const supabase = configured ? createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

const TYPES = ['cash','bank','mobile_money','accounts_receivable','inventory','fixed_asset','prepaid_expense','loan_receivable','accounts_payable','customer_funds','loan_payable','equity','capital','retained_earnings','sales_revenue','service_revenue','advertising_revenue','commission_income','interest_income','donation_income','grant_income','other_income','operating_expense','entertainment','marketing','advertising','payroll','rent','utilities','travel','fees','taxes','takedown','refunds','other_expense','clearing','suspense','reserves','custom','personal','business','savings','investment','project','humanitarian','community','trade','lending','borrowing','treasury','escrow'];
const ACCOUNT_CLASSES = ['asset','liability','equity','income','expense'];
const DEFAULT_CLASS_BY_TYPE = {
  cash:'asset', bank:'asset', mobile_money:'asset', accounts_receivable:'asset',
  inventory:'asset', fixed_asset:'asset', prepaid_expense:'asset', loan_receivable:'asset',
  personal:'liability', business:'liability', savings:'liability', customer_funds:'liability',
  accounts_payable:'liability', loan_payable:'liability', borrowing:'liability', escrow:'liability',
  equity:'equity', capital:'equity', retained_earnings:'equity',
  sales_revenue:'income', service_revenue:'income', advertising_revenue:'income',
  commission_income:'income', interest_income:'income', donation_income:'income',
  grant_income:'income', other_income:'income',
  operating_expense:'expense', entertainment:'expense', marketing:'expense', advertising:'expense',
  payroll:'expense', rent:'expense', utilities:'expense', travel:'expense', fees:'expense',
  taxes:'expense', takedown:'expense', refunds:'expense', other_expense:'expense'
};
const defaultNormalBalance = accountClass => ['liability','equity','income'].includes(accountClass) ? 'credit' : 'debit';
const CURRENCIES = ['ETB','USD','EUR','GBP','AED','KES','NGN','ZAR','JPY','CHF','CAD','AUD','ORB'];
// ETB wallet credits must come from verified settlement, never member-authored journals.
const JOURNAL_CURRENCIES = CURRENCIES.filter(code => code !== 'ETB');
const CURRENCY_EXPONENT = { JPY: 0 }; // Other supported currencies use two minor-unit decimal places.
const createJournalReference = () => {
  const token = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()
    : Math.random().toString(36).slice(2, 18).toUpperCase();
  return 'ORBIT-JRN-' + new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + token;
};
const formatMinor = (value, code) => {
  const exponent = CURRENCY_EXPONENT[code] ?? 2;
  const minor = BigInt(value || 0);
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const scale = 10n ** BigInt(exponent);
  const whole = (absolute / scale).toLocaleString();
  const fraction = exponent ? '.' + (absolute % scale).toString().padStart(exponent, '0') : '';
  return (negative ? '-' : '') + whole + fraction;
};

export default function OrbitLedger({ onNavigate = () => {} }) {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [accounts, setAccounts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [name, setName] = useState('ORBIT Wallet');
  const [type, setType] = useState('cash');
  const [accountClass, setAccountClass] = useState('asset');
  const [normalBalance, setNormalBalance] = useState('debit');
  const [accountCode, setAccountCode] = useState('');
  const [editingAccountId, setEditingAccountId] = useState(null);
  const [editingAccountName, setEditingAccountName] = useState('');
  const [editingAccountCode, setEditingAccountCode] = useState('');
  const [journalLines, setJournalLines] = useState([{accountId:'',side:'debit',amount:''},{accountId:'',side:'credit',amount:''}]);
  const [accountCurrency, setAccountCurrency] = useState('ORB');
  const [ledgerCurrency, setLedgerCurrency] = useState('ORB');
  const [debitAccount, setDebitAccount] = useState('');
  const [creditAccount, setCreditAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState(createJournalReference);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [monetary, setMonetary] = useState(null);
  const [monetaryProfile, setMonetaryProfile] = useState(null);
  const [mainTreasury, setMainTreasury] = useState(null);
  const [monetaryError, setMonetaryError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [openingSupply, setOpeningSupply] = useState(null);
  const [supplyBusy, setSupplyBusy] = useState(false);
  const [statementAccountId, setStatementAccountId] = useState('');
  const [statementLines, setStatementLines] = useState([]);
  const [statementBusy, setStatementBusy] = useState(false);
  const [statementError, setStatementError] = useState('');
  const [statementSearch, setStatementSearch] = useState('');
  const [statementFrom, setStatementFrom] = useState('');
  const [statementTo, setStatementTo] = useState('');

  const loadData = useCallback(async () => {
    if (!supabase) return;
    if (!session?.user?.id) return;
    const [a, e] = await Promise.all([
      supabase.from('orbit_account_balances')
        .select('account_id,owner_id,name,account_type,account_class,normal_balance,account_code,currency_code,status,total_debits_minor,total_credits_minor,net_debit_minor,posted_entry_count')
        .eq('owner_id', session.user.id)
        .order('name',{ascending:true}),
      supabase.from('orbit_journal_entries')
        .select('id,owner_id,reference,description,currency_code,status,created_at,posted_at')
        .eq('owner_id', session.user.id)
        .order('created_at',{ascending:false})
        .limit(20)
    ]);
    if (a.error) throw a.error;
    if (e.error) throw e.error;
    setAccounts((a.data || []).map(row => ({...row,id:row.account_id})));
    setEntries(e.data || []);
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase) return;
    supabase.from('orbit_system_accounts').select('account_key,display_name,account_class,currency_code,opening_balance_units,current_balance_units,planned_allocation_units,account_status').eq('account_key','ORBIT_MAIN_TREASURY').maybeSingle().then(({data}) => setMainTreasury(data));
    supabase.from('orbit_monetary_profile').select('platform_name,denomination_code,denomination_name,declared_valuation_amount,declared_valuation_currency,valuation_label,issuance_authority_status,legal_tender_status,issuance_enabled,reserve_status,spendable_balance_source').eq('profile_key','ORBIT_PRIMARY').maybeSingle().then(({data,error:profileError}) => { if(profileError) setMonetaryError('Primary ETB monetary profile is temporarily unavailable.'); else setMonetaryProfile(data); });
    supabase.from('orbit_currency_registry').select('currency_code,currency_name,max_supply_units,circulating_supply_units,target_valuation_currency,target_valuation_amount,reserve_target_currency,reserve_target_amount,verified_reserve_amount,issuance_enabled,valuation_status,reserve_status,framework_status').eq('currency_code','ORB').maybeSingle().then(({data,error:registryError}) => {
      if (registryError) setMonetaryError('Monetary framework details are temporarily unavailable.');
      else setMonetary(data);
    });
    supabase.auth.getSession().then(({data,error:sessionError}) => {
      if (sessionError) setError(sessionError.message);
      setSession(data?.session || null);
    });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,nextSession) => setSession(nextSession));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setAccounts([]); setEntries([]); setOpeningSupply(null); return; }
    loadData().catch(e => setError(e.message || 'Could not load ORBIT ledger data.'));
    supabase.from('orbit_internal_monetary_lock').select('*').eq('owner_id',session.user.id).maybeSingle()
      .then(({data,error:lockError}) => { if (!lockError) setOpeningSupply(data || null); });
  }, [session, loadData]);

  const statementAccount = accounts.find(a => a.id === statementAccountId) || null;
  const statementRows = useMemo(() => {
    if (!statementAccount) return [];
    const ordered = [...statementLines].sort((a,b) => new Date(a.orbit_journal_entries?.posted_at || a.orbit_journal_entries?.created_at || 0) - new Date(b.orbit_journal_entries?.posted_at || b.orbit_journal_entries?.created_at || 0));
    let running = 0n;
    return ordered.map(line => {
      const debit = BigInt(line.debit_minor || 0);
      const credit = BigInt(line.credit_minor || 0);
      running += statementAccount.normal_balance === 'credit' ? credit - debit : debit - credit;
      return {...line, runningMinor: running.toString()};
    }).reverse();
  }, [statementLines, statementAccount]);
  const visibleStatementRows = useMemo(() => statementRows.filter(line => {
    const entry = line.orbit_journal_entries || {};
    const date = String(entry.posted_at || entry.created_at || '').slice(0,10);
    const term = statementSearch.trim().toLowerCase();
    const matchesTerm = !term || [entry.reference,entry.description,line.memo].some(value => String(value || '').toLowerCase().includes(term));
    return matchesTerm && (!statementFrom || date >= statementFrom) && (!statementTo || date <= statementTo);
  }), [statementRows,statementSearch,statementFrom,statementTo]);

  useEffect(() => {
    setStatementLines([]);
    if (!session?.user?.id || !statementAccountId) {
      setStatementBusy(false);
      setStatementError('');
      return;
    }
    let active = true;
    const pageSize = 500;
    setStatementBusy(true);
    setStatementError('');
    async function loadStatement() {
      const allLines = [];
      try {
        for (let offset = 0; ; offset += pageSize) {
          const {data,error:queryError} = await supabase.from('orbit_ledger_lines')
            .select('id,entry_id,debit_minor,credit_minor,memo,orbit_journal_entries!inner(reference,description,currency_code,status,created_at,posted_at)')
            .eq('account_id', statementAccountId)
            .eq('orbit_journal_entries.status', 'posted')
            .range(offset, offset + pageSize - 1);
          if (queryError) throw queryError;
          const page = data || [];
          allLines.push(...page);
          if (page.length < pageSize) break;
        }
        if (active) setStatementLines(allLines);
      } catch (queryError) {
        if (active) {
          setStatementError(queryError.message || 'Could not load the complete account statement.');
          setStatementLines([]);
        }
      } finally {
        if (active) setStatementBusy(false);
      }
    }
    loadStatement();
    return () => { active = false; };
  }, [session?.user?.id,statementAccountId,accounts.length]);

  const matchingAccounts = useMemo(
    () => accounts.filter(a => a.status === 'active' && a.currency_code === ledgerCurrency),
    [accounts,ledgerCurrency]
  );
  const treasuryAccount = accounts.find(a => a.name === 'ORBIT General Treasury' && a.currency_code === 'ORB');
  const treasuryBalanceMinor = treasuryAccount
    ? (treasuryAccount.normal_balance === 'credit' ? -BigInt(treasuryAccount.net_debit_minor || 0) : BigInt(treasuryAccount.net_debit_minor || 0))
    : null;

  async function authenticate(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = mode === 'signin'
        ? await supabase.auth.signInWithPassword({email:email.trim(),password})
        : await supabase.auth.signUp({email:email.trim(),password});
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setNotice('Account created. Check your email to confirm the address, then sign in.');
      } else {
        setNotice('Secure ORBIT ledger session opened.');
      }
      setPassword('');
    } catch(e) { setError(e.message || 'Authentication failed.'); }
    finally { setBusy(false); }
  }

  async function createAccount(event) {
    event.preventDefault();
    if (!name.trim()) return setError('Enter an account name.');
    setBusy(true); setError(''); setNotice('');
    try {
      const {data:{user},error:userError} = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('Your ORBIT session has expired. Sign in again.');
      if (accountCurrency === 'ORB' && type === 'personal') {
        const {data:existing,error:lookupError} = await supabase.from('orbit_accounts')
          .select('id').eq('owner_id',user.id).eq('currency_code','ORB').eq('status','active').limit(1);
        if (lookupError) throw lookupError;
        if (existing?.length) {
          await loadData();
          setNotice('Your ORB wallet already exists. Open Transfers to view its balance and send ORB.');
          return;
        }
      }
      const {error:insertError} = await supabase.from('orbit_accounts').insert({
        owner_id:user.id, name:name.trim(), account_type:type, account_class:accountClass, normal_balance:normalBalance, account_code:accountCode.trim() || null, currency_code:accountCurrency,
        ...(accountCurrency === 'ORB' ? {metadata:{unit:'internal_ORB',opening_balance_minor:0}} : {})
      });
      if (insertError) throw insertError;
      setName(accountCurrency === 'ORB' && type === 'personal' ? 'ORBIT Wallet' : '');
      setAccountCode('');
      await loadData();
      setNotice(accountCurrency === 'ORB' && type === 'personal'
        ? 'Your ORBIT wallet was created with a zero opening balance. No ORB has been issued or credited.'
        : 'Ledger account created with a zero opening balance. Record its first real transaction through a balanced journal entry.');
    } catch(e) { setError(e.message || 'Account creation failed.'); }
    finally { setBusy(false); }
  }

  function updateJournalLine(index, patch) {
    setJournalLines(current => current.map((line, i) => i === index ? {...line, ...patch} : line));
  }

  function addJournalLine() {
    setJournalLines(current => [...current, {accountId:'',side:'debit',amount:''}]);
  }

  function removeJournalLine(index) {
    setJournalLines(current => current.length <= 2 ? current : current.filter((_, i) => i !== index));
  }

  async function postTransfer(event) {
    event.preventDefault(); setError(''); setNotice(''); setReceipt(null);
    if (journalLines.length < 2) return setError('A journal entry needs at least two lines.');
    let debitTotal = 0n;
    let creditTotal = 0n;
    let pLines;
    try {
      pLines = journalLines.map((line, index) => {
        if (!line.accountId) throw new Error(`Choose an account for journal line ${index + 1}.`);
        if (!matchingAccounts.some(account => account.id === line.accountId)) throw new Error('Every journal line must use an active account in the selected currency.');
        const minor = parseMinorUnits(line.amount, CURRENCY_EXPONENT[ledgerCurrency] ?? 2);
        if (minor <= 0n) throw new Error(`Enter a positive amount for journal line ${index + 1}.`);
        if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('A journal line exceeds the supported amount limit.');
        if (line.side === 'debit') debitTotal += minor;
        else creditTotal += minor;
        return {
          account_id:line.accountId,
          debit_minor:line.side === 'debit' ? minor.toString() : '0',
          credit_minor:line.side === 'credit' ? minor.toString() : '0',
          memo:description.trim()
        };
      });
    } catch (e) {
      return setError(e.message || 'Check the journal lines and amounts.');
    }
    if (debitTotal <= 0n || debitTotal !== creditTotal) {
      return setError('The journal must balance exactly: total debits must equal total credits.');
    }
    const accountSides = new Map();
    for (const line of pLines) {
      const totals = accountSides.get(line.account_id) || { debit: 0n, credit: 0n };
      totals.debit += BigInt(line.debit_minor);
      totals.credit += BigInt(line.credit_minor);
      accountSides.set(line.account_id, totals);
    }
    if ([...accountSides.values()].some(totals => totals.debit > 0n && totals.credit > 0n)) {
      return setError('A journal cannot debit and credit the same account. Choose a distinct destination account so the transaction has a real ledger effect.');
    }
    const journalReference = reference.trim() || createJournalReference();
    setReference(journalReference);
    setBusy(true);
    let entryId;
    try {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Your ORBIT session has expired. Sign in again.');
      const {data:header,error:headerError} = await supabase.from('orbit_journal_entries').insert({
        owner_id:user.id, reference:journalReference, description:description.trim(), currency_code:ledgerCurrency
      }).select('id').single();
      if (headerError) throw headerError;
      entryId = header.id;
      const {error:postError} = await supabase.rpc('orbit_post_journal_entry', {
        p_entry_id:entryId,
        p_lines:pLines
      });
      if (postError) throw postError;
      const [{data:postedEntry,error:postedEntryError},{data:savedLines,error:savedLinesError}] = await Promise.all([
        supabase.from('orbit_journal_entries').select('id,reference,description,currency_code,status,created_at,posted_at').eq('id',entryId).single(),
        supabase.from('orbit_ledger_lines').select('entry_id,account_id,debit_minor,credit_minor,memo').eq('entry_id',entryId)
      ]);
      if (postedEntryError) throw new Error('The journal may have posted, but ORBIT could not verify its saved entry: '+postedEntryError.message);
      if (savedLinesError) throw new Error('The journal may have posted, but ORBIT could not verify its saved ledger lines: '+savedLinesError.message);
      const savedDebits = (savedLines || []).reduce((sum,line)=>sum+BigInt(line.debit_minor||0),0n);
      const savedCredits = (savedLines || []).reduce((sum,line)=>sum+BigInt(line.credit_minor||0),0n);
      const savedAccountSides = new Map();
      for (const line of savedLines || []) {
        const totals = savedAccountSides.get(line.account_id) || {debit:0n,credit:0n};
        totals.debit += BigInt(line.debit_minor||0);
        totals.credit += BigInt(line.credit_minor||0);
        savedAccountSides.set(line.account_id,totals);
      }
      if (postedEntry.status !== 'posted' || postedEntry.currency_code !== ledgerCurrency || savedLines?.length < 2 || savedDebits !== debitTotal || savedCredits !== creditTotal || [...savedAccountSides.values()].some(totals=>totals.debit>0n&&totals.credit>0n)) {
        throw new Error('The saved journal failed ORBIT verification. No receipt was issued; refresh the ledger and inspect the entry.');
      }
      const receiptLines = savedLines.map(line => ({ account: matchingAccounts.find(a => a.id === line.account_id)?.name || 'Ledger account', side: BigInt(line.debit_minor||0)>0n ? 'Debit' : 'Credit', amount: formatMinor(BigInt(line.debit_minor||0)>0n ? line.debit_minor : line.credit_minor, ledgerCurrency) + ' ' + ledgerCurrency }));
      setReceipt({ receiptNo: postedEntry.reference, reference: postedEntry.reference, type: 'Internal ledger journal', currency: ledgerCurrency, amount: formatMinor(savedDebits.toString(), ledgerCurrency) + ' ' + ledgerCurrency, description: postedEntry.description || 'Internal wallet transaction', status: 'POSTED', timestamp: postedEntry.posted_at || postedEntry.created_at, lines: receiptLines });
      setJournalLines([{accountId:'',side:'debit',amount:''},{accountId:'',side:'credit',amount:''}]);
      setReference(createJournalReference()); setDescription('');
      await loadData();
      setNotice('Transaction posted successfully. Your ORBIT receipt is ready.');
    } catch(e) {
      setError((e.message || 'Posting failed.') + (entryId ? ' The draft header was retained for review; the database did not post partial ledger lines.' : ''));
    } finally { setBusy(false); }
  }

  async function saveAccountDetails(event, accountId) {
    event.preventDefault();
    if (!editingAccountName.trim()) return setError('Enter an account name.');
    setBusy(true); setError(''); setNotice('');
    try {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Your ORBIT session has expired. Sign in again.');
      const {data,error:updateError} = await supabase.from('orbit_accounts')
        .update({name:editingAccountName.trim(),account_code:editingAccountCode.trim() || null,updated_at:new Date().toISOString()})
        .eq('id',accountId).eq('owner_id',user.id).select('id').single();
      if (updateError) throw updateError;
      if (!data) throw new Error('Account update was not confirmed.');
      setEditingAccountId(null);
      await loadData();
      setNotice('Account details updated.');
    } catch(e) { setError(e.message || 'Account update failed.'); }
    finally { setBusy(false); }
  }

  async function toggleAccountStatus(account) {
    const nextStatus = account.status === 'active' ? 'frozen' : 'active';
    const confirmed = window.confirm(nextStatus === 'frozen'
      ? 'Freeze this account? New transfers and journal postings using it will be unavailable. Its transaction history will remain.'
      : 'Reactivate this account?');
    if (!confirmed) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Your ORBIT session has expired. Sign in again.');
      const {data,error:updateError} = await supabase.from('orbit_accounts')
        .update({status:nextStatus,updated_at:new Date().toISOString()})
        .eq('id',account.id).eq('owner_id',user.id).select('id,status').single();
      if (updateError) throw updateError;
      if (!data || data.status !== nextStatus) throw new Error('Account status change was not confirmed.');
      await loadData();
      setNotice(nextStatus === 'frozen' ? 'Account frozen. Its funds and history were not changed.' : 'Account reactivated.');
    } catch(e) { setError(e.message || 'Account status change failed.'); }
    finally { setBusy(false); }
  }

  async function activateOpeningSupply() {
    if (!session || supplyBusy || openingSupply) return;
    const confirmed = window.confirm('Lock ORBIT internal monetary settings permanently: 3,000,000,000,000 ORB total supply, allocated once to your primary ORBIT wallet, with an internal reference of ETB 795 per ORB? This is an internal ORBIT ledger denomination, not external cash or redemption.');
    if (!confirmed) return;
    setSupplyBusy(true); setError(''); setNotice('');
    try {
      const {data:rpcRows,error:rpcError} = await supabase.rpc('orbit_lock_internal_monetary_system');
      if (rpcError) throw rpcError;
      const {data:locked,error:lockError} = await supabase.from('orbit_internal_monetary_lock')
        .select('*').eq('owner_id',session.user.id).maybeSingle();
      if (lockError) throw lockError;
      const rpcRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!locked || !rpcRow || locked.personal_wallet_account_id !== rpcRow.personal_wallet_account_id ||
          locked.personal_allocation_journal_id !== rpcRow.personal_allocation_journal_id ||
          Number(locked.fixed_total_supply_units) !== 3000000000000 ||
          Number(locked.fixed_personal_allocation_units) !== 3000000000000 ||
          Number(locked.internal_reference_rate) !== 795) {
        throw new Error('The immutable monetary lock could not be verified against the database response.');
      }
      const [{data:entry,error:entryError},{data:walletBalance,error:balanceError}] = await Promise.all([
        supabase.from('orbit_journal_entries').select('id,reference,status,currency_code,posted_at')
          .eq('id',locked.personal_allocation_journal_id).maybeSingle(),
        supabase.from('orbit_account_balances')
          .select('account_id,normal_balance,total_debits_minor,total_credits_minor')
          .eq('account_id',locked.personal_wallet_account_id).maybeSingle()
      ]);
      if (entryError) throw entryError;
      if (balanceError) throw balanceError;
      if (!entry || entry.status !== 'posted' || entry.currency_code !== 'ORB' || !walletBalance ||
          BigInt(walletBalance.total_credits_minor || 0) - BigInt(walletBalance.total_debits_minor || 0) !== 300000000000000n) {
        throw new Error('The 3-trillion ORB personal allocation is not yet verified as a posted wallet balance.');
      }
      setOpeningSupply(locked);
      await loadData();
      setNotice('ORBIT internal monetary constitution locked and verified: 3 trillion ORB allocated to your primary wallet. The ETB 795 figure is the fixed internal reference denomination.');
    } catch(e) {
      setError((e.message || 'Internal monetary lock failed.') + ' Confirm that the new migration is applied in Supabase and that your session has the required authenticator assurance level.');
    } finally { setSupplyBusy(false); }
  }

  async function signOut() {
    setBusy(true);
    const {error:signOutError} = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
    setBusy(false);
  }

  if (!configured) return <section className="card orbit-ledger">
    <h2>ORBIT General Ledger</h2>
    <p>Secure multi-account ledger workspace. Add the project's public publishable/anon key to activate authentication and persistent accounts.</p>
    <p className="muted">Required build settings: <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>. Never put a service-role key in browser settings.</p>
    <p className="muted">Apply all SQL migrations in <code>supabase/migrations</code> before enabling this module.</p>
  </section>;

  return <section className="orbit-ledger">
    <div className="orbit-ledger-head"><div><h2>ORBIT General Ledger</h2><p className="muted">Owner-scoped chart of accounts · multi-line double-entry journals · integer minor units</p></div>{session && <button onClick={signOut} disabled={busy}>Sign out</button>}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {receipt && <OrbitReceipt receipt={receipt} />}
    <div className="orbit-account-actions" aria-label="Wallet actions">
      <button type="button" onClick={() => onNavigate('Transfers')}>Legacy ORB transfers</button>
      <button type="button" onClick={() => onNavigate('Receive')}>Receive funds</button>
      <button type="button" onClick={() => onNavigate('Market')}>Open marketplace</button>
    </div>
    <details className="card orbit-monetary-details">
      <summary>ORBIT treasury and monetary policy details</summary>
      <div className="orbit-ledger-list"><h3>Primary monetary profile</h3>{monetaryProfile ? <article><b>{monetaryProfile.platform_name} · {monetaryProfile.denomination_code}</b><span>Denomination: {monetaryProfile.denomination_name}</span><span>Declared valuation: {Number(monetaryProfile.declared_valuation_amount).toLocaleString('en-US',{style:'currency',currency:'ETB',maximumFractionDigits:2})} · {monetaryProfile.valuation_label}</span><span>Issuance: {monetaryProfile.issuance_enabled ? 'Enabled' : 'Disabled'} · Authority: {monetaryProfile.issuance_authority_status} · Legal tender: {monetaryProfile.legal_tender_status}</span><span>Reserve verification: {monetaryProfile.reserve_status}</span><span>Spendable balances source: {monetaryProfile.spendable_balance_source}</span></article> : <p className="muted">Loading primary ETB monetary profile…</p>}</div>
      <div className="orbit-ledger-list">
        <h3>ORBIT Main Treasury</h3>
        {mainTreasury ? <><article><b>{mainTreasury.display_name}</b><span>Account class: {mainTreasury.account_class} · Currency: {mainTreasury.currency_code}</span><span>Planned allocation: {Number(mainTreasury.planned_allocation_units).toLocaleString()} ORB</span><span>Opening balance: {Number(mainTreasury.opening_balance_units).toLocaleString()} ORB · Current issued ledger balance: {Number(mainTreasury.current_balance_units).toLocaleString()} ORB</span><span>Status: {mainTreasury.account_status}</span></article><p className="muted">A planned allocation is not issued or spendable. It is not a member wallet balance.</p></> : <p className="muted">Treasury details are temporarily unavailable.</p>}
        <h3>Legacy ORB internal-unit registry</h3>
        {monetaryError && <p className="muted">{monetaryError}</p>}
        {!monetary && !monetaryError && <p className="muted">Loading monetary framework…</p>}
        {monetary && <>
          <article><b>{monetary.currency_name} ({monetary.currency_code})</b><span>Maximum supply: {Number(monetary.max_supply_units).toLocaleString()} ORB</span><span>Circulating supply: {Number(monetary.circulating_supply_units).toLocaleString()} ORB · Issuance: {monetary.issuance_enabled ? 'Enabled' : 'Disabled'}</span></article>
          <article><b>Intended ORB backing policy</b><span>1 ORB = {Number(monetary.unit_backing_amount || 795).toLocaleString('en-US')} {monetary.unit_backing_currency || 'ETB'}</span><span>Policy status: {monetary.backing_policy_status || 'proposed'} · This is a proposed backing rule, not a live exchange quote or redemption guarantee.</span></article>
          <article><b>Verified ETB reserve coverage</b><span>{Number(monetary.verified_reserve_amount).toLocaleString('en-US',{style:'currency',currency:monetary.reserve_target_currency || 'ETB',maximumFractionDigits:2})} verified of {Number(monetary.reserve_target_amount).toLocaleString('en-US',{style:'currency',currency:monetary.reserve_target_currency || 'ETB',maximumFractionDigits:2})} required for current circulating ORB</span><span>Reserve status: {monetary.reserve_status} · Issuance: {monetary.issuance_enabled ? 'Enabled' : 'Disabled pending reserve and approval controls'}</span></article>
          <p className="muted">Only independently verified, current ETB custody evidence counts as reserves. A policy target or uploaded document alone does not prove cash exists. Cash-backed issuance remains disabled until reserves and all legal, risk and governance approvals are verified.</p>
        </>}
      </div>
    </details>
    {!session ? <form className="card" onSubmit={authenticate}>
      <h3>{mode === 'signin' ? 'Sign in to ORBIT' : 'Create ORBIT ledger access'}</h3>
      <label>Email</label><input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/>
      <label>Password</label><input type="password" required minLength="8" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={e=>setPassword(e.target.value)}/>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
      <button type="button" onClick={()=>{setMode(mode === 'signin' ? 'signup' : 'signin');setError('');setNotice('');}}>{mode === 'signin' ? 'Create an account' : 'Back to sign in'}</button>
      <p className="muted">Authentication is handled by your configured Supabase project. Enable email authentication and configure its confirmation policy in Supabase.</p>
    </form> : <>
      <div className="card orbit-ledger-list">
        <h3>ORBIT internal monetary constitution</h3>
        <p className="muted">Historical ORB internal-unit configuration. ETB is now ORBIT's primary denomination; this legacy ORB record is retained for audit and is not ETB cash, legal tender or a redemption promise.</p>
        {openingSupply ? <article>
          <b>3,000,000,000,000 ORB · LOCKED</b>
          <span>Personal allocation: 3,000,000,000,000 ORB</span>
          <span>Internal reference: 1 ORB = ETB 795</span>
          <span>Primary wallet: {openingSupply.personal_wallet_account_id}</span>
          <span>Allocation journal: {openingSupply.personal_allocation_journal_id}</span>
          <small>Locked at {new Date(openingSupply.locked_at).toLocaleString()}. Ordinary application updates and deletion are blocked.</small>
        </article> :
          <><p className="muted">Not yet locked. Apply the immutable internal monetary constitution migration in Supabase, then activate it once from this signed-in owner session.</p>
          <button type="button" className="primary" onClick={activateOpeningSupply} disabled={supplyBusy}>{supplyBusy ? 'Locking and verifying internal ledger…' : 'Lock 3 trillion ORB and allocate to my wallet'}</button></>}
      </div>
      <div className="orbit-ledger-stats"><article><small>ACCOUNTS</small><strong>{accounts.length}</strong></article><article><small>POSTED ENTRIES</small><strong>{entries.filter(e=>e.status==='posted').length}</strong></article><article><small>SESSION</small><strong>Secure</strong></article></div>
      <div className="orbit-ledger-grid">
        <form className="card" onSubmit={createAccount}>
          <h3>Create your ORBIT wallet or another account</h3>
          <label>Account name</label><input value={name} onChange={e=>setName(e.target.value)} maxLength="120" required placeholder={accountCurrency === "ORB" ? "ORBIT Wallet" : "e.g. Family savings"}/>
          <label>Account category</label><select value={type} onChange={e=>{const nextType=e.target.value;const nextClass=DEFAULT_CLASS_BY_TYPE[nextType] || accountClass;setType(nextType);setAccountClass(nextClass);setNormalBalance(defaultNormalBalance(nextClass));}}>{TYPES.map(x=><option key={x} value={x}>{x.replaceAll("_"," ")}</option>)}</select>
          <label>Accounting class</label><select value={accountClass} onChange={e=>{setAccountClass(e.target.value);setNormalBalance(["liability","equity","income"].includes(e.target.value) ? "credit" : "debit");}}>{ACCOUNT_CLASSES.map(x=><option key={x} value={x}>{x}</option>)}</select>
          <label>Normal balance</label><select value={normalBalance} onChange={e=>setNormalBalance(e.target.value)}><option value="debit">Debit</option><option value="credit">Credit</option></select>
          <label>Account code (optional)</label><input value={accountCode} onChange={e=>setAccountCode(e.target.value)} maxLength="40" placeholder="e.g. 6100" />
          <label>Currency</label><select value={accountCurrency} onChange={e=>setAccountCurrency(e.target.value)}>{CURRENCIES.map(x=><option key={x}>{x}</option>)}</select>
          <button className="primary" disabled={busy}>Create account</button>
        </form>
        <form className="card" onSubmit={postTransfer}>
          <h3>Post balanced journal entry</h3>
          <label>Journal currency</label><select value={ledgerCurrency} onChange={e=>setLedgerCurrency(e.target.value)}>{JOURNAL_CURRENCIES.map(x=><option key={x}>{x}</option>)}</select><small className="muted">ETB wallet credits are restricted to verified settlement and funded transfers. They cannot be created through manual journals.</small>
          <div className="orbit-journal-intro"><div><h4>Journal lines</h4><p>Each entry must have matching debit and credit totals.</p></div><span>{journalLines.length} lines</span></div>
          {journalLines.map((line,index)=><div className="orbit-journal-line" key={index}>
            <div className="orbit-journal-line-head"><b>Line {String(index + 1).padStart(2,'0')}</b><span className={line.side === 'debit' ? 'debit' : 'credit'}>{line.side.toUpperCase()}</span></div>
            <label>Ledger account</label>
            <select required value={line.accountId} onChange={e=>updateJournalLine(index,{accountId:e.target.value})}><option value="">Choose an active {ledgerCurrency} account</option>{matchingAccounts.map(a=><option key={a.id} value={a.id}>{a.account_code ? a.account_code + ' · ' : ''}{a.name} ({a.account_class})</option>)}</select>
            <div className="orbit-journal-fields">
              <div><label>Entry side</label><select value={line.side} onChange={e=>updateJournalLine(index,{side:e.target.value})}><option value="debit">Debit</option><option value="credit">Credit</option></select></div>
              <div><label>Amount · {ledgerCurrency}</label><input type="number" min="0.01" step={CURRENCY_EXPONENT[ledgerCurrency] === 0 ? "1" : "0.01"} required value={line.amount} onChange={e=>updateJournalLine(index,{amount:e.target.value})} placeholder={CURRENCY_EXPONENT[ledgerCurrency] === 0 ? "0" : "0.00"}/></div>
            </div>
            <button className="orbit-journal-remove" type="button" onClick={()=>removeJournalLine(index)} disabled={journalLines.length <= 2}>Remove</button>
          </div>)}
          <div className="orbit-journal-add-row"><span>Add another debit or credit line when needed.</span><button type="button" onClick={addJournalLine}>＋ Add line</button></div>
          <div className="orbit-journal-balance">
            <div><small>TOTAL DEBITS</small><b>{journalLines.filter(x=>x.side==='debit').reduce((s,x)=>s+(Number(x.amount)||0),0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} {ledgerCurrency}</b></div>
            <div><small>TOTAL CREDITS</small><b>{journalLines.filter(x=>x.side==='credit').reduce((s,x)=>s+(Number(x.amount)||0),0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} {ledgerCurrency}</b></div>
            <div className="orbit-journal-balance-status"><small>BALANCE CHECK</small><b>{Math.abs(journalLines.filter(x=>x.side==='debit').reduce((s,x)=>s+(Number(x.amount)||0),0)-journalLines.filter(x=>x.side==='credit').reduce((s,x)=>s+(Number(x.amount)||0),0))<0.0000001 && journalLines.some(x=>Number(x.amount)>0) ? 'Balanced' : 'Not balanced'}</b></div>
          </div>
          <label>System-generated unique reference</label><input value={reference} readOnly aria-readonly="true"/><small className="muted">ORBIT generates a unique reference automatically for each journal entry.</small>
          <label>Description (optional)</label><input value={description} onChange={e=>setDescription(e.target.value)} maxLength="500" placeholder="e.g. Internal account transfer"/><small className="muted">The transaction status is assigned automatically by the database after a successful post. Do not type “Posted” here.</small>
          <button className="primary" disabled={busy || matchingAccounts.length < 2}>Post journal entry</button>
          {matchingAccounts.length < 2 && <p className="error" role="status">Posting is unavailable for {ledgerCurrency}: only {matchingAccounts.length} active account(s) are available in this currency. Create or activate a second {ledgerCurrency} account, or select a currency with at least two active accounts.</p>}
          <p className="muted">Posting runs through the database transaction. Enter normal currency amounts; ORBIT converts them to exact integer minor units before posting.</p>
        </form>
      </div>
      <div className="card orbit-ledger-list"><h3>Your accounts</h3>{accounts.length ? accounts.map(a=><article key={a.id}>
        {editingAccountId === a.id ? <form onSubmit={event=>saveAccountDetails(event,a.id)}>
          <label>Account name</label><input value={editingAccountName} onChange={event=>setEditingAccountName(event.target.value)} maxLength="120" required/>
          <label>Account code</label><input value={editingAccountCode} onChange={event=>setEditingAccountCode(event.target.value)} maxLength="40" placeholder="Optional account code"/>
          <div className="orbit-account-actions"><button className="primary" disabled={busy}>Save changes</button><button type="button" disabled={busy} onClick={()=>setEditingAccountId(null)}>Cancel</button></div>
        </form> : <>
          <b>{a.name}</b><span>{a.account_code ? a.account_code + ' · ' : ''}{a.account_type.replaceAll('_',' ')} · {a.account_class} · {a.currency_code} · {a.status}</span>
          <span>Ledger balance: {formatMinor(a.normal_balance === 'credit' ? (BigInt(a.total_credits_minor || 0) - BigInt(a.total_debits_minor || 0)) : (BigInt(a.total_debits_minor || 0) - BigInt(a.total_credits_minor || 0)), a.currency_code)} {a.currency_code} · {a.account_class} · {a.normal_balance}-normal · {a.posted_entry_count} posted entries</span>
          <div className="orbit-account-actions">
            <button type="button" disabled={busy || a.status === 'closed'} onClick={()=>{setEditingAccountId(a.id);setEditingAccountName(a.name);setEditingAccountCode(a.account_code || '');}}>Edit details</button>
            {a.status !== 'closed' && <button type="button" disabled={busy} onClick={()=>toggleAccountStatus(a)}>{a.status === 'active' ? 'Freeze account' : 'Reactivate account'}</button>}
          </div>
        </>}
      </article>) : <p className="muted">No accounts yet. Create your first account above.</p>}</div>
      <div className="card orbit-ledger-list orbit-account-statement">
        <h3>Account statements & transaction history</h3>
        <p className="muted">Posted ledger lines only. Opening and running balances are calculated from the account’s posted double-entry activity.</p>
        <label htmlFor="orbit-statement-account">Account</label>
        <select id="orbit-statement-account" value={statementAccountId} onChange={event=>setStatementAccountId(event.target.value)}>
          <option value="">Choose an account</option>
          {accounts.map(account=><option key={account.id} value={account.id}>{account.name} · {account.currency_code}</option>)}
        </select>
        {statementAccountId && <>
          <div className="orbit-statement-filters">
            <div><label htmlFor="orbit-statement-search">Search reference or description</label><input id="orbit-statement-search" value={statementSearch} onChange={event=>setStatementSearch(event.target.value)} placeholder="Search transactions" /></div>
            <div><label htmlFor="orbit-statement-from">From</label><input id="orbit-statement-from" type="date" value={statementFrom} onChange={event=>setStatementFrom(event.target.value)} /></div>
            <div><label htmlFor="orbit-statement-to">To</label><input id="orbit-statement-to" type="date" value={statementTo} onChange={event=>setStatementTo(event.target.value)} /></div>
          </div>
          <p className="muted">Current ledger balance: <b>{formatMinor(statementAccount.normal_balance === 'credit' ? (BigInt(statementAccount.total_credits_minor || 0) - BigInt(statementAccount.total_debits_minor || 0)) : (BigInt(statementAccount.total_debits_minor || 0) - BigInt(statementAccount.total_credits_minor || 0)), statementAccount.currency_code)} {statementAccount.currency_code}</b> · {statementAccount.posted_entry_count} posted entries</p>
          {statementBusy ? <p className="muted">Loading posted transactions…</p> : statementError ? <p className="error" role="alert">{statementError}</p> : visibleStatementRows.length ? <div className="orbit-statement-table-wrap"><table className="orbit-statement-table"><thead><tr><th>Date</th><th>Reference / Details</th><th>Debit</th><th>Credit</th><th>Running balance</th></tr></thead><tbody>{visibleStatementRows.map(line=>{const entry=line.orbit_journal_entries || {};return <tr key={line.id}><td>{new Date(entry.posted_at || entry.created_at).toLocaleString()}</td><td><b>{entry.reference || '—'}</b><small>{line.memo || entry.description || 'No description'}</small></td><td>{BigInt(line.debit_minor || 0) ? formatMinor(line.debit_minor,statementAccount.currency_code) : '—'}</td><td>{BigInt(line.credit_minor || 0) ? formatMinor(line.credit_minor,statementAccount.currency_code) : '—'}</td><td><b>{formatMinor(line.runningMinor,statementAccount.currency_code)} {statementAccount.currency_code}</b></td></tr>})}</tbody></table></div> : <p className="muted">No posted transactions match this account and filter range.</p>}
        </>}
      </div>
      <div className="card orbit-ledger-list"><h3>Recent journal entries</h3>{entries.length ? entries.map(e=><article key={e.id}><b>{e.reference}</b><span>{e.description || 'No description'} · {e.currency_code} · {e.status}</span><small>{new Date(e.created_at).toLocaleString()}</small></article>) : <p className="muted">No journal entries yet.</p>}</div>
    </>}
  </section>;
}
