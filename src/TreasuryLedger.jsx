import React,{useEffect,useMemo,useState}from'react';
import{ClipboardList,FolderPlus,Receipt,ShieldCheck,Download}from'lucide-react';
const KEY='orbit.dev.authority-ledger.v1';
const initial=()=>({manager:'',projects:[],entries:[],audit:[]});
const usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(n)||0);
export default function TreasuryLedger(){
 const[data,setData]=useState(()=>{try{return{...initial(),...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{return initial()}});
 const[manager,setManager]=useState(data.manager||''),[project,setProject]=useState(''),[description,setDescription]=useState(''),[budget,setBudget]=useState(''),[category,setCategory]=useState('Aid distribution'),[amount,setAmount]=useState(''),[entryProject,setEntryProject]=useState(''),[reference,setReference]=useState(''),[kind,setKind]=useState('Expense'),[error,setError]=useState('');
 useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(data))},[data]);
 const totalBudget=useMemo(()=>data.projects.reduce((s,p)=>s+p.budget,0),[data.projects]);
 const totalSpent=useMemo(()=>data.entries.filter(e=>e.kind==='Expense').reduce((s,e)=>s+e.amount,0),[data.entries]);
 const record=(action,detail)=>({id:Date.now()+Math.random(),manager:data.manager||'Unassigned',action,detail,at:Date.now()});
 function assignManager(){if(!manager.trim())return setError('Enter the manager display name.');setData(d=>({...d,manager:manager.trim(),audit:[record('Manager assigned',manager.trim()),...d.audit]}));setError('')}
 function addProject(){const b=Number(budget);if(!project.trim()||!Number.isFinite(b)||b<=0)return setError('Enter a project name and a budget greater than zero.');const p={id:Date.now(),name:project.trim(),description:description.trim(),budget:b};setData(d=>({...d,projects:[p,...d.projects],audit:[record('Project created',p.name+' · '+usd(b)),...d.audit]}));setProject('');setDescription('');setBudget('');setError('')}
 function addEntry(){const n=Number(amount);if(!data.manager)return setError('Assign a manager name first.');if(!Number.isFinite(n)||n<=0||!description.trim())return setError('Enter a valid amount and a clear description.');if(kind==='Expense'&&!entryProject)return setError('Choose the project this expense belongs to.');const p=data.projects.find(x=>String(x.id)===entryProject);if(kind==='Expense'&&p){const spent=data.entries.filter(e=>e.kind==='Expense'&&e.projectId===p.id).reduce((s,e)=>s+e.amount,0);if(spent+n>p.budget)return setError('This entry exceeds the remaining project budget. Increase the budget or record a smaller expense.')}const e={id:Date.now(),kind,amount:n,category,description:description.trim(),projectId:p?.id||null,projectName:p?.name||'General treasury',reference:reference.trim(),at:Date.now(),manager:data.manager};setData(d=>({...d,entries:[e,...d.entries],audit:[record(kind+' recorded',e.projectName+' · '+usd(n)+' · '+e.description),...d.audit]}));setAmount('');setDescription('');setReference('');setError('')}
 function exportLedger(){const blob=new Blob([JSON.stringify({...data,exportedAt:new Date().toISOString(),notice:'SIMULATED DEVELOPMENT LEDGER — NOT AN ACCOUNTING OR BANK RECORD'},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='orbit-simulated-treasury-ledger.json';a.click();URL.revokeObjectURL(u)}
 function removeProject(p){if(data.entries.some(e=>e.projectId===p.id))return setError('Project has ledger entries and cannot be deleted.');setData(d=>({...d,projects:d.projects.filter(x=>x.id!==p.id),audit:[record('Project removed',p.name),...d.audit]}));}
 return <section className="card">
  <div style={{display:'flex',alignItems:'center',gap:10}}><ClipboardList/><div><small>DEVELOPMENT FINANCE OFFICE</small><h2>ORBIT Treasury Management</h2></div></div>
  <div role="alert" style={{border:'2px solid #d69e36',borderRadius:12,padding:12,margin:'12px 0',background:'rgba(214,158,54,.12)'}}><b>SIMULATED LEDGER — NOT A BANK ACCOUNT</b><p style={{marginBottom:0}}>Entries are stored on this device only. No money is received, held, paid or transferred. This is not secure multi-user access, an audited accounting system or a legal authority appointment.</p></div>
  <h3><ShieldCheck size={18} style={{display:'inline'}}/> Ledger manager</h3>
  <label>Manager display name</label><input value={manager} onChange={e=>setManager(e.target.value)} placeholder="Enter authorized manager's name"/>
  <button className="primary" onClick={assignManager}>Save manager name</button>
  <p className="muted">This name labels records but does not authenticate or authorize a person. Real manager accounts need server-side sign-in, role permissions and approval controls.</p>
  <div className="hero"><small>PROJECT BUDGETS</small><h2>{usd(totalBudget)}</h2><p>Total recorded expenses: {usd(totalSpent)}</p><p>Unspent planned budget: {usd(totalBudget-totalSpent)}</p></div>
  <h3><FolderPlus size={18} style={{display:'inline'}}/> Aid projects and budgets</h3>
  <label>Project / aid program name</label><input value={project} onChange={e=>setProject(e.target.value)} placeholder="e.g. Emergency food assistance"/>
  <label>Project description</label><input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Area, objective or scope"/>
  <label>Planned budget (USD equivalent)</label><input type="number" min="0" step="0.01" value={budget} onChange={e=>setBudget(e.target.value)} placeholder="0.00"/>
  <button onClick={addProject}>Create project and budget</button>
  {data.projects.map(p=>{const spent=data.entries.filter(e=>e.kind==='Expense'&&e.projectId===p.id).reduce((s,e)=>s+e.amount,0);return <article key={p.id} style={{padding:12,border:'1px solid rgba(255,255,255,.15)',borderRadius:10,marginTop:10}}><b>{p.name}</b><p>{p.description}</p><p>Budget: {usd(p.budget)} · Spent: {usd(spent)} · Remaining: {usd(p.budget-spent)}</p><div style={{height:7,background:'rgba(255,255,255,.12)',borderRadius:8}}><div style={{height:7,width:Math.min(100,spent/p.budget*100)+'%',background:'#c9a45c',borderRadius:8}}/></div><button onClick={()=>removeProject(p)}>Remove empty project</button></article>})}
  <h3><Receipt size={18} style={{display:'inline'}}/> Record income or expense</h3>
  <label>Entry type</label><select value={kind} onChange={e=>setKind(e.target.value)}><option>Expense</option><option>Income / funding recorded</option></select>
  <label>Project</label><select value={entryProject} onChange={e=>setEntryProject(e.target.value)}><option value="">General treasury / select project</option>{data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
  <label>Category</label><select value={category} onChange={e=>setCategory(e.target.value)}>{['Aid distribution','Food and essentials','Medical support','Education','Shelter','Transport','Operations','Administration','Other'].map(x=><option key={x}>{x}</option>)}</select>
  <label>Amount (USD equivalent)</label><input type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00"/>
  <label>Description / purpose</label><input value={description} onChange={e=>setDescription(e.target.value)} placeholder="What was this used for?"/>
  <label>Receipt or reference number (optional)</label><input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Document reference only — no private data"/>
  <button className="primary" onClick={addEntry}>Record ledger entry</button>
  {error&&<p className="error">{error}</p>}
  <h3>Financial activity ledger</h3>{data.entries.length?data.entries.map(e=><article key={e.id} style={{padding:'10px 0',borderBottom:'1px solid rgba(255,255,255,.12)'}}><b>{e.kind}: {usd(e.amount)}</b><p>{e.projectName} · {e.category}</p><p>{e.description}</p>{e.reference&&<small>Ref: {e.reference} · </small>}<small>{e.manager} · {new Date(e.at).toLocaleString()}</small></article>):<p className="muted">No income or expense entries recorded.</p>}
  <h3>Audit activity</h3>{data.audit.length?data.audit.map(a=><p key={a.id}><b>{a.action}</b> — {a.detail}<br/><small>{a.manager} · {new Date(a.at).toLocaleString()}</small></p>):<p className="muted">No audit activity yet.</p>}
  <button onClick={exportLedger}><Download size={16}/> Export ledger backup</button>
  <p className="muted">Production requirement: verified identities, separate manager and auditor roles, multi-person approval for large expenses, immutable server audit logs, receipts, reconciliations, backups and independent financial review.</p>
 </section>
}