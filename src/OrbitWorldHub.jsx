import React,{useMemo,useState} from 'react';
import {ArrowUpRight,Globe2,MessageCircle,PlayCircle,Users,Briefcase,ShoppingBag,Gift,Pickaxe,Search,Share2,Copy,ShieldCheck} from 'lucide-react';

const platforms=[
 {name:'Telegram',group:'Community',icon:MessageCircle,color:'#2a9fd6',url:'https://telegram.org/',search:q=>'https://t.me/s/'+encodeURIComponent(q)},
 {name:'Facebook',group:'Social',icon:Users,color:'#5289e8',url:'https://www.facebook.com/',search:q=>'https://www.facebook.com/search/top?q='+encodeURIComponent(q)},
 {name:'TikTok',group:'Video',icon:PlayCircle,color:'#e9a5b8',url:'https://www.tiktok.com/',search:q=>'https://www.tiktok.com/search?q='+encodeURIComponent(q)},
 {name:'YouTube',group:'Video',icon:PlayCircle,color:'#f06b68',url:'https://www.youtube.com/',search:q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q)},
 {name:'Snapchat',group:'Social',icon:Users,color:'#f0d85b',url:'https://www.snapchat.com/'},
 {name:'Web browser',group:'Explore',icon:Globe2,color:'#a9baff',url:'https://www.google.com/'}
];

export default function OrbitWorldHub({session,onNavigate}){
 const [query,setQuery]=useState('');
 const [message,setMessage]=useState('');
 const inviteUrl=useMemo(()=>{const base=window.location.origin+window.location.pathname;return base+'?ref=orbit-invite';},[session]);
 const openSearch=(platform)=>{const url=platform.search?platform.search(query.trim()||'Ethiopia'):platform.url;window.open(url,'_blank','noopener,noreferrer');};
 async function copyInvite(){try{await navigator.clipboard.writeText(inviteUrl);setMessage('Invitation link copied. Referral tracking activates after the referral service is connected.');}catch{setMessage(inviteUrl);}}
 async function shareInvite(){if(navigator.share){try{await navigator.share({title:'Join ORBIT World',text:'Connect, trade and discover opportunities with ORBIT.',url:inviteUrl});}catch{}}else copyInvite();}
 return <section className="orbit-ledger orbit-world-hub">
  <div className="future-hero"><div><span className="future-kicker">ORBIT WORLD · ONE CONNECTED ECONOMY</span><h2>One world. More ways to grow.</h2><p>Connect your communities, discover content, find work, trade and manage your ORBIT activity from one mobile-friendly home.</p></div><div><Globe2 size={42}/><span>CONNECT · CREATE · EARN</span></div></div>
  <div className="card">
   <div className="oc-panel-head"><h3><Search size={18}/> Explore across the web</h3><span className="muted">Search videos, channels and communities</span></div>
   <label htmlFor="orbit-world-search">What do you want to discover?</label>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input id="orbit-world-search" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')openSearch(platforms[3]);}} placeholder="Search tutorials, products, jobs, creators…" style={{flex:'1 1 190px'}}/><button type="button" onClick={()=>openSearch(platforms[3])}><Search size={16}/> Search YouTube</button></div>
   <p className="muted">External platforms open in a new tab or their installed app. In-app playback and account-level integrations require each platform's approved API and permissions.</p>
  </div>
  <div className="card">
   <div className="oc-panel-head"><h3><Globe2 size={18}/> Connected platforms</h3><span className="muted">{platforms.length} gateways</span></div>
   <div className="orbit-world-platform-grid">{platforms.map(p=>{const Icon=p.icon;return <article className="orbit-world-platform" key={p.name}><div className="orbit-world-platform-icon" style={{color:p.color}}><Icon size={22}/></div><div><b>{p.name}</b><small>{p.group} · External service</small></div><button type="button" aria-label={'Open '+p.name} onClick={()=>openSearch(p)}><ArrowUpRight size={17}/></button></article>;})}</div>
   <p className="muted">These are launch points, not claimed API connections. ORBIT does not read private messages, upload content or act on social accounts without explicit provider authorization.</p>
  </div>
  <div className="orbit-world-action-grid">
   <button type="button" className="orbit-world-action" onClick={()=>onNavigate('Market')}><ShoppingBag size={23}/><b>Buy & sell</b><small>Open the ORBIT member marketplace</small></button>
   <button type="button" className="orbit-world-action" onClick={()=>onNavigate('Global commerce')}><Globe2 size={23}/><b>Global shopping</b><small>Explore Ethiopian and global stores</small></button>
   <button type="button" className="orbit-world-action" onClick={()=>onNavigate('Prosperity')}><Briefcase size={23}/><b>Community projects</b><small>Open ORBIT prosperity and funding listings</small></button>
   <button type="button" className="orbit-world-action" onClick={()=>onNavigate('Transfers')}><Gift size={23}/><b>Wallet & rewards</b><small>View ORB account and transfer tools</small></button>
  </div>
  <div className="card">
   <div className="oc-panel-head"><h3><Users size={18}/> Invite your people</h3><span className="muted">ORBIT referrals</span></div>
   <p>Share ORBIT with friends, customers, creators and employers. This creates an invitation link; referral attribution and reward payouts are not active until the referral ledger and funded reward rules are deployed.</p>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="primary" onClick={shareInvite}><Share2 size={16}/> Share invitation</button><button type="button" onClick={copyInvite}><Copy size={16}/> Copy link</button></div>
   {message&&<p className="notice" role="status">{message}</p>}
  </div>
  <div className="card">
   <div className="oc-panel-head"><h3><Pickaxe size={18}/> Earn, watch & contribute</h3><span className="muted">Reward centre</span></div>
   <div className="orbit-world-earn-list">
    <div><PlayCircle size={19}/><span><b>Watch & learn</b><small>Discover public videos on connected platforms. No automatic payment for views.</small></span></div>
    <div><Briefcase size={19}/><span><b>Work & deliver</b><small>Sell goods and services in ORBIT. A dedicated jobs board and employer matching are still being built.</small></span></div>
    <div><Users size={19}/><span><b>Refer & grow</b><small>Invite tracking and payouts are pending the referral ledger.</small></span></div>
    <div><Pickaxe size={19}/><span><b>Mining & activity</b><small>Phone-based crypto mining is not enabled. Future rewards must come from a disclosed, funded programme—not fabricated coins or battery-draining background work.</small></span></div>
   </div>
   <p className="muted"><ShieldCheck size={14} style={{display:'inline',verticalAlign:'middle'}}/> Reward balances will only appear after a verified activity, published rules, fraud checks and a funded ORB reward pool.</p>
  </div>
 </section>;
}
