import React from 'react';

function escapeHtml(value='') {
  return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

export default function OrbitReceipt({ receipt }) {
  if (!receipt) return null;
  const rows = (receipt.lines || []).map(line => `<tr><td>${escapeHtml(line.account)}</td><td>${escapeHtml(line.side)}</td><td style="text-align:right">${escapeHtml(line.amount)}</td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ORBIT Receipt ${escapeHtml(receipt.receiptNo)}</title><style>body{font:15px Arial,sans-serif;color:#172033;margin:32px;max-width:720px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #172033;padding-bottom:16px}h1{font-size:24px}h2{font-size:18px}.amount{font-size:30px;font-weight:700;margin:24px 0}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{text-align:left;padding:12px 8px;border-bottom:1px solid #ddd}.status{font-weight:bold;color:#147d48}.muted{color:#64748b;font-size:12px;margin-top:28px}@media print{button{display:none}body{margin:0}}</style></head><body><header><h1>ORBIT WALLET</h1><b class="status">${escapeHtml(receipt.status)}</b></header><h2>Transaction Receipt</h2><div class="amount">${escapeHtml(receipt.amount)}</div><p><b>Receipt:</b> ${escapeHtml(receipt.receiptNo)}</p><p><b>Reference:</b> ${escapeHtml(receipt.reference)}</p><p><b>Type:</b> ${escapeHtml(receipt.type)}</p><p><b>Description:</b> ${escapeHtml(receipt.description)}</p><p><b>Date:</b> ${escapeHtml(new Date(receipt.timestamp).toLocaleString())}</p><table><thead><tr><th>Account</th><th>Entry</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table><p class="muted">This receipt confirms an internal ORBIT ledger posting only. It is not proof of external bank, mobile-money, or cash settlement.</p></body></html>`;
  function download() {
    const blob = new Blob([html], {type:'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ORBIT-Receipt-${String(receipt.receiptNo).replace(/[^a-zA-Z0-9_-]/g,'-')}.html`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    URL.revokeObjectURL(url);
  }
  function print() {
    const blob = new Blob([html], {type:'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener');
    if (!win) { URL.revokeObjectURL(url); return; }
    win.addEventListener('load', () => { win.print(); URL.revokeObjectURL(url); }, {once:true});
  }
  return <section className="card orbit-receipt" aria-live="polite">
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><small>ORBIT WALLET</small><h2 style={{margin:'6px 0'}}>Transaction receipt</h2></div>
      <strong style={{color:'#16834a'}}>{receipt.status}</strong>
    </div>
    <h2 style={{fontSize:28,margin:'16px 0'}}>{receipt.amount}</h2>
    <p><b>Receipt:</b> {receipt.receiptNo}</p><p><b>Reference:</b> {receipt.reference}</p>
    <p><b>Type:</b> {receipt.type}</p><p><b>Description:</b> {receipt.description}</p>
    <p><b>Posted:</b> {new Date(receipt.timestamp).toLocaleString()}</p>
    <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr><th align="left">Account</th><th align="left">Entry</th><th align="right">Amount</th></tr></thead><tbody>{(receipt.lines||[]).map((line,i)=><tr key={i}><td>{line.account}</td><td>{line.side}</td><td align="right">{line.amount}</td></tr>)}</tbody></table></div>
    <p className="muted">Confirms an internal ORBIT ledger posting only; not external bank or mobile-money settlement.</p>
    <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button type="button" className="primary" onClick={download}>Download receipt</button><button type="button" onClick={print}>Print / Save PDF</button></div>
  </section>;
}
