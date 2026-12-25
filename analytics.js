// Period flows and lifetime job contribution are deliberately separate.
const sum=(a,k)=>a.reduce((n,r)=>n+Number(r[k]||0),0);
const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function metrics({documents,receipts,bills,payments,jobs,costs,operations,agenda,stock,projects},from,to,today){
 const period=(a,k)=>a.filter(r=>String(r[k]||'').slice(0,10)>=from&&String(r[k]||'').slice(0,10)<=to);
 const financial=documents.filter(d=>d.status==='registrato'&&['fattura','acconto','saldo','nota_credito'].includes(d.kind));
 const invoices=financial.filter(d=>d.kind!=='nota_credito');
 const sign=d=>d.kind==='nota_credito'?-1:1;
 const net=period(financial,'issued_on').reduce((a,d)=>a+sign(d)*d.net_cents,0);
 const incoming=period(receipts,'paid_on').reduce((a,d)=>a+sign(d)*d.amount_cents,0);
 const outgoing=sum(period(payments,'paid_on'),'amount_cents');
 const direct=sum(period(costs,'incurred_on'),'amount_cents');
 const due=invoices.map(d=>({...d,residual:Math.max(0,d.gross_cents-(d.paid_cents||0)-(d.credited_cents||0))}));
 const supplierDue=bills.map(d=>({...d,residual:Math.max(0,d.net_cents+d.vat_cents-d.paid_cents)}));
 const active=jobs.filter(j=>!['completata','annullata'].includes(j.status));
 const jobRows=jobs.filter(j=>j.status!=='annullata').map(j=>{const revenue=j.net_cents, cost=j.cost_cents;return {id:j.id,title:j.title,client:j.client_name,client_id:j.client_id,status:j.status,revenue,cost,margin:revenue-cost,percent:revenue?(revenue-cost)/revenue*100:null}});
 const byClient=Object.create(null);for(const j of jobRows){const r=byClient[j.client_id]??={client:j.client,revenue:0,cost:0,margin:0,jobs:0};r.revenue+=j.revenue;r.cost+=j.cost;r.margin+=j.margin;r.jobs++}
 const month=Object.create(null);const add=(d,k,v)=>{const key=d.slice(0,7);(month[key]??={month:key,net:0,incoming:0,outgoing:0,direct:0})[k]+=v};
 for(const d of period(financial,'issued_on'))add(d.issued_on,'net',sign(d)*d.net_cents);
 for(const d of period(receipts,'paid_on'))add(d.paid_on,'incoming',sign(d)*d.amount_cents);
 for(const d of period(payments,'paid_on'))add(d.paid_on,'outgoing',d.amount_cents);
 for(const d of period(costs,'incurred_on'))add(d.incurred_on,'direct',d.amount_cents);
 const quoteRows=projects.filter(p=>p.type==='glass_quote'),currentOps=operations.filter(o=>o.revision===o.current_revision);const activeIds=new Set(active.map(j=>j.id));const activeOps=currentOps.filter(o=>activeIds.has(o.job_id));
 return {from,to,today,net,incoming,outgoing,cashFlow:incoming-outgoing,direct,purchases:sum(period(bills,'issued_on'),'net_cents'),receivable:sum(due,'residual'),overdue:sum(due.filter(d=>d.due_on&&d.due_on<today),'residual'),payable:sum(supplierDue,'residual'),supplierOverdue:sum(supplierDue.filter(d=>d.due_on&&d.due_on<today),'residual'),active:active.length,lateJobs:active.filter(j=>j.due_date&&j.due_date<today),jobStates:Object.fromEntries(['confermata','progettazione','produzione','pronta','montaggio','completata','annullata'].map(s=>[s,jobs.filter(j=>j.status===s).length])),quotes:quoteRows.length,accepted:quoteRows.filter(p=>jobs.some(j=>j.quote_id===p.id&&j.status!=='annullata')).length,operations:currentOps.length,doneOps:currentOps.filter(o=>o.status==='completata').length,blockedOps:activeOps.filter(o=>o.status==='bloccata').length,obsoleteOps:operations.length-currentOps.length,upcoming:agenda.filter(a=>a.status==='programmato'&&a.starts_at.slice(0,10)>=today).slice(0,10),lowStock:stock.filter(s=>s.on_hand-s.reserved<=s.min_qty).map(s=>({name:s.name,sku:s.sku,available:s.on_hand-s.reserved,min:s.min_qty})),stockValue:stock.reduce((a,s)=>a+s.on_hand*s.unit_cost_cents,0),months:Object.values(month).sort((a,b)=>a.month.localeCompare(b.month)),jobs:jobRows,clients:Object.values(byClient).sort((a,b)=>b.revenue-a.revenue)};
}
export async function analytics(req,db,t,load,policy){
 const url=new URL(req.url),today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}),from=url.searchParams.get('from')||today.slice(0,7)+'-01',to=url.searchParams.get('to')||today;
 if(!valid(from)||!valid(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)return new Response(JSON.stringify({error:'Periodo non valido (massimo 366 giorni)'}),{status:400,headers:{'content-type':'application/json'}});
 const [documents,receipts,bills,payments,jobs,operations,agenda,stock]=await Promise.all(['documents','receipts','supplier-bills','supplier-payments','jobs','operations','agenda','stock'].map(load));
 // All financial figures are calculated in cents; no client-supplied totals are used here.
 const q=(s,...a)=>db.prepare(s).bind(...a),costs=(await q('SELECT amount_cents,incurred_on FROM vs_job_costs WHERE tenant_id=?',t).all()).results,projects=(await q("SELECT id,CASE WHEN json_valid(model) THEN json_extract(model,'$.type') ELSE NULL END type FROM projects WHERE tenant_id=?",t).all()).results;
 const result=metrics({documents,receipts,bills,payments,jobs,costs,operations,agenda,stock,projects},from,to,today);
 if(policy?.version===2&&!policy.advancedAnalytics){for(const k of ['months','jobs','clients','operations','doneOps','blockedOps','obsoleteOps'])delete result[k]}
 return new Response(JSON.stringify(result),{headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
}
