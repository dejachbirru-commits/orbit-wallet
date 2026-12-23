import React, { useState } from 'react';
import { ArrowUpRight, ShieldCheck, Globe2, Megaphone, CircleHelp, LockKeyhole, ExternalLink, Building2, BarChart3 } from 'lucide-react';

const PROVIDERS = [
  { id:'meta', name:'Facebook & Instagram', group:'Meta Ads', detail:'Advertiser account authorization, campaign management and reporting through the Meta Marketing API.', access:'Business app review and permissions required.', docs:'https://developers.facebook.com/docs/marketing-apis/', portal:'https://business.facebook.com/' },
  { id:'google', name:'YouTube & Google Ads', group:'Google Ads API', detail:'Google Ads account linking, YouTube campaign workflows and reporting where the API supports them.', access:'Google Ads developer token and OAuth consent required.', docs:'https://developers.google.com/google-ads/api/docs/start', portal:'https://ads.google.com/' },
  { id:'telegram', name:'Telegram', group:'Telegram Ads', detail:'Plan sponsored-message campaigns using Telegram’s advertising platform. This is not a general-purpose channel OAuth connection.', access:'Telegram Ads account and platform eligibility required.', docs:'https://ads.telegram.org/getting-started', portal:'https://ads.telegram.org/' },
  { id:'x', name:'X', group:'X Ads API', detail:'Campaign and analytics integration subject to X Ads API access and account permissions.', access:'Ads API access approval required.', docs:'https://docs.x.com/x-ads-api/getting-started/step-by-step-guide', portal:'https://ads.x.com/' },
  { id:'tiktok', name:'TikTok', group:'TikTok for Business', detail:'Advertiser account and campaign integration through approved TikTok for Business APIs.', access:'Business verification, app review and API permissions required.', docs:'https://business-api.tiktok.com/portal/docs', portal:'https://ads.tiktok.com/' }
];

function ProviderCard({ item }) {
  return <article className="card orbit-connect-provider">
    <div className="orbit-connect-provider-head"><span className="orbit-connect-provider-icon"><Globe2 size={20}/></span><span className="orbit-connect-status">Not connected</span></div>
    <h3>{item.name}</h3><p className="muted">{item.group}</p><p>{item.detail}</p>
    <div className="orbit-connect-requirement"><LockKeyhole size={15}/><span>{item.access}</span></div>
    <div className="orbit-connect-links"><a href={item.portal} target="_blank" rel="noopener noreferrer">Open platform <ExternalLink size={14}/></a><a href={item.docs} target="_blank" rel="noopener noreferrer">API requirements <ArrowUpRight size={14}/></a></div>
  </article>;
}

export default function OrbitAdvertisingConnectHub() {
  const [direction, setDirection] = useState('both');
  return <section className="orbit-connect-hub">
    <div className="orbit-connect-hub-hero">
      <div><span className="oc-eyebrow"><Megaphone size={15}/> ORBIT ADVERTISING NETWORK</span><h2>Connect your advertising world.</h2><p>One workspace for businesses that advertise through ORBIT and ORBIT campaigns distributed through approved external platforms.</p></div>
      <div className="orbit-connect-hub-mark"><Globe2 size={42}/><span>ORBIT</span></div>
    </div>
    <div className="orbit-connect-direction">
      <button className={direction==='both'?'active':''} onClick={()=>setDirection('both')}>Two-way network</button>
      <button className={direction==='advertisers'?'active':''} onClick={()=>setDirection('advertisers')}>Businesses → ORBIT</button>
      <button className={direction==='orbit'?'active':''} onClick={()=>setDirection('orbit')}>ORBIT → platforms</button>
    </div>
    {(direction==='both'||direction==='advertisers')&&<div className="card orbit-connect-flow"><Building2 size={22}/><div><h3>Outside businesses connect to ORBIT</h3><p>Businesses will authorize their own accounts, choose campaign permissions, set budgets and review ORBIT reporting. Each business remains the owner of its platform account.</p></div></div>}
    {(direction==='both'||direction==='orbit')&&<div className="card orbit-connect-flow"><BarChart3 size={22}/><div><h3>ORBIT connects its approved publisher accounts</h3><p>ORBIT can publish or report only where a platform explicitly permits it and the required publisher, business or API permissions have been granted.</p></div></div>}
    <div className="orbit-connect-notice"><ShieldCheck size={18}/><div><b>Connection security and honest status</b><p>These providers are not connected yet. Live OAuth cannot be activated until ORBIT has registered applications, approved redirect URLs, provider credentials and server-side token storage. Never paste platform passwords or API secrets into this page or a chat.</p></div></div>
    <div className="orbit-connect-section-head"><div><h3>External platforms</h3><p>Provider setup portals and official API requirements.</p></div><span className="orbit-connect-count">0 connected · 5 planned</span></div>
    <div className="orbit-connect-provider-grid">{PROVIDERS.map(item=><ProviderCard key={item.id} item={item}/>)}</div>
    <div className="card orbit-connect-direct"><div><span className="oc-eyebrow">FIRST REVENUE CHANNEL</span><h3>Direct advertiser marketplace</h3><p>Businesses can buy clearly labeled sponsored placements inside ORBIT without waiting for every external API partnership. Payments must be verified before campaigns are activated; no fake clicks or unearned revenue.</p></div><a href="https://dejachbirru-commits.github.io/orbit-wallet/" target="_blank" rel="noopener noreferrer">Open ORBIT wallet <ArrowUpRight size={15}/></a></div>
    <p className="orbit-connect-footnote"><CircleHelp size={14}/> A link to a provider portal is not an active integration. ORBIT will show “Connected” only after a real authorization flow succeeds and the connection is saved securely.</p>
  </section>;
}
