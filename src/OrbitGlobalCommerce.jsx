import React,{useMemo,useState} from 'react';
import {ArrowUpRight,Globe2,Search,Store,Package,Truck,PlugZap,ShieldCheck,ExternalLink} from 'lucide-react';

const ethiopianMarketplaces=[
 {name:'GetAll',region:'Ethiopia',kind:'Marketplace',url:'https://getall.et/',note:'Addis-based approved local sellers; API connection not verified'},
 {name:'Qidame',region:'Ethiopia',kind:'Marketplace',url:'https://www.qidame.com/',note:'Multi-category Ethiopian shopping marketplace'},
 {name:'Ashewa',region:'Ethiopia',kind:'Marketplace',url:'https://www.ashewa.com/',note:'Ethiopian goods and services marketplace'},
 {name:'Marketplace Ethiopia',region:'Ethiopia',kind:'Marketplace',url:'https://www.marketplace.com.et/',note:'Nationwide classifieds for goods, jobs and services'},
 {name:'Yehulu Gebeya',region:'Ethiopia',kind:'Marketplace',url:'https://yehulu.com.et/',note:'Local shops and product catalogue across Ethiopia'},
 {name:'Kinet',region:'Ethiopia',kind:'Marketplace',url:'https://mykinet.com/',note:'Buy and sell listings across Ethiopian cities'},
 {name:'Nisr Market',region:'Ethiopia',kind:'Marketplace',url:'https://nisrmarket.com/',note:'Products, vehicles, property and services listings'},
 {name:'GeezShop',region:'Ethiopia',kind:'Marketplace',url:'https://www.geezshop.com/',note:'Ethiopian online shopping and local goods'},
 {name:'Store251',region:'Ethiopia',kind:'Marketplace',url:'https://www.store251.com/',note:'Ethiopian and African independent brands'},
 {name:'Sheromeda',region:'Ethiopia',kind:'Marketplace',url:'https://sheromeda.com/',note:'Ethiopian shopping and seller storefronts'},
 {name:'ET Marketplace',region:'Ethiopia',kind:'Marketplace',url:'https://play.google.com/store/apps/details?id=com.etmarketplace.app',note:'Ethiopian multi-vendor shopping app'}
];

