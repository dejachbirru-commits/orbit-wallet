import React,{useMemo,useEffect,useState} from 'react';
import OrbitSellerConsole from './OrbitSellerConsole.jsx';
import {ArrowUpRight,Globe2,Search,Store,Package,Truck,PlugZap,ShieldCheck,ExternalLink,Upload,Download,Trash2} from 'lucide-react';

const ethiopianMarketplaces=[
 {name:'GetAll',region:'Ethiopia',kind:'Marketplace',url:'https://getall.et/',note:'Ethiopian marketplace; direct API connection not verified'},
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

const STORAGE_KEY='orbit.ethiopia.seller-feed.v1';
const sampleCsv='name,price,currency,category,stock,url\nCoffee beans,450,ETB,Food,20,https://example.com/coffee';
function parseCsv(source){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<source.length;i++){const ch=source[i],next=source[i+1];if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;}else if(ch==='"'){quoted=!quoted;}else if(ch===','&&!quoted){row.push(cell.trim());cell='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&next==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=ch;}
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length<2)throw new Error('The CSV needs a header row and at least one product.');
 const headers=rows.shift().map(h=>h.toLowerCase().replace(/\s+/g,'_'));
 if(!headers.includes('name'))throw new Error('CSV must include a name column.');
 return rows.map((cells,index)=>{const item=Object.fromEntries(headers.map((h,i)=>[h,cells[i]||'']));const price=item.price===''?null:Number(item.price);if(!item.name)throw new Error('Row '+(index+2)+': product name is missing.');if(price!==null&&(!Number.isFinite(price)||price<0))throw new Error('Row '+(index+2)+': price must be a non-negative number.');if(item.url&&!/^https?:\/\//i.test(item.url))throw new Error('Row '+(index+2)+': product URL must start with http:// or https://.');return {id:'feed-'+Date.now()+'-'+index,name:item.name,price,currency:(item.currency||'ETB').toUpperCase(),category:item.category||'Other',stock:item.stock===''?null:Number(item.stock),url:item.url||'',source:'Seller CSV'};});
}
function downloadFile(name,content,type='text/csv'){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}

export default function OrbitGlobalCommerce(){
 const [query,Q]=useState(''),[region,R]=useState('Ethiopia'),[kind,K]=useState('All');
 const [products,setProducts]=useState(()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');}catch{return [];}});
 const [feedMessage,setFeedMessage]=useState('');const [feedError,setFeedError]=useState('');
 const directory=[...ethiopianMarketplaces,...marketplaces];
 const results=useMemo(()=>directory.filter(m=>(region==='All'||m.region===region)&&(kind==='All'||m.kind===kind)),[region,kind]);
 const visibleProducts=useMemo(()=>products.filter(p=>(p.name+' '+p.category).toLowerCase().includes(query.toLowerCase())),[products,query]);
 useEffect(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(products));}catch{setFeedError('This device could not save the catalogue. Export a CSV backup before leaving.');}},[products]);
 const searchUrl=m=>m.search?m.search(query.trim()||'popular products'):m.url;
 function importFeed(event){const file=event.target.files?.[0];if(!file)return;setFeedError('');setFeedMessage('');const reader=new FileReader();reader.onload=()=>{try{const imported=parseCsv(String(reader.result||''));setProducts(current=>[...current,...imported]);setFeedMessage(imported.length+' products imported and saved on this device.');}catch(error){setFeedError(error.message||'Could not read this CSV file.');}};reader.onerror=()=>setFeedError('Could not read the selected file.');reader.readAsText(file);event.target.value='';}
 function exportFeed(){const headers=['name','price','currency','category','stock','url'];const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';const lines=[headers.join(','),...products.map(p=>headers.map(h=>quote(p[h])).join(','))];downloadFile('orbit-ethiopia-seller-catalogue.csv',lines.join('\n'));}
 return <section className="orbit-ledger orbit-global-commerce">
  <div className="future-hero"><div><span className="future-kicker">ORBIT WORLD · ETHIOPIA COMMERCE</span><h2>One gateway. Many markets.</h2><p>Discover Ethiopian goods and services, and prepare seller catalogues for future authorized marketplace connections. ORBIT financial services stay inside ORBIT.</p></div><div><Globe2 size={42}/><span>ETHIOPIA FIRST</span></div></div>
  <div className="card"><div className="oc-panel-head"><h3><Search size={18}/> Find products in Ethiopia</h3><span className="muted">Search your imported catalogue</span></div><label htmlFor="orbit-global-query">Search products, brands or categories</label><input id="orbit-global-query" value={query} onChange={e=>Q(e.target.value)} placeholder="e.g. coffee, clothing, furniture"/><p className="muted">Use the Ethiopian marketplace directory below to browse external catalogues. Checkout remains on each provider's own website or app.</p></div>
  <div className="card"><div className="oc-panel-head"><h3><Store size={18}/> Ethiopian marketplace directory</h3><span className="muted">{results.length} destinations</span></div><div className="orbit-commerce-filters"><label>Region<select value={region} onChange={e=>R(e.target.value)}><option>Ethiopia</option><option>All</option><option>Global</option><option>Global / US</option><option>Africa</option></select></label><label>Platform type<select value={kind} onChange={e=>K(e.target.value)}><option>All</option><option>Marketplace</option><option>Store platform</option></select></label></div>
  <div className="orbit-commerce-grid">{results.map(m=><article className="orbit-commerce-card" key={m.name}><div className="orbit-commerce-card-head"><span className="orbit-commerce-icon"><Package size={19}/></span><span><b>{m.name}</b><small>{m.region} · {m.kind}</small></span></div><p>{m.note}</p><a className="primary orbit-commerce-link" href={searchUrl(m)} target="_blank" rel="noopener noreferrer">Browse {m.name} <ArrowUpRight size={15}/></a>{m.portal&&<a className="orbit-commerce-docs" href={m.portal} target="_blank" rel="noopener noreferrer"><PlugZap size={14}/> Official developer / seller portal <ExternalLink size={12}/></a>}</article>)}</div></div>
  <div className="card"><div className="oc-panel-head"><h3><Upload size={18}/> Seller catalogue import</h3><span className="muted">CSV · ETB-ready</span></div><p>Import a seller's product feed to prepare a clean catalogue inside ORBIT. Required column: <b>name</b>. Optional columns: price, currency, category, stock and url.</p><div className="orbit-commerce-filters"><label className="orbit-commerce-docs" htmlFor="orbit-seller-csv">Choose seller CSV file<input id="orbit-seller-csv" type="file" accept=".csv,text/csv" onChange={importFeed}/></label><button type="button" onClick={()=>downloadFile('orbit-seller-feed-template.csv',sampleCsv)}> <Download size={15}/> Download CSV template</button><button type="button" onClick={exportFeed} disabled={!products.length}><Download size={15}/> Export catalogue backup</button></div>{feedMessage&&<p className="notice" role="status">{feedMessage}</p>}{feedError&&<p className="error" role="alert">{feedError}</p>}<p className="muted">Imported catalogues are saved in this browser on this device only. They are not uploaded to a marketplace, shared with other members or synced to a server.</p>
   <div className="oc-panel-head"><h3><Package size={17}/> Imported products</h3><span className="muted">{visibleProducts.length} shown · {products.length} saved</span></div>
   {products.length===0?<p className="muted">No seller products imported yet. Download the template, fill it, then choose the CSV file.</p>:<div className="orbit-commerce-grid">{visibleProducts.map(p=><article className="orbit-commerce-card" key={p.id}><div className="orbit-commerce-card-head"><span className="orbit-commerce-icon"><Package size={18}/></span><span><b>{p.name}</b><small>{p.category} · {p.source}</small></span></div><p>{p.price===null?'Price not provided':p.price.toLocaleString()+' '+p.currency}{p.stock===null?'':' · Stock '+p.stock}</p>{p.url&&<a className="orbit-commerce-docs" href={p.url} target="_blank" rel="noopener noreferrer">Open product page <ExternalLink size={13}/></a>}</article>)}</div>}
   {products.length>0&&<button type="button" onClick={()=>{if(window.confirm('Clear the imported catalogue saved on this device?')){setProducts([]);setFeedMessage('Local catalogue cleared.');}}}><Trash2 size={15}/> Clear local catalogue</button>}
  </div>
  <div className="card"><h3><ShieldCheck size={18}/> Integration status and safeguards</h3><div className="orbit-commerce-status"><span className="orbit-commerce-status-dot"/> <b>Marketplace directory + local seller-feed import available</b></div><p>Direct Ethiopian marketplace APIs are not yet confirmed or connected. Each marketplace or merchant must authorize access before ORBIT can sync listings, inventory, orders or fulfilment. The CSV importer prepares seller data locally; it does not create a marketplace connection.</p><p className="muted">Never enter marketplace passwords or API secrets in this screen. Credentials must be stored server-side after secure authorized access. External checkout is not routed through ORB.</p></div>
  <OrbitSellerConsole />
  <div className="card"><h3><Truck size={18}/> Connected-store capabilities</h3><div className="orbit-commerce-capabilities"><span>Product catalogue sync</span><span>Inventory updates</span><span>Order status sync</span><span>Supplier discovery</span><span>Fulfilment tracking</span><span>Seller account controls</span></div><p className="muted">These activate per provider only after official authorization, API implementation and end-to-end verification.</p></div>
 </section>;
}
