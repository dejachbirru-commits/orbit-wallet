import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { MessageSquare, ShieldCheck, Handshake, Send, Plus, Search, MoreHorizontal, Check, X, Clock3, ArrowUpRight, Users, Globe2, Heart, Filter, Landmark, CircleDollarSign, FileCheck2 } from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://yreldfrbqpocgymszoif.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX';
const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
const money = (minor, currency='ETB') => new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(Number(minor||0)/100)+' '+currency;
const initials = value => String(value||'ORBIT').split(/[\s@._-]+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('') || 'OR';

export default function OrbitConnect({initialTab='Messages'}) {
  const [tab,setTab] = useState(initialTab);
  const [session,setSession] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [authMode,setAuthMode] = useState('signin');
  const [messages,setMessages] = useState([]);
  const [recipientId,setRecipientId] = useState('');
  const [messageText,setMessageText] = useState('');
  const [approvals,setApprovals] = useState([]);
  const [approvalRecipient,setApprovalRecipient] = useState('');
  const [approvalTitle,setApprovalTitle] = useState('');
  const [approvalDetail,setApprovalDetail] = useState('');
  const [approvalAmount,setApprovalAmount] = useState('');
  const [filter,setFilter] = useState('All');
  const [loans,setLoans] = useState([]);
  const [loanSearch,setLoanSearch] = useState('');
  const [showLoanForm,setShowLoanForm] = useState(false);
  const [loanTitle,setLoanTitle] = useState('');
  const [loanAmount,setLoanAmount] = useState('');
  const [loanPurpose,setLoanPurpose] = useState('');
  const [loanTerm,setLoanTerm] = useState('12');
  const [loanApr,setLoanApr] = useState('15');
  const [lendingOffers,setLendingOffers] = useState([]);
  const [showLenderForm,setShowLenderForm] = useState(false);
  const [lenderTitle,setLenderTitle] = useState('');
  const [lenderAmount,setLenderAmount] = useState('');
  const [lenderPurpose,setLenderPurpose] = useState('');
  const [lenderTerm,setLenderTerm] = useState('12');
  const [lenderApr,setLenderApr] = useState('15');
  const [posts,setPosts] = useState([]);
  const [postText,setPostText] = useState('');
  const [likes,setLikes] = useState(new Set());
  const [activeRecipient,setActiveRecipient] = useState('');
  const visibleLoans = useMemo(()=>loans.filter(l=>(l.title+' '+l.purpose+' '+l.listing_type).toLowerCase().includes(loanSearch.toLowerCase())),[loans,loanSearch]);

  const load = useCallback(async () => {
    if (!session) return;
    setBusy(true); setError('');
    try {
      const [a,l,p,m,k,w] = await Promise.all([
        supabase.from('orbit_approval_requests').select('*').order('created_at',{ascending:false}).limit(100),
        supabase.from('orbit_financing_listings').select('*').order('created_at',{ascending:false}).limit(100),
        supabase.from('orbit_community_posts').select('*').order('created_at',{ascending:false}).limit(100),
        supabase.from('orbit_direct_messages').select('*').or('sender_id.eq.'+session.user.id+',recipient_id.eq.'+session.user.id).order('created_at',{ascending:true}).limit(300),
        supabase.from('orbit_post_likes').select('post_id').eq('owner_id',session.user.id),
        supabase.from('orbit_internal_workflows').select('*').eq('workflow_type','lend_offer').eq('public_listing',true).order('created_at',{ascending:false}).limit(100)
      ]);
      for (const result of [a,l,p,m,k,w]) if (result.error) throw result.error;
      setApprovals(a.data||[]); setLoans(l.data||[]); setPosts(p.data||[]); setMessages(m.data||[]);
      setLikes(new Set((k.data||[]).map(x=>x.post_id))); setLendingOffers(w.data||[]);
    } catch(e) { setError(e.message || 'Could not load ORBIT network data. Apply migration 007 and check your Supabase session.'); }
    finally { setBusy(false); }
  },[session]);

  useEffect(()=>{supabase.auth.getSession().then(({data})=>setSession(data?.session||null));const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));return()=>subscription.unsubscribe();},[]);
  useEffect(()=>{if(session)load();else{setMessages([]);setApprovals([]);setLoans([]);setPosts([]);}},[session,load]);

  async function authenticate(e){
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = authMode==='signin'
        ? await supabase.auth.signInWithPassword({email:email.trim(),password})
        : await supabase.auth.signUp({email:email.trim(),password});
      if(result.error) throw result.error;
      if(authMode==='signup'&&!result.data.session) setNotice('Account created. Confirm your email, then sign in.');
      else setNotice('ORBIT Network session connected.');
      setPassword('');
    } catch(e){setError(e.message||'Authentication failed.');}
    finally{setBusy(false);}
  }
  async function signOut(){await supabase.auth.signOut();setNotice('Signed out of ORBIT Network.');}
  async function sendMessage(e){
    e.preventDefault(); const recipient=recipientId.trim();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipient)) return setError('Enter the recipient’s ORBIT user ID (UUID).');
    if(!messageText.trim()) return;
    setBusy(true);setError('');
    try{const {error}=await supabase.from('orbit_direct_messages').insert({sender_id:session.user.id,recipient_id:recipient,body:messageText.trim()});if(error)throw error;setMessageText('');setActiveRecipient(recipient);await load();setNotice('Message delivered to the recipient’s ORBIT inbox.');}
    catch(e){setError(e.message||'Message could not be sent.');}finally{setBusy(false);}
  }
  async function decide(id,status){
    setBusy(true);setError('');try{const {error}=await supabase.rpc('orbit_decide_approval',{p_request_id:id,p_decision:status});if(error)throw error;await load();setNotice('Decision saved to the ORBIT approval record. No funds were released.');}
    catch(e){setError(e.message||'Decision could not be saved.');}finally{setBusy(false);}
  }
  async function createApproval(e){
    e.preventDefault();const recipient=approvalRecipient.trim();const amount=approvalAmount?Math.round(Number(approvalAmount)*100):null;
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipient))return setError('Enter the approver’s ORBIT user ID (UUID).');
    if(!approvalTitle.trim()||!approvalDetail.trim()||(amount!==null&&(!Number.isSafeInteger(amount)||amount<=0)))return setError('Complete the approval title, details and a valid optional amount.');
    setBusy(true);setError('');try{const {error}=await supabase.from('orbit_approval_requests').insert({owner_id:recipient,requester_id:session.user.id,title:approvalTitle.trim(),detail:approvalDetail.trim(),amount_minor:amount,request_type:'User request'});if(error)throw error;setApprovalTitle('');setApprovalDetail('');setApprovalAmount('');await load();setNotice('Approval request submitted to the selected ORBIT member.');}
    catch(e){setError(e.message||'Could not submit approval request.');}finally{setBusy(false);}
  }
  async function publishLoan(e){
    e.preventDefault();const amount=Math.round(Number(loanAmount)*100);const months=Number(loanTerm);const apr=Number(loanApr);
    if(!loanTitle.trim()||!Number.isSafeInteger(amount)||amount<=0||!loanPurpose.trim()||!Number.isInteger(months)||months<1||months>600||!Number.isFinite(apr)||apr<15||apr>100)return setError('Enter a valid title, amount, purpose and term (1–600 months).');
    setBusy(true);setError('');try{const {error}=await supabase.from('orbit_financing_listings').insert({owner_id:session.user.id,title:loanTitle.trim(),amount_minor:amount,currency_code:'ETB',term_months:months,interest_rate_apr:apr,purpose:loanPurpose.trim(),listing_type:'Business',status:'published'});if(error)throw error;setLoanTitle('');setLoanAmount('');setLoanPurpose('');setLoanApr('15');setShowLoanForm(false);await load();setNotice('Financing listing published to authenticated ORBIT members. This is discovery only, not a loan approval or disbursement.');}
    catch(e){setError(e.message||'Could not publish listing.');}finally{setBusy(false);}
  }
  async function publishLenderOffer(e){
    e.preventDefault();
    const amount=Math.round(Number(lenderAmount)*100), months=Number(lenderTerm), apr=Number(lenderApr);
    if(!lenderTitle.trim()||!Number.isSafeInteger(amount)||amount<=0||!lenderPurpose.trim()||!Number.isInteger(months)||months<1||months>600||!Number.isFinite(apr)||apr<15||apr>100)
      return setError('Enter a valid offer title, amount, purpose, term and annual rate of at least 15%.');
    setBusy(true);setError('');
    try{
      const {error}=await supabase.from('orbit_internal_workflows').insert({
        owner_id:session.user.id,workflow_type:'lend_offer',title:lenderTitle.trim(),description:lenderPurpose.trim(),
        amount_minor:amount,currency_code:'ETB',terms:{annual_rate_apr:apr,term_months:months,funding_status:'not_verified_or_reserved'},
        public_listing:true,status:'pending',external_approval:'pending'
      });
      if(error)throw error;
      setLenderTitle('');setLenderAmount('');setLenderPurpose('');setLenderTerm('12');setLenderApr('15');setShowLenderForm(false);
      await load();setNotice('Lender offer published. The amount is an expression of interest only; no wallet funds were checked, reserved or transferred.');
    }catch(e){setError(e.message||'Could not publish lender offer.');}finally{setBusy(false);}
  }
  async function publishPost(e){
    e.preventDefault();if(!postText.trim())return;setBusy(true);setError('');try{const {error}=await supabase.from('orbit_community_posts').insert({owner_id:session.user.id,body:postText.trim(),visibility:'community'});if(error)throw error;setPostText('');await load();setNotice('Your post is now visible to authenticated ORBIT community members.');}
    catch(e){setError(e.message||'Could not publish post.');}finally{setBusy(false);}
  }
  async function toggleLike(postId){
    setBusy(true);setError('');try{if(likes.has(postId)){const {error}=await supabase.from('orbit_post_likes').delete().eq('post_id',postId).eq('owner_id',session.user.id);if(error)throw error;}else{const {error}=await supabase.from('orbit_post_likes').insert({post_id:postId,owner_id:session.user.id});if(error)throw error;}await load();}
    catch(e){setError(e.message||'Could not update like.');}finally{setBusy(false);}
  }

  if(!session) return <section className="orbit-connect"><div className="oc-heading"><div><span className="oc-eyebrow"><Globe2 size={14}/> ORBIT NETWORK</span><h2>Connect, collaborate, grow.</h2><p>Sign in once to access persistent messages, approvals, financing listings and community posts.</p></div><span className="oc-preview">Secure account required</span></div><form className="card" onSubmit={authenticate}><h3>{authMode==='signin'?'Sign in to ORBIT Network':'Create ORBIT Network access'}</h3><label>Email</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/><label>Password</label><input type="password" required minLength="8" value={password} onChange={e=>setPassword(e.target.value)}/><button className="primary" disabled={busy}>{busy?'Please wait…':authMode==='signin'?'Sign in':'Create account'}</button><button type="button" onClick={()=>setAuthMode(x=>x==='signin'?'signup':'signin')}>{authMode==='signin'?'Create an account':'Back to sign in'}</button>{error&&<p className="error">{error}</p>}{notice&&<p className="notice">{notice}</p>}<p className="muted">Network data is stored in Supabase with participant/owner access rules. Apply migration 007 before using these features.</p></form></section>;

  const myThreads=[...new Set(messages.map(m=>m.sender_id===session.user.id?m.recipient_id:m.sender_id))];
  const threadMessages=messages.filter(m=>(m.sender_id===session.user.id&&m.recipient_id===activeRecipient)||(m.sender_id===activeRecipient&&m.recipient_id===session.user.id));
  const pending=approvals.filter(a=>a.owner_id===session.user.id&&a.status==='pending').length;
  return <section className="orbit-connect">
    <div className="oc-heading"><div><span className="oc-eyebrow"><Globe2 size={14}/> ORBIT NETWORK</span><h2>Connect, collaborate, grow.</h2><p>Persistent financial collaboration workspace.</p></div><span className="oc-preview"><span/> Connected · {session.user.email}</span><button onClick={signOut}>Sign out</button></div>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    <div className="oc-tabs">{[['Messages',MessageSquare],['Approvals',ShieldCheck],['Lending market',Handshake],['Chat & posts',Users]].map(([name,Icon])=><button key={name} className={tab===name?'active':''} onClick={()=>setTab(name)}><Icon size={17}/>{name}{name==='Approvals'&&pending>0&&<i>{pending}</i>}</button>)}</div>
    {tab==='Messages'&&<div className="oc-message-layout"><aside className="oc-inbox"><div className="oc-panel-head"><div><h3>Inbox</h3><small>Direct member messages</small></div><button onClick={load} aria-label="Refresh inbox"><MoreHorizontal size={18}/></button></div><div className="oc-search"><Search size={16}/><input value={recipientId} onChange={e=>setRecipientId(e.target.value)} placeholder="Recipient ORBIT user ID"/></div>{myThreads.map(id=><button key={id} className={'oc-contact '+(activeRecipient===id?'chosen':'')} onClick={()=>setActiveRecipient(id)}><span className="oc-avatar">{initials(id)}</span><span className="oc-contact-copy"><b>ORBIT member</b><small>{id}</small></span></button>)}</aside><div className="oc-thread"><div className="oc-thread-head"><span className="oc-avatar">{initials(activeRecipient||'ORBIT')}</span><div><b>{activeRecipient?'ORBIT member':'Select a member'}</b><small>Authenticated direct messages · participant-only access</small></div></div><div className="oc-thread-body">{threadMessages.map(m=><div key={m.id} className={'oc-bubble-row '+(m.sender_id===session.user.id?'mine':'')}><div className="oc-bubble">{m.body}<small>{new Date(m.created_at).toLocaleString()}</small></div></div>)}</div><form className="oc-composer" onSubmit={sendMessage}><input value={messageText} onChange={e=>setMessageText(e.target.value)} placeholder="Write a direct message…"/><button className="oc-send" disabled={busy||!messageText.trim()}><Send size={17}/></button></form></div></div>}
    {tab==='Approvals'&&<><div className="oc-section-intro"><div><h3>Approval centre</h3><p>Requests and decisions are stored with authenticated ownership.</p></div><span className="oc-count">{pending} awaiting your review</span></div><form className="oc-loan-form" onSubmit={createApproval}><h4>Request an approval</h4><label>Approver ORBIT user ID</label><input required value={approvalRecipient} onChange={e=>setApprovalRecipient(e.target.value)} placeholder="UUID of the approver"/><label>Request title</label><input required value={approvalTitle} onChange={e=>setApprovalTitle(e.target.value)} placeholder="What needs approval?"/><label>Amount (ETB, optional)</label><input type="number" min="0.01" step="0.01" value={approvalAmount} onChange={e=>setApprovalAmount(e.target.value)}/><label>Details</label><textarea required value={approvalDetail} onChange={e=>setApprovalDetail(e.target.value)}/><button className="oc-primary" disabled={busy}>Submit approval request</button></form><div className="oc-filter">{['All','Pending','Approved','Declined'].map(x=><button className={filter===x?'active':''} onClick={()=>setFilter(x)} key={x}>{x}</button>)}</div><div className="oc-approval-list">{approvals.filter(a=>(filter==='All'||a.status===filter.toLowerCase())&&(a.owner_id===session.user.id||a.requester_id===session.user.id)).map(a=><article className="oc-approval" key={a.id}><div className="oc-approval-icon"><FileCheck2/></div><div className="oc-approval-main"><div className="oc-approval-top"><span>{a.request_type} · {a.id.slice(0,8)}</span><strong className={'oc-status '+a.status}>{a.status}</strong></div><h4>{a.title}</h4><p>{a.detail}</p><small>From {a.requester_id.slice(0,8)} · {new Date(a.created_at).toLocaleString()}</small></div><div className="oc-approval-action"><b>{a.amount_minor?money(a.amount_minor,a.currency_code):'—'}</b>{a.status==='pending'&&a.owner_id===session.user.id?<div><button className="oc-approve" disabled={busy} onClick={()=>decide(a.id,'approved')}><Check size={15}/> Approve</button><button className="oc-decline" disabled={busy} onClick={()=>decide(a.id,'declined')}><X size={15}/> Decline</button></div>:<small>{a.status==='pending'?'Awaiting approver':'Decision recorded'}</small>}</div></article>)}</div></>}
    {tab==='Lending market'&&<>
      <div className="oc-market-hero"><div><span>ORBIT FINANCE EXCHANGE</span><h3>Capital meets opportunity.</h3><p>Borrowers can publish requests and lenders can publish offers. All displayed rates are annual APR, with a 15% minimum.</p></div><div className="oc-market-symbol"><Landmark size={46}/><CircleDollarSign size={25}/></div></div>
      <div className="oc-section-intro"><div><h3>Borrower requests</h3><p>Member requests · ETB · Minimum requested APR 15%</p></div><button className="oc-primary" onClick={()=>setShowLoanForm(v=>!v)}><Plus size={16}/> Request financing</button></div>
      <div className="oc-search"><Search size={16}/><input value={loanSearch} onChange={e=>setLoanSearch(e.target.value)} placeholder="Search purpose or opportunity"/></div>
      {showLoanForm&&<form className="oc-loan-form" onSubmit={publishLoan}><h4>Publish a borrower request</h4><label>Request title</label><input required maxLength="160" value={loanTitle} onChange={e=>setLoanTitle(e.target.value)}/><label>Requested amount (ETB)</label><input required type="number" min="0.01" step="0.01" value={loanAmount} onChange={e=>setLoanAmount(e.target.value)}/><label>Term (months)</label><input required type="number" min="1" max="600" value={loanTerm} onChange={e=>setLoanTerm(e.target.value)}/><label>Minimum annual interest rate (APR %)</label><input required type="number" min="15" max="100" step="0.01" value={loanApr} onChange={e=>setLoanApr(e.target.value)}/><label>Purpose and repayment context</label><textarea required maxLength="2000" value={loanPurpose} onChange={e=>setLoanPurpose(e.target.value)}/><button className="oc-primary" disabled={busy}>Publish borrower request</button></form>}
      <div className="oc-loan-grid">{visibleLoans.map(l=><article className="oc-loan-card" key={l.id}><div className="oc-loan-top"><span className="oc-loan-icon"><Landmark/></span><span className="oc-loan-type">{l.listing_type}</span></div><h4>{l.title}</h4><p className="oc-borrower">Borrower · ORBIT member {l.owner_id.slice(0,8)}</p><strong className="oc-loan-amount">{money(l.amount_minor,l.currency_code)}</strong><div className="oc-loan-terms"><span><Clock3/> {l.term_months||'Flexible'} months</span><span><CircleDollarSign/> Min. {Number(l.interest_rate_apr||15).toFixed(2)}% APR</span></div><p className="oc-loan-purpose">{l.purpose}</p><button className="oc-outline" onClick={()=>{setTab('Messages');setRecipientId(l.owner_id);setActiveRecipient(l.owner_id);}}>Contact borrower <ArrowUpRight size={15}/></button></article>)}</div>
      <div className="oc-section-intro" style={{marginTop:28}}><div><h3>Lender offers</h3><p>Publish an indicative amount and annual rate · minimum 15% APR</p></div><button className="oc-primary" onClick={()=>setShowLenderForm(v=>!v)}><Plus size={16}/> Offer to lend</button></div>
      {showLenderForm&&<form className="oc-loan-form" onSubmit={publishLenderOffer}><h4>Publish a lender offer</h4><label>Offer title</label><input required maxLength="160" value={lenderTitle} onChange={e=>setLenderTitle(e.target.value)} placeholder="e.g. Small business funding"/><label>Indicative amount (ETB)</label><input required type="number" min="0.01" step="0.01" value={lenderAmount} onChange={e=>setLenderAmount(e.target.value)}/><label>Term (months)</label><input required type="number" min="1" max="600" value={lenderTerm} onChange={e=>setLenderTerm(e.target.value)}/><label>Annual interest rate (APR %)</label><input required type="number" min="15" max="100" step="0.01" value={lenderApr} onChange={e=>setLenderApr(e.target.value)}/><label>Conditions and funding context</label><textarea required maxLength="2000" value={lenderPurpose} onChange={e=>setLenderPurpose(e.target.value)}/><button className="oc-primary" disabled={busy}>Publish lender offer</button><p className="muted">This is an expression of interest, not proof of funds. ORBIT does not read or reserve wallet balances or transfer money at this stage.</p></form>}
      <div className="oc-loan-grid">{lendingOffers.map(o=><article className="oc-loan-card" key={o.id}><div className="oc-loan-top"><span className="oc-loan-icon"><CircleDollarSign/></span><span className="oc-loan-type">Lender offer · Indicative</span></div><h4>{o.title}</h4><p className="oc-borrower">Lender · ORBIT member {o.owner_id.slice(0,8)}</p><strong className="oc-loan-amount">{money(o.amount_minor,o.currency_code)}</strong><div className="oc-loan-terms"><span><Clock3/> {o.terms?.term_months||'Flexible'} months</span><span><CircleDollarSign/> {Number(o.terms?.annual_rate_apr||15).toFixed(2)}% APR</span></div><p className="oc-loan-purpose">{o.description}</p><button className="oc-outline" onClick={()=>{setTab('Messages');setRecipientId(o.owner_id);setActiveRecipient(o.owner_id);}}>Contact lender <ArrowUpRight size={15}/></button></article>)}</div>
      <p className="oc-disclaimer"><ShieldCheck size={15}/> Rates are annual APR, not monthly. Listings and offers are non-binding. No wallet balance is verified, no loan is approved, and no money is reserved, lent, or disbursed. Lending activation requires an appropriately licensed financial institution, regulatory approval, underwriting, affordability checks, signed loan terms, and verified settlement.</p>
    </>}
    {tab==='Chat & posts'&&<><div className="oc-section-intro"><div><h3>Community square</h3><p>Posts are shared with authenticated ORBIT members.</p></div><span className="oc-count"><Users size={15}/> Member community</span></div><form className="oc-post-compose" onSubmit={publishPost}><span className="oc-avatar">YO</span><div><textarea value={postText} onChange={e=>setPostText(e.target.value)} placeholder="Share an idea, update or opportunity…"/><div><small>Do not post private financial or identity information.</small><button className="oc-primary" disabled={busy||!postText.trim()}><Plus size={15}/> Publish post</button></div></div></form><div className="oc-feed-tools"><b>Community feed</b><button onClick={load} disabled={busy}><Filter size={15}/> Refresh</button></div><div className="oc-feed">{posts.map(p=><article className="oc-post" key={p.id}><div className="oc-post-head"><span className="oc-avatar">{initials(p.owner_id)}</span><div><b>ORBIT member · {p.owner_id.slice(0,8)}</b><small>{new Date(p.created_at).toLocaleString()} · Community</small></div><MoreHorizontal/></div><p>{p.body}</p><div className="oc-post-actions"><button disabled={busy} onClick={()=>toggleLike(p.id)}><Heart size={17} fill={likes.has(p.id)?'currentColor':'none'}/> Like</button><span>{likes.has(p.id)?'You like this':'Community post'}</span></div></article>)}</div></>}
    <p className="oc-disclaimer"><ShieldCheck size={15}/> Persistent ORBIT Network records. Approval decisions do not release funds; financing listings do not create loans; messages are visible only to their participants. Payment and regulated services remain separate.</p>
  </section>;
}