const marketplaces=[
 {name:'Amazon',region:'Global',kind:'Marketplace',search:q=>'https://www.amazon.com/s?k='+encodeURIComponent(q),portal:'https://developer-docs.amazon.com/sp-api/',note:'Seller-authorized Selling Partner API'},
 {name:'eBay',region:'Global',kind:'Marketplace',search:q=>'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(q),portal:'https://developer.ebay.com/api-docs/sell/static/overview.html',note:'Seller-authorized Sell APIs'},
 {name:'Etsy',region:'Global',kind:'Marketplace',search:q=>'https://www.etsy.com/search?q='+encodeURIComponent(q),portal:'https://developers.etsy.com/documentation/',note:'Shop-owner authorized API access'},
 {name:'Walmart Marketplace',region:'Global / US',kind:'Marketplace',search:q=>'https://www.walmart.com/search?q='+encodeURIComponent(q),portal:'https://developer.walmart.com/',note:'Approved seller and API access required'},
 {name:'Jumia',region:'Africa',kind:'Marketplace',search:q=>'https://www.jumia.com/catalog/?q='+encodeURIComponent(q),portal:'https://vendorcenter.jumia.com/',note:'Regional vendor onboarding varies by country'},
 {name:'Shopify',region:'Global',kind:'Store platform',search:q=>'https://www.shop.app/search?query='+encodeURIComponent(q),portal:'https://shopify.dev/docs/api',note:'Connect an individual merchant store'},
 {name:'WooCommerce',region:'Global',kind:'Store platform',search:q=>'https://woocommerce.com/store/',portal:'https://developer.woocommerce.com/docs/apis/',note:'Merchant-owned store REST API'},
 {name:'BigCommerce',region:'Global',kind:'Store platform',search:q=>'https://www.bigcommerce.com/',portal:'https://developer.bigcommerce.com/docs',note:'Merchant-authorized commerce APIs'}
];

export default function OrbitGlobalCommerce(){
 const [query,Q]=useState(''),[region,R]=useState('Ethiopia'),[kind,K]=useState('All');
 const directory=[...ethiopianMarketplaces,...marketplaces];
 const results=useMemo(()=>directory.filter(m=>(region==='All'||m.region===region)&&(kind==='All'||m.kind===kind)),[region,kind]);
 const searchUrl=m=>m.url||m.search(query.trim()||'popular products');
 return <section className="orbit-ledger orbit-global-commerce">
  <div className="future-hero"><div><span className="future-kicker">ORBIT WORLD · GLOBAL COMMERCE</span><h2>One gateway. Many markets.</h2><p>Discover goods and services across external marketplaces while keeping ORBIT financial services inside the ORBIT ecosystem.</p></div><div><Globe2 size={42}/><span>COMMERCE NETWORK</span></div></div>
  <div className="card"><div className="oc-panel-head"><h3><Search size={18}/> Find products in Ethiopia</h3><span className="muted">External marketplace search</span></div><label htmlFor="orbit-global-query">What are you looking for?</label><input id="orbit-global-query" value={query} onChange={e=>Q(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&query.trim())window.open('https://www.google.com/search?tbm=shop&q='+encodeURIComponent(query),'_blank','noopener,noreferrer')}} placeholder="Search products, brands or services"/><p className="muted">Start with Ethiopian marketplaces below. External checkout and payment remain on the marketplace's own website or app. External checkout and payment are handled by that marketplace, not by ORBIT.</p></div>
  <div className="card"><div className="oc-panel-head"><h3><Store size={18}/> Marketplace directory</h3><span className="muted">{results.length} destinations</span></div><div className="orbit-commerce-filters"><label>Region<select value={region} onChange={e=>R(e.target.value)}><option>Ethiopia</option><option>All</option><option>Global</option><option>Global / US</option><option>Africa</option></select></label><label>Platform type<select value={kind} onChange={e=>K(e.target.value)}><option>All</option><option>Marketplace</option><option>Store platform</option></select></label></div>
  <div className="orbit-commerce-grid">{results.map(m=><article className="orbit-commerce-card" key={m.name}><div className="orbit-commerce-card-head"><span className="orbit-commerce-icon"><Package size={19}/></span><span><b>{m.name}</b><small>{m.region} · {m.kind}</small></span></div><p>{m.note}</p><a className="primary orbit-commerce-link" href={searchUrl(m)} target="_blank" rel="noopener noreferrer">Browse {m.name} <ArrowUpRight size={15}/></a>{m.portal && <a className="orbit-commerce-docs" href={m.portal} target="_blank" rel="noopener noreferrer"><PlugZap size={14}/> Official developer / seller portal <ExternalLink size={12}/></a>}</article>)}</div></div>
  <div className="card"><h3><ShieldCheck size={18}/> Integration status and safeguards</h3><div className="orbit-commerce-status"><span className="orbit-commerce-status-dot"/> <b>Directory and outbound discovery available</b></div><p>Ethiopian marketplace directory and outbound links are available; direct API integrations are not yet confirmed or connected. Each marketplace or merchant must authorize access before ORBIT can sync listings, inventory, orders or fulfilment. Where no public API exists, ORBIT can offer approved feed imports or outbound links instead. ORBIT must receive approved API access before it can sync listings, inventory, orders or fulfilment.</p><p className="muted">Never enter marketplace passwords or API secrets in this screen. Credentials must be stored server-side after a secure OAuth authorization flow. ORBIT does not route external checkout through ORB.</p></div>
  <div className="card"><h3><Truck size={18}/> What connected stores will support</h3><div className="orbit-commerce-capabilities"><span>Product catalogue sync</span><span>Inventory updates</span><span>Order status sync</span><span>Supplier discovery</span><span>Fulfilment tracking</span><span>Seller account controls</span></div><p className="muted">These capabilities activate per provider only after its official authorization, API implementation and end-to-end verification.</p></div>
 </section>;
}
