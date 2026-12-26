import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker.js';
import {offerSnapshot,offerState} from '../offers.js';
import {ensure} from '../business.js';
import {crmReady} from '../crm.js';
import {financeReady} from '../finance.js';

// SQLite-backed D1 contract adapter. No network, credentials or production writes.
class D1 {
 constructor(){this.sqlite=new DatabaseSync(':memory:')}
 prepare(sql){const db=this;return new Statement(db,sql)}
 async batch(list){this.sqlite.exec('BEGIN');try{const results=list.map(s=>s.execute());this.sqlite.exec('COMMIT');return results}catch(e){this.sqlite.exec('ROLLBACK');throw e}}
}
class Statement{
 constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args}
 bind(...args){return new Statement(this.db,this.sql,args)}
 async first(){return this.db.sqlite.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:this.db.sqlite.prepare(this.sql).all(...this.args)}}
 async run(){return this.execute()}
 execute(){const s=this.db.sqlite.prepare(this.sql);if(/^\s*(SELECT|PRAGMA|WITH)\b/i.test(this.sql)||/\bRETURNING\b/i.test(this.sql)){const results=s.all(...this.args);return {results,meta:{changes:results.length}}}const r=s.run(...this.args);return {results:[],meta:{changes:Number(r.changes)}}}
}
const today=(offset=0)=>new Date(Date.now()+offset*86400000).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
const model=JSON.stringify({type:'glass_quote',quoteData:{title:'Vetrata',status:'bozza',notes:'Condizioni commerciali di prova',items:[{description:'Vetro su misura',system:'lastra',glass:'temperato',finish:'trasparente',width:1000,height:2000,thickness:10,qty:2,panels:1,priceSnapshot:{secret:'private-cost'},manual:500}]}});
const quote=JSON.stringify({net:1000,vat:220,total:1220,markup:123,goods:800});
async function fixture(){
 const db=new D1();db.sqlite.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
 db.sqlite.exec("INSERT OR IGNORE INTO plans(id,name,monthly,enabled,features) VALUES('enterprise','Enterprise',149,1,'{}'); INSERT INTO tenants(id,name,status,plan_id) VALUES('ta','Vetreria A','active','enterprise'),('tb','Vetreria B','active','enterprise'); INSERT INTO users(id,tenant_id,email,password_salt,password_hash,role) VALUES('ua','ta','a@example.test','s','h','tenant'),('ub','tb','b@example.test','s','h','tenant'); INSERT INTO clients(id,tenant_id,name) VALUES('ca','ta','Cliente A'),('cb','tb','Cliente B');");
 for(const [id,t,c] of [['qa','ta','ca'],['qb','tb','cb']])await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES(?,?,?,'Vetrata','bozza',?,?)").bind(id,t,c,model,quote).run();
 for(const [id,token] of [['ua','session-a'],['ub','session-b']])await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash(token),id,new Date(Date.now()+86400000).toISOString()).run();
 await ensure(db);await crmReady(db);await financeReady(db);
 const env={DB:db};
 const call=async(path,method='GET',body,token='session-a')=>{const headers={'content-type':'application/json'};if(token)headers.cookie='vs_session='+token;const res=await worker.fetch(new Request('https://vetrostudio.test'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:res.status,data:await res.json()}};
 const publish=(extras={},token='session-a')=>call('/api/business/offers','POST',{quote_id:'qa',expires_on:today(30),deposit:300,terms:'Acconto prima della produzione; saldo alla consegna.',...extras},token);
 const pub=(token,action,extra={})=>call('/api/public/offer','POST',{token,action,...extra},null);
 return {db,call,publish,pub,env};
}
test('offer lifecycle: hashed link, sanitized snapshot, tenant isolation, acceptance creates one job and wins CRM deal',async()=>{
 const {db,call,publish,pub}=await fixture();
 try{
  const deal=await call('/api/business/crm/deals','POST',{client_id:'ca',title:'Vetrata',stage:'trattativa',estimated_cents:100000,probability:70,quote_id:'qa'});assert.equal(deal.status,200,JSON.stringify(deal.data));
  const offer=await publish();assert.equal(offer.status,200,JSON.stringify(offer.data));const {id,token}=offer.data;
  assert.match(token,/^[a-f0-9]{64}$/);const saved=await db.prepare('SELECT * FROM vs_offers WHERE id=?').bind(id).first();assert.equal(saved.token_hash,await hash(token));assert.notEqual(saved.token_hash,token);
  const list=await call('/api/business/offers');assert.equal(list.status,200);assert.equal(list.data.items.length,1);assert.equal(list.data.items[0].state,'inviata');assert.equal(JSON.stringify(list.data).includes(token),false);
  assert.equal((await call('/api/business/offers/'+id,'GET',undefined,'session-b')).status,404);
  assert.equal((await publish({},'session-b')).status,400);
  const view=await pub(token,'view');assert.equal(view.status,200,JSON.stringify(view.data));assert.equal(view.data.snapshot.gross_cents,122000);assert.equal(view.data.snapshot.deposit_cents,30000);assert.equal(view.data.canRespond,true);assert.equal(JSON.stringify(view.data).includes('private-cost'),false);assert.equal(JSON.stringify(view.data).includes('markup'),false);
  assert.equal((await call('/api/business/jobs','POST',{quote_id:'qa'})).status,409);
  assert.equal((await pub(token,'accept',{name:'Cliente A',confirm:false})).status,400);
  const attempts=await Promise.all([pub(token,'accept',{name:'Cliente A',confirm:true}),pub(token,'accept',{name:'Cliente A',confirm:true})]);
  assert.equal(attempts.filter(a=>a.status===200).length,1,JSON.stringify(attempts));assert.equal(attempts.filter(a=>a.status===409).length,1);
  const job=await db.prepare('SELECT * FROM vs_jobs WHERE tenant_id=? AND quote_id=?').bind('ta','qa').first();assert.ok(job);assert.equal(job.gross_cents,122000);assert.equal(job.quote_revision,1);
  assert.equal((await db.prepare('SELECT stage FROM vs_crm_deals WHERE id=?').bind(deal.data.id).first()).stage,'vinta');
  assert.equal((await db.prepare('SELECT status FROM projects WHERE id=?').bind('qa').first()).status,'accettato');
  assert.equal((await pub(token,'view')).data.state,'accettata');
  const detail=await call('/api/business/jobs/'+job.id);assert.equal(detail.status,200);assert.equal(detail.data.offer.deposit_cents,30000);
  assert.equal((await call('/api/projects/qa','PATCH',{title:'Modifica non consentita',expected_revision:1})).status,409);
  const again=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(again.status,200);assert.equal(again.data.id,job.id);
  const duplicate=await call('/api/business/offers/duplicate','POST',{quote_id:'qa',title:'Variante'});assert.equal(duplicate.status,200);assert.notEqual(duplicate.data.id,'qa');assert.equal((await db.prepare('SELECT status FROM projects WHERE id=?').bind(duplicate.data.id).first()).status,'bozza');
  const exportResult=await call('/api/export');assert.equal(exportResult.status,200,JSON.stringify(exportResult.data));assert.equal(exportResult.data.data.vs_offers[0].id,id);assert.equal('token_hash' in exportResult.data.data.vs_offers[0],false);
 }finally{db.sqlite.close()}
});
test('revision changes, replacement, revocation, expiry and decline block stale acceptance',async()=>{
 const {db,call,publish,pub}=await fixture();
 try{
  assert.equal((await publish({deposit:2000})).status,400);
  const a=await publish();assert.equal(a.status,200,JSON.stringify(a.data));
  const update=await call('/api/projects/qa','PATCH',{title:'Revisione 2',expected_revision:1});assert.equal(update.status,200,JSON.stringify(update.data));assert.equal(update.data.revision,2);
  assert.equal((await call('/api/projects/qa','PATCH',{title:'Revisione obsoleta',expected_revision:1})).status,409);
  assert.equal((await pub(a.data.token,'view')).status,410);
  const revisions=await call('/api/business/offers/revisions/qa');assert.equal(revisions.status,200);assert.deepEqual(revisions.data.items.map(x=>x.revision),[2,1]);
  const b=await publish();assert.equal(b.status,200,JSON.stringify(b.data));assert.equal((await pub(a.data.token,'accept',{name:'A',confirm:true})).status,410);
  assert.equal((await call('/api/business/offers/'+b.data.id+'/revoke','POST',{})).status,200);
  assert.equal((await pub(b.data.token,'view')).status,410);
  const c=await publish();assert.equal(c.status,200);await db.prepare('UPDATE vs_offers SET expires_on=? WHERE id=?').bind(today(-1),c.data.id).run();const v=await pub(c.data.token,'view');assert.equal(v.data.state,'scaduta');assert.equal(v.data.canRespond,false);assert.equal((await pub(c.data.token,'accept',{name:'A',confirm:true})).status,409);
  const d=await publish();assert.equal(d.status,200);assert.equal((await pub(d.data.token,'decline',{name:'A',confirm:true,reason:'Non interessato'})).status,200);assert.equal((await pub(d.data.token,'accept',{name:'A',confirm:true})).status,409);assert.equal((await db.prepare('SELECT COUNT(*) n FROM vs_jobs').first()).n,0);
  assert.equal((await pub('f'.repeat(64),'view')).status,404);
 }finally{db.sqlite.close()}
});
test('public acceptance honors suspended accounts and both commercial plans',async()=>{
 const {db,call,publish,pub}=await fixture();
 try{const a=await publish();assert.equal(a.status,200);
 await db.prepare("UPDATE tenants SET status='paused' WHERE id='ta'").run();assert.equal((await pub(a.data.token,'view')).data.canRespond,false);assert.equal((await pub(a.data.token,'accept',{name:'A',confirm:true})).status,409);
 await db.prepare("UPDATE tenants SET status='active',plan_id='professional' WHERE id='ta'").run();assert.equal((await pub(a.data.token,'view')).data.canRespond,true);
 assert.equal((await call('/api/business/offers/duplicate','POST',{quote_id:'qa'})).status,200);
 await db.prepare("UPDATE tenants SET plan_id='enterprise' WHERE id='ta'").run();assert.equal((await call('/api/business/offers/'+a.data.id+'/revoke','POST',{})).status,200);
 const manual=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(manual.status,200,JSON.stringify(manual.data));assert.equal((await db.prepare('SELECT COUNT(*) n FROM vs_jobs').first()).n,1);
 }finally{db.sqlite.close()}
});
test('offer snapshot refuses inconsistent totals and deposits',()=>{
 const p={model,quote,revision:1,title:'Vetrata'};const c={name:'Cliente'},company={name:'Vetreria'};
 assert.throws(()=>offerSnapshot(p,c,company,'Termini',122001));
 assert.throws(()=>offerSnapshot({...p,quote:JSON.stringify({net:1000,vat:220,total:1230})},c,company,'Termini',0));
 assert.equal(offerState({status:'inviata',current_revision:2,revision:1,expires_on:today(20)},today()),'superata');
});

test('saved 3D project can be previewed, shared and converted to a linked production job',async()=>{const {db,call,publish,pub}=await fixture();try{await db.prepare("UPDATE tenants SET plan_id='professional' WHERE id='ta'").run();await db.prepare("UPDATE projects SET model=?,quote=? WHERE id='qa'").bind(JSON.stringify({type:'doccia',objects:[{id:'p1',kind:'glass',name:'Walk-in',w:900,h:2000,d:10}],glass:'clear',thickness:10}),JSON.stringify({net:500.01,tax:110.0022,total:610.0122,commercialPreview:'data:image/jpeg;base64,AAAA'})).run();const preview=await call('/api/business/offers/preview/qa');assert.equal(preview.status,200,JSON.stringify(preview.data));assert.equal(preview.data.snapshot.source,'progetto3d');assert.equal(preview.data.snapshot.gross_cents,61001);const a=await publish();assert.equal(a.status,200,JSON.stringify(a.data));assert.equal((await pub(a.data.token,'accept',{name:'Cliente A',confirm:true})).status,200);const j=await db.prepare("SELECT * FROM vs_jobs WHERE quote_id='qa'").first();assert.equal(j.project_id,'qa');assert.equal(j.status,'produzione');assert.equal((await call('/api/business/jobs/'+j.id,'PATCH',{status:'pronta'})).status,200);assert.equal((await call('/api/business/jobs/'+j.id,'PATCH',{status:'completata'})).status,200);}finally{db.sqlite.close()}});

test('fully paid job creates one registered invoice without a second cash movement',async()=>{const {db,call}=await fixture();try{const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200,JSON.stringify(j.data));const path='/api/business/job-payments/'+j.data.id;assert.equal((await call(path+'/invoice','POST',{})).status,409);for(const [request_id,amount] of [['payment-a',300],['payment-b',920]]){const r=await call(path,'POST',{request_id,amount,paid_on:today(),method:'bonifico'});assert.equal(r.status,200,JSON.stringify(r.data))}const invoice=await call(path+'/invoice','POST',{});assert.equal(invoice.status,200,JSON.stringify(invoice.data));const d=await call('/api/business/documents/'+invoice.data.id);assert.equal(d.data.item.status,'registrato');assert.equal(d.data.item.gross_cents,122000);assert.equal(d.data.receipts.reduce((a,p)=>a+p.amount_cents,0),122000);const again=await call(path+'/invoice','POST',{});assert.equal(again.data.id,invoice.data.id);assert.equal((await call(path)).data.paid_cents,122000);assert.equal((await call('/api/business/receipts')).data.items.reduce((a,p)=>a+p.amount_cents,0),122000);assert.equal((await call(path+'/invoice','POST',{},'session-b')).status,404)}finally{db.sqlite.close()}});

test('group payment validates customer, rolls back overpayment and is idempotent',async()=>{const {db,call}=await fixture();try{
 await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES('qa2','ta','ca','Secondo lavoro','bozza',?,?)").bind(model,quote).run();
 const a=await call('/api/business/jobs','POST',{quote_id:'qa'}),b=await call('/api/business/jobs','POST',{quote_id:'qa2'});assert.equal(a.status,200,JSON.stringify(a.data));assert.equal(b.status,200,JSON.stringify(b.data));
 const path='/api/business/job-payments/group',payload={request_id:crypto.randomUUID(),client_id:'ca',paid_on:today(),method:'bonifico',parts:[{job_id:a.data.id,amount:200},{job_id:b.data.id,amount:1300}]};
 assert.equal((await call(path,'POST',payload)).status,409);assert.equal((await call('/api/business/job-payments/'+a.data.id)).data.paid_cents,0);
 payload.parts[1].amount=300;const saved=await call(path,'POST',payload);assert.equal(saved.status,200,JSON.stringify(saved.data));assert.equal(saved.data.total_cents,50000);assert.equal((await call(path,'POST',payload)).data.existing,true);
 assert.equal((await call('/api/business/job-payments/'+a.data.id)).data.paid_cents,20000);assert.equal((await call('/api/business/job-payments/'+b.data.id)).data.paid_cents,30000);
 assert.equal((await call(path,'POST',payload,'session-b')).status,404);
 }finally{db.sqlite.close()}});

test('group offer accepts two independent jobs only once',async()=>{const {db,call,pub}=await fixture();try{
 await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES('qa2','ta','ca','Secondo lavoro','bozza',?,?)").bind(model,quote).run();
 const r=await call('/api/business/offers/group','POST',{client_id:'ca',project_ids:['qa','qa2'],expires_on:today(30),deposit:0});assert.equal(r.status,200,JSON.stringify(r.data));
 const v=await pub(r.data.token,'view');assert.equal(v.data.snapshot.groups.length,2);assert.equal(v.data.snapshot.gross_cents,244000);
 assert.equal((await pub(r.data.token,'accept',{name:'Cliente A',confirm:true})).status,200);assert.equal((await pub(r.data.token,'accept',{name:'Cliente A',confirm:true})).status,409);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM vs_jobs WHERE tenant_id='ta'").first()).n,2);
 }finally{db.sqlite.close()}});
test('group invoice links each paid job and does not duplicate cash',async()=>{const {db,call}=await fixture();try{
 await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES('qa2','ta','ca','Secondo lavoro','bozza',?,?)").bind(model,quote).run();
 const a=await call('/api/business/jobs','POST',{quote_id:'qa'}),b=await call('/api/business/jobs','POST',{quote_id:'qa2'});assert.equal(a.status,200);assert.equal(b.status,200);
 const ids=[a.data.id,b.data.id];for(const id of ids){const p=await call('/api/business/job-payments/'+id,'POST',{request_id:crypto.randomUUID(),amount:1220,paid_on:today(),method:'bonifico'});assert.equal(p.status,200,JSON.stringify(p.data))}
 const payload={client_id:'ca',job_ids:ids};const f=await call('/api/business/job-payments/group-invoice','POST',payload);assert.equal(f.status,200,JSON.stringify(f.data));const list=await call('/api/business/documents');const d=list.data.items.find(d=>d.id===f.data.id);assert.equal(d.gross_cents,244000);assert.equal(d.job_links.length,2);assert.equal(d.paid_cents,244000);
 assert.equal((await call('/api/business/job-payments/group-invoice','POST',payload)).status,409);assert.equal((await call('/api/business/job-payments/'+ids[1]+'/invoice','POST',{})).data.id,f.data.id);assert.equal((await call('/api/business/receipts')).data.items.reduce((a,p)=>a+p.amount_cents,0),244000);
 }finally{db.sqlite.close()}});

test('group invoice deducts paid advance and supports different VAT rates',async()=>{const {db,call}=await fixture();try{
 await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES('qa2','ta','ca','Secondo lavoro','bozza',?,?)").bind(model,JSON.stringify({net:1000,vat:100,total:1100})).run();
 const a=await call('/api/business/jobs','POST',{quote_id:'qa'}),b=await call('/api/business/jobs','POST',{quote_id:'qa2'});assert.equal(a.status,200);assert.equal(b.status,200);
 const ids=[a.data.id,b.data.id];
 await db.prepare("INSERT INTO vs_documents(id,tenant_id,job_id,client_id,kind,number,year,issued_on,description,net_cents,vat_cents,gross_cents,snapshot,status) VALUES('advance','ta',?,'ca','acconto',1,2026,?,'Acconto',10000,2200,12200,'{}','registrato')").bind(ids[0],today()).run();
 await db.prepare("INSERT INTO vs_receipts(id,tenant_id,document_id,amount_cents,paid_on,method,notes) VALUES('advance-cash','ta','advance',12200,?,'bonifico','')").bind(today()).run();
 for(const [id,amount] of [[ids[0],1098],[ids[1],1100]]){const p=await call('/api/business/job-payments/'+id,'POST',{request_id:crypto.randomUUID(),amount,paid_on:today(),method:'bonifico'});assert.equal(p.status,200,JSON.stringify(p.data))}
 const f=await call('/api/business/job-payments/group-invoice','POST',{client_id:'ca',job_ids:ids});assert.equal(f.status,200,JSON.stringify(f.data));const d=await call('/api/business/documents/'+f.data.id);assert.equal(d.data.item.gross_cents,219800);assert.equal(d.data.receipts.reduce((n,p)=>n+p.amount_cents,0),219800);assert.deepEqual(JSON.parse(d.data.item.snapshot).lines.map(l=>l.rate),[22,10]);
 assert.equal((await call('/api/business/receipts')).data.items.reduce((n,p)=>n+p.amount_cents,0),232000);
 }finally{db.sqlite.close()}});

test('fiscal preflight, XML archive and manual transmission preserve tenant isolation',async()=>{const {db,call}=await fixture();try{
 const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200);
 await call('/api/business/job-payments/'+j.data.id,'POST',{request_id:crypto.randomUUID(),amount:1220,paid_on:today(),method:'bonifico'});
 const inv=await call('/api/business/job-payments/'+j.data.id+'/invoice','POST',{});assert.equal(inv.status,200,JSON.stringify(inv.data));
 const path='/api/business/documents/'+inv.data.id;
 const missing=await call(path+'/fiscal-check');assert.equal(missing.status,200);assert.equal(missing.data.ready,false);
 const address={street:'Via Roma 1',zip:'88100',city:'Catanzaro',province:'CZ',country:'IT'};
 await db.prepare('INSERT INTO vs_fiscal_profiles(tenant_id,data) VALUES(?,?)').bind('ta',JSON.stringify({...address,name:'Vetreria A',vat:'12345678903',regime:'RF01'})).run();
 await db.prepare('INSERT INTO vs_client_tax(tenant_id,client_id,data) VALUES(?,?,?)').bind('ta','ca',JSON.stringify({...address,vat:'12345678903',sdi:'0000000'})).run();
 const check=await call(path+'/fiscal-check');assert.equal(check.status,200);assert.equal(check.data.ready,true,JSON.stringify(check.data));
 const xml=await call(path+'/xml','POST',{number:check.data.number,progressive:check.data.progressive,rate:check.data.rate});assert.equal(xml.status,200,JSON.stringify(xml.data));
 assert.equal((await call(path+'/transmissions')).data.state,'xml_generato');
 assert.equal((await call(path+'/xml','GET',undefined,'session-b')).status,404);
 const ev=await call(path+'/transmissions','POST',{state:'trasmessa',reference:'test-receipt',event_on:today()});assert.equal(ev.status,200,JSON.stringify(ev.data));
 assert.equal((await call(path+'/transmissions')).data.state,'trasmessa');
 assert.equal((await call(path+'/transmissions','POST',{state:'trasmessa',reference:'test-receipt',event_on:today()})).status,409);
 }finally{db.sqlite.close()}});

test('accepted quote material requests: optional stock, unknown code, no duplicate queue entries, tenant isolation',async()=>{const {db,call}=await fixture();try{
 const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200,JSON.stringify(j.data));
 const path='/api/business/stock/materials/'+j.data.id;
 const list=await call(path);assert.equal(list.status,200);assert.equal(list.data.items.length,1);const n=list.data.items[0];assert.equal(n.quantity,2);
 const order={source_key:n.key,action:'order',stock_id:null,qty:2,order_on:today()};
 assert.equal((await call(path,'POST',order)).status,200);
 assert.equal((await call(path,'POST',order)).status,200);
 const queue=await call('/api/business/purchases/requests');assert.equal(queue.status,200);assert.equal(queue.data.items.length,1);assert.equal(queue.data.items[0].sku,'');assert.equal(queue.data.items[0].qty,2);
 assert.equal((await call(path,'GET',undefined,'session-b')).status,404);
 assert.equal((await call('/api/business/purchases/requests','GET',undefined,'session-b')).data.items.length,0);
 const key=queue.data.items[0].id;assert.equal((await call('/api/business/purchases/requests/'+key,'PATCH',{status:'ordinato'})).status,200);
 assert.equal((await call(path,'POST',order)).status,409);
 }finally{db.sqlite.close()}});

test('mixed accepted quote: simple sheets appear in production and accessories in material needs',async()=>{const {db,call,publish,pub}=await fixture();try{
 const m=JSON.parse(model);m.quoteData.items.push({system:'materiale',description:'Maniglia inox',materialCode:'MAN-01',qty:3,unitPrice:25});
 await db.prepare('UPDATE projects SET model=? WHERE id=?').bind(JSON.stringify(m),'qa').run();
 const offer=await publish();assert.equal(offer.status,200,JSON.stringify(offer.data));
 assert.equal((await pub(offer.data.token,'accept',{name:'Cliente A',confirm:true})).status,200);
 const prod=await call('/api/business/production');assert.equal(prod.status,200,JSON.stringify(prod.data));
 const j=prod.data.items[0];assert.equal(j.panels.length,2);assert.equal(j.project_id,'qa');
 const approved=await call('/api/business/production/'+j.id+'/approve','POST',{revision:j.revision,project_id:j.project_id,panels:j.panels.map(p=>({id:p.id,operations:p.operations}))});assert.equal(approved.status,200,JSON.stringify(approved.data));
 const needs=await call('/api/business/stock/materials/'+j.id);assert.equal(needs.status,200);assert.equal(needs.data.items.find(n=>n.code==='MAN-01').quantity,3);
 }finally{db.sqlite.close()}});

test('warehouse quick movements: count correction, retry and reserved stock protection',async()=>{const {db,call}=await fixture();try{
 const s=await call('/api/business/stock','POST',{sku:'QR-TEST',name:'Maniglia test',kind:'ferramenta',unit_cost:5});assert.equal(s.status,200,JSON.stringify(s.data));
 const path='/api/business/stock/quick/'+s.data.id;
 const read=await call(path);assert.equal(read.status,200,JSON.stringify(read.data));assert.equal(read.data.item.on_hand,0);
 const load={action:'carico',quantity:10,reason:'Carico test',request_id:'qr-load-1',expected_on_hand:0,expected_reserved:0};
 assert.equal((await call(path,'POST',load)).status,200);
 assert.equal((await call(path,'POST',load)).status,200);
 assert.equal((await call(path)).data.item.on_hand,10);
 assert.equal((await call(path,'POST',{...load,request_id:'qr-load-2'})).status,409);
 const job=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(job.status,200);
 const reserve=await call('/api/business/stock/moves','POST',{stock_id:s.data.id,kind:'riserva',qty:4,job_id:job.data.id,request_id:'qr-reserve-1'});assert.equal(reserve.status,200,JSON.stringify(reserve.data));
 const count={action:'inventario',quantity:7,reason:'Conteggio inventario',request_id:'qr-count-1',expected_on_hand:10,expected_reserved:4};
 assert.equal((await call(path,'POST',{...count,quantity:3})).status,409);
 assert.equal((await call(path,'POST',count)).status,200);
 const after=await call(path);assert.equal(after.data.item.on_hand,7);assert.equal(after.data.item.reserved,4);
 assert.equal((await call(path,'GET',undefined,'session-b')).status,404);
 }finally{db.sqlite.close()}});

test('technical library, stock, quote catalogue and accepted material needs remain linked',async()=>{const {db,call,publish,pub}=await fixture();try{
 const code='TECH-'+ 'X'.repeat(70);
 const created=await call('/api/technical-accessories','POST',{code,name:'Cerniera test',price:35});assert.equal(created.status,200,JSON.stringify(created.data));
 const tech=created.data.id;
 const first=(await call('/api/business/stock')).data.items.find(s=>s.technical_id===tech);assert.ok(first);assert.equal(first.sku,code);assert.equal(first.sale_cents,3500);
 assert.equal((await call('/api/business/stock/article/'+first.id,'PATCH',{unit_cost:12,sale_price:42,min_qty:3})).status,200);
 const load={action:'carico',quantity:7,reason:'Test',request_id:'linked-tech-load',expected_on_hand:0,expected_reserved:0};
 assert.equal((await call('/api/business/stock/quick/'+first.id,'POST',load)).status,200);
 const renamed=await call('/api/technical-accessories/'+tech,'PATCH',{name:'Cerniera aggiornata',price:50});assert.equal(renamed.status,200,JSON.stringify(renamed.data));
 const list=(await call('/api/business/stock')).data.items.filter(s=>s.technical_id===tech);assert.equal(list.length,1);const s=list[0];assert.equal(s.id,first.id);assert.equal(s.name,'Cerniera aggiornata');assert.equal(s.on_hand,7);assert.equal(s.unit_cost_cents,1200);assert.equal(s.sale_cents,4200);
 const catalogue=(await call('/api/business/stock/quote-catalogue')).data.items.find(v=>v.id===s.id);assert.equal(catalogue.sku,code);assert.equal(catalogue.sale_cents,4200);assert.equal(catalogue.available,7);
 const m=JSON.parse(model);m.quoteData.items.push({system:'materiale',description:s.name,materialCode:code,qty:2,unitPrice:42});
 await db.prepare('UPDATE projects SET model=?,quote=? WHERE id=?').bind(JSON.stringify(m),JSON.stringify({net:1084,vat:238.48,total:1322.48}),'qa').run();
 const offer=await publish();assert.equal(offer.status,200,JSON.stringify(offer.data));const view=await pub(offer.data.token,'view');assert.equal(view.data.snapshot.items.find(v=>v.system==='materiale').code,code);
 assert.equal((await pub(offer.data.token,'accept',{name:'Cliente A',confirm:true})).status,200);
 const job=await db.prepare('SELECT id FROM vs_jobs WHERE tenant_id=? AND quote_id=?').bind('ta','qa').first();
 const needs=(await call('/api/business/stock/materials/'+job.id)).data.items;const need=needs.find(v=>v.code===code);assert.ok(need);assert.equal(need.suggested,s.id);assert.equal(need.quantity,2);
 assert.equal((await call('/api/business/stock/materials/'+job.id,'POST',{source_key:need.key,action:'reserve',stock_id:s.id,qty:2,confirmed:true})).status,200);
 const after=(await call('/api/business/stock/quick/'+s.id)).data.item;assert.equal(after.on_hand,7);assert.equal(after.reserved,2);
 assert.equal((await call('/api/technical-accessories/'+tech,'GET',undefined,'session-b')).status,404);
 assert.equal((await call('/api/business/stock/quote-catalogue','GET',undefined,'session-b')).data.items.some(v=>v.id===s.id),false);
 }finally{db.sqlite.close()}});

test('closed jobs reconcile agenda and reject new appointments; unrelated events remain intact',async()=>{const {db,call}=await fixture();try{
 const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200,JSON.stringify(j.data));
 const event={title:'Sopralluogo test',kind:'sopralluogo',starts_at:today(2)+'T09:00:00Z',ends_at:today(2)+'T10:00:00Z'};
 assert.equal((await call('/api/business/agenda','POST',{...event,job_id:j.data.id})).status,200);
 assert.equal((await call('/api/business/agenda','POST',{...event,title:'Montaggio test',kind:'montaggio',job_id:j.data.id})).status,200);
 assert.equal((await call('/api/business/agenda','POST',{...event,title:'Evento indipendente'})).status,200);
 assert.equal((await call('/api/business/jobs/'+j.data.id,'PATCH',{status:'annullata'})).status,200);
 const agenda=(await call('/api/business/agenda')).data.items;
 assert.equal(agenda.filter(a=>a.job_id===j.data.id&&a.status==='annullato').length,2);
 assert.equal(agenda.find(a=>a.title==='Evento indipendente').status,'programmato');
 assert.equal((await call('/api/business/agenda','POST',{...event,job_id:j.data.id})).status,409);
 }finally{db.sqlite.close()}});
test('stock consumption flows to job costs and analytics exactly once',async()=>{const {db,call}=await fixture();try{
 const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200);
 const s=await call('/api/business/stock','POST',{sku:'COST-LINK',name:'Materiale test',kind:'ferramenta',unit_cost:12});assert.equal(s.status,200);
 const move=(kind,qty,request_id,job_id)=>call('/api/business/stock/moves','POST',{stock_id:s.data.id,kind,qty,request_id,job_id});
 assert.equal((await move('carico',8,'cost-load')).status,200);
 assert.equal((await move('riserva',3,'cost-reserve',j.data.id)).status,200);
 assert.equal((await move('consumo',3,'cost-consume',j.data.id)).status,200);
 assert.equal((await move('consumo',3,'cost-consume',j.data.id)).status,200);
 const stock=(await call('/api/business/stock/quick/'+s.data.id)).data.item;assert.equal(stock.on_hand,5);assert.equal(stock.reserved,0);
 const jobs=(await call('/api/business/jobs')).data.items;assert.equal(jobs.find(v=>v.id===j.data.id).cost_cents,3600);
 const detail=await call('/api/business/jobs/'+j.data.id);assert.equal(detail.data.costs.length,1);assert.equal(detail.data.costs[0].amount_cents,3600);
 const stats=await call('/api/business/analytics?from='+today(-2)+'&to='+today(2));assert.equal(stats.status,200,JSON.stringify(stats.data));assert.equal(stats.data.direct,3600);assert.equal(stats.data.jobs.find(v=>v.id===j.data.id).cost,3600);
 }finally{db.sqlite.close()}});

test('purchase receipt, supplier bill and payment feed stock and analytics without double counting',async()=>{const {db,call}=await fixture();try{
 const s=await call('/api/business/stock','POST',{sku:'BUY-LINK',name:'Materiale acquisto',kind:'ferramenta',unit_cost:10});assert.equal(s.status,200);
 const f=await call('/api/business/suppliers','POST',{name:'Fornitore A'});assert.equal(f.status,200);
 const o=await call('/api/business/purchases','POST',{supplier_id:f.data.id,reference:'Ordine test'});assert.equal(o.status,200);
 const path='/api/business/purchases/'+o.data.id;
 assert.equal((await call(path+'/lines','POST',{stock_id:s.data.id,qty:5,unit_cost:10})).status,200);
 assert.equal((await call(path,'PATCH',{status:'ordinato'})).status,200);
 assert.equal((await call(path+'/receive','POST',{})).status,200);
 assert.equal((await call(path+'/receive','POST',{})).status,200);
 const stockPath='/api/business/stock/quick/'+s.data.id;
 assert.equal((await call(stockPath)).data.item.on_hand,5);
 const bill=await call('/api/business/supplier-bills','POST',{supplier_id:f.data.id,order_id:o.data.id,number:'TEST-1',issued_on:today(),net:50,vat:11});assert.equal(bill.status,200,JSON.stringify(bill.data));
 const payment='/api/business/supplier-bills/'+bill.data.id+'/payments';
 const p={amount:30,paid_on:today(),method:'bonifico',request_id:'supplier-link-payment'};
 assert.equal((await call(payment,'POST',p)).status,200);
 assert.equal((await call(payment,'POST',p)).status,200);
 assert.equal((await call(payment,'POST',{...p,amount:32,request_id:'supplier-link-overpay'})).status,409);
 assert.equal((await call(stockPath)).data.item.on_hand,5);
 const stats=await call('/api/business/analytics?from='+today(-2)+'&to='+today(2));assert.equal(stats.status,200,JSON.stringify(stats.data));assert.equal(stats.data.purchases,5000);assert.equal(stats.data.outgoing,3000);assert.equal(stats.data.payable,3100);assert.equal(stats.data.direct,0);
 assert.equal((await call(path,'GET',undefined,'session-b')).status,404);
 assert.equal((await call('/api/business/supplier-bills/'+bill.data.id,'GET',undefined,'session-b')).status,404);
 const load={stock_id:s.data.id,kind:'carico',qty:1,request_id:'conflicting-stock-retry'};
 assert.equal((await call('/api/business/stock/moves','POST',load)).status,200);
 assert.equal((await call('/api/business/stock/moves','POST',{...load,qty:2})).status,409);
 assert.equal((await call(stockPath)).data.item.on_hand,6);
 }finally{db.sqlite.close()}});
test('production approval, quality control, delivery scheduling and closure remain linked',async()=>{const {db,call}=await fixture();try{
 const j=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(j.status,200);
 const path='/api/business/production/'+j.data.id;
 const prod=()=>call('/api/business/production');
 let row=(await prod()).data.items.find(v=>v.id===j.data.id);
 assert.equal((await call(path+'/approve','POST',{revision:row.revision,project_id:row.project_id,panels:row.panels.map(p=>({id:p.id,operations:p.operations}))})).status,200);
 row=(await prod()).data.items.find(v=>v.id===j.data.id);
 const dispatch=(action,extra={})=>call(path+'/dispatch','POST',{action,revision:row.revision,...extra});
 assert.equal((await dispatch('ready')).status,409);
 const quality=row.operations.filter(o=>o.operation==='controllo').map(o=>o.id);
 const other=row.operations.filter(o=>o.operation!=='controllo').map(o=>o.id);
 const update=(ids,extra={})=>call(path+'/operations','PATCH',{revision:row.revision,ids,status:'completata',...extra});
 assert.equal((await update(quality,{quality_confirmed:true})).status,409);
 assert.equal((await update(other)).status,200);
 assert.equal((await update(quality,{quality_confirmed:true})).status,200);
 assert.equal((await dispatch('ready')).status,200);
 const slot={kind:'montaggio',starts_at:today(2)+'T09:00:00Z',ends_at:today(2)+'T10:00:00Z'};
 assert.equal((await dispatch('schedule',slot)).status,200);
 assert.equal((await dispatch('schedule',{...slot,starts_at:today(3)+'T09:00:00Z',ends_at:today(3)+'T10:00:00Z'})).status,200);
 let events=(await call('/api/business/agenda')).data.items.filter(a=>a.job_id===j.data.id);
 assert.equal(events.filter(a=>a.status==='programmato').length,1);assert.equal(events.filter(a=>a.status==='annullato').length,1);
 assert.equal((await dispatch('finish',{confirmed:true})).status,200);
 events=(await call('/api/business/agenda')).data.items.filter(a=>a.job_id===j.data.id);assert.equal(events.filter(a=>a.status==='completato').length,1);
 assert.equal((await call('/api/business/jobs/'+j.data.id)).data.item.status,'completata');
 }finally{db.sqlite.close()}});

test('production profiles: validated immutable scopes, tenant isolation and archival',async()=>{
 const {db,call}=await fixture();try{
  const path='/api/production-profiles',data={name:'Officina A 10 mm',material:'clear',thickness:10,profile:{version:1,reference:'Test interno',limits:{diameter:8,edge:16,maxWidth:2600,maxHeight:2200,maxDiameter:40,maxSlotLength:100},tolerances:{contour:.2,position:.3,diameter:.1,slotLength:.5}}};
  for(const bad of [{...data,thickness:'10'},{...data,name:' '},{...data,material:'fake'},{...data,profile:{...data.profile,limits:{edge:-1}}},{...data,profile:{...data.profile,limits:{},tolerances:null}},{...data,profile:{...data.profile,limits:{maxWidth:0}}},{...data,profile:{...data.profile,limits:{maxHeight:30001}}},{...data,profile:{...data.profile,limits:{diameter:50,maxDiameter:40}}},{...data,profile:{...data.profile,tolerances:{contour:-1}}},{...data,profile:{...data.profile,tolerances:{position:'0.3'}}},{...data,profile:{...data.profile,tolerances:[]}}])assert.equal((await call(path,'POST',bad)).status,400);
  const a=await call(path,'POST',data);assert.equal(a.status,200,JSON.stringify(a.data));const id=a.data.id;
  const list=await call(path);assert.equal(list.status,200);assert.equal(list.data.items.length,1);assert.deepEqual(list.data.items[0].profile.limits,{diameter:8,edge:16,holes:null,void:null,cutEdge:null,cuts:null,maxWidth:2600,maxHeight:2200,maxDiameter:40,maxSlotLength:100});assert.deepEqual(list.data.items[0].profile.tolerances,{contour:.2,position:.3,diameter:.1,slotLength:.5});
  assert.deepEqual((await call(path,'GET',undefined,'session-b')).data.items,[]);
  assert.equal((await call(path+'/'+id,'DELETE',undefined,'session-b')).status,404);
  assert.equal((await call(path+'/'+id,'PATCH',data)).status,404);
  assert.equal((await call(path+'/'+id,'DELETE')).status,200);
  assert.equal((await call(path+'/'+id,'DELETE')).status,404);
  assert.deepEqual((await call(path)).data.items,[]);
  assert.equal(JSON.parse((await db.prepare('SELECT profile FROM vs_production_profiles WHERE id=?').bind(id).first()).profile).limits.edge,16);
 }finally{db.sqlite.close()}
});

test('shared fittings require both sides in production and invalidate incomplete legacy plans',async()=>{
 const {db,call,publish,pub}=await fixture();try{
  const objects=['a','b'].map(id=>({id,kind:'glass',name:id,w:1000,h:1200,d:10}));
  objects.push({id:'hinge',kind:'accessory',attachTo:'a',technicalSpec:{holes:[{}],cutouts:[]},sharedMount:{panelId:'b',technicalSpec:{holes:[{},{}],cutouts:[[]]}}},{id:'child',kind:'accessory',attachTo:'hinge'});
  await db.prepare("UPDATE projects SET model=?,quote=? WHERE id='qa'").bind(JSON.stringify({type:'doccia',objects}),JSON.stringify({net:500,tax:110,total:610})).run();
  const offer=await publish();assert.equal(offer.status,200,JSON.stringify(offer.data));assert.equal((await pub(offer.data.token,'accept',{name:'Cliente A',confirm:true})).status,200);
  const production=()=>call('/api/business/production');
  const row=(await production()).data.items.find(j=>j.project_id==='qa');assert.ok(row);
  const a=row.panels.find(p=>p.id==='a'),b=row.panels.find(p=>p.id==='b');
  assert.equal(a.holes,1);assert.equal(a.cutouts,0);assert.equal(b.holes,2);assert.equal(b.cutouts,1);assert.ok(b.operations.includes('foratura'));assert.ok(b.operations.includes('scassi'));
  const path='/api/business/production/'+row.id,approve=panels=>call(path+'/approve','POST',{revision:row.revision,project_id:row.project_id,panels});
  assert.equal((await approve(row.panels.map(p=>({...p,operations:p.operations.filter(o=>o!=='scassi')})))).status,400);
  assert.equal((await approve(row.panels)).status,200);
  const technical=path+'/technical?revision='+row.revision;
  const payload=await call(technical);assert.equal(payload.status,200,JSON.stringify(payload.data));assert.equal(payload.data.project.id,'qa');assert.equal(payload.data.job.id,row.id);assert.ok(payload.data.approved_at);assert.ok(payload.data.project.model.objects.some(o=>o.id==='child'));
  assert.equal((await call(technical,'GET',undefined,'session-b')).status,404);
  const legacy=row.panels.map(p=>p.id==='b'?{...p,holes:0,cutouts:0,operations:p.operations.filter(o=>!['foratura','scassi'].includes(o))}:p);
  await db.prepare('UPDATE vs_production_plans SET panels=? WHERE job_id=?').bind(JSON.stringify(legacy),row.id).run();
  const invalid=(await production()).data.items.find(j=>j.id===row.id);assert.equal(invalid.approved,false);assert.equal(invalid.obsolete,true);assert.match(invalid.issue,/nuova revisione/);
  assert.equal((await call(technical)).status,409);assert.equal((await approve(row.panels)).status,409);
  assert.equal((await call(path+'/dispatch','POST',{action:'ready',revision:row.revision})).status,409);
 }finally{db.sqlite.close()}
});

// Mirror the machine-readable headers generated by Studio; the actual browser
// exporter is exercised by the UI smoke regression.
function archiveFixture(row,format,panelId=null,overrides={}){
 const refs=row.panels.map((p,i)=>({id:p.id,layer:'LASTRA_'+(i+1)})).filter(p=>panelId===null||p.id===panelId);
 const trace={projectId:row.project_id,jobId:row.id,revision:row.revision,panels:refs,...overrides};
 if(format==='html')return '<!doctype html><html><!--VetroStudio trace='+encodeURIComponent(JSON.stringify(trace))+'--><h1>Scheda</h1></html>';
 return ['0','SECTION','2','HEADER','0','ENDSEC','0','SECTION','2','ENTITIES',...['projectId','jobId','revision'].flatMap(k=>['999','VetroStudio '+k+'='+JSON.stringify(trace[k])]),...trace.panels.flatMap(p=>['999','VetroStudio layer='+p.layer+' panel_id='+JSON.stringify(p.id)]),'0','ENDSEC','0','EOF'].join('\n');
}
test('production archive stores exact immutable files, isolates tenants and labels obsolete revisions',async()=>{
 const {db,call,env}=await fixture(),stored=new Map();
 const raw=(path,method='GET',body,token='session-a')=>worker.fetch(new Request('https://vetrostudio.test'+path,{method,headers:{cookie:'vs_session='+token,'content-type':'application/octet-stream'},body}),env);
 try{
  const result=await call('/api/business/jobs','POST',{quote_id:'qa'});assert.equal(result.status,200);
  const job=result.data.id,path='/api/business/production/'+job,archive=path+'/archive';
  const row=(await call('/api/business/production')).data.items.find(j=>j.id===job);
  const url=archive+'?revision='+row.revision+'&project=qa&format=dxf&panel='+row.panels[0].id;
  const bytes=archiveFixture(row,'dxf',row.panels[0].id);
  assert.equal((await raw(url,'POST',bytes)).status,503);
  env.TECH_FILES={put:async(k,v)=>stored.set(k,Uint8Array.from(v)),delete:async k=>stored.delete(k),get:async k=>stored.has(k)?{arrayBuffer:async()=>stored.get(k).buffer}:null};
  assert.equal((await raw(url,'POST',bytes)).status,409);
  assert.equal((await call(path+'/approve','POST',{revision:row.revision,project_id:'qa',panels:row.panels})).status,200);
  assert.equal((await raw(url,'POST','not a DXF')).status,400);
  // Reproduce a document belonging to the wrong revision, job or glass panel.
  for(const [format,body] of [['dxf',archiveFixture(row,'dxf',row.panels[0].id,{revision:row.revision-1})],['dxf',archiveFixture(row,'dxf',row.panels[1].id)],['dxf',archiveFixture(row,'dxf',row.panels[0].id,{jobId:'other-job'})],['html',archiveFixture(row,'html',row.panels[0].id,{projectId:'other-project'})],['html','<!doctype html><html>missing trace</html>']]){
   const bad=await raw(url.replace('format=dxf','format='+format),'POST',body);assert.equal(bad.status,409,await bad.clone().text());
  }
  assert.equal(stored.size,0);

  assert.equal((await raw(url.replace('panel='+row.panels[0].id,'panel=missing'),'POST',bytes)).status,409);
  assert.equal((await raw(url,'POST',bytes,'session-b')).status,404);
  const first=await raw(url,'POST',bytes);assert.equal(first.status,201,await first.clone().text());const f=await first.json();
  assert.match(f.sha256,/^[a-f0-9]{64}$/);assert.equal(f.sha256,await hash(bytes));assert.equal(f.size_bytes,bytes.length);
  const second=await raw(url,'POST',bytes+'\n');assert.equal(second.status,201);const s=await second.json();assert.notEqual(s.id,f.id);assert.equal(stored.size,2);
  const html=url.replace('format=dxf','format=html');const printable=archiveFixture(row,'html',row.panels[0].id);const h=await raw(html,'POST',printable);assert.equal(h.status,201);const hf=await h.json();assert.match(hf.filename,/\.html$/);
  const dwg=url.replace('format=dxf','format=dwg');assert.equal((await raw(dwg,'POST','not DWG')).status,400);const w=await raw(dwg,'POST',new Uint8Array([65,67,49,48,50,55,0,255]));assert.equal(w.status,201);
  const list=await call(archive);assert.equal(list.data.items.length,4);assert.ok(list.data.items.every(r=>!r.obsolete));assert.equal(list.data.items.find(r=>r.id===f.id).panel_id,row.panels[0].id);
  assert.equal((await call(archive,'GET',undefined,'session-b')).status,404);assert.equal((await raw(archive+'/'+f.id,'GET',undefined,'session-b')).status,404);
  const download=await raw(archive+'/'+f.id);assert.equal(download.status,200);assert.equal(await download.text(),bytes);assert.match(download.headers.get('content-disposition'),/^attachment;/);assert.equal(download.headers.get('x-content-type-options'),'nosniff');
  const htmlDownload=await raw(archive+'/'+hf.id);assert.equal(htmlDownload.headers.get('content-type'),'application/octet-stream');assert.equal(await htmlDownload.text(),printable);
  await db.prepare("UPDATE projects SET revision=revision+1 WHERE id='qa'").run();
  assert.equal((await raw(url,'POST',bytes)).status,409);
  assert.ok((await call(archive)).data.items.every(r=>r.obsolete));
  const historical=await raw(archive+'/'+f.id);assert.match(historical.headers.get('content-disposition'),/SUPERATA-/);assert.equal(await historical.text(),bytes);
  stored.set('production-exports/ta/'+f.id,new Uint8Array([1,2,3]));assert.equal((await raw(archive+'/'+f.id)).status,409);
  assert.equal((await raw(archive+'/'+f.id,'DELETE')).status,405);
  const backup=await call('/api/export');assert.equal(backup.data.data.vs_production_exports.length,4);
 }finally{db.sqlite.close()}
});
test('archive upload cleans up storage if revision changes during write',async()=>{
 const {db,call,env}=await fixture();const stored=new Map();
 try{
  const j=(await call('/api/business/jobs','POST',{quote_id:'qa'})).data.id,path='/api/business/production/'+j;
  const row=(await call('/api/business/production')).data.items.find(r=>r.id===j);
  assert.equal((await call(path+'/approve','POST',{revision:row.revision,project_id:'qa',panels:row.panels})).status,200);
  env.TECH_FILES={put:async(k,v)=>{stored.set(k,v);await db.prepare("UPDATE projects SET revision=revision+1 WHERE id='qa'").run()},delete:async k=>stored.delete(k)};
  const r=await worker.fetch(new Request('https://vetrostudio.test'+path+'/archive?format=html&project=qa&revision='+row.revision,{method:'POST',headers:{cookie:'vs_session=session-a'},body:archiveFixture(row,'html')}),env);
  assert.equal(r.status,409);assert.equal(stored.size,0);assert.equal((await call(path+'/archive')).data.items.length,0);
 }finally{db.sqlite.close()}
});

test('production ZIP and historical backup preserve bytes, reject mixed revisions, and scope QR archives',async()=>{
 const {db,call,env}=await fixture(),stored=new Map();
 env.TECH_FILES={put:async(k,v)=>stored.set(k,Uint8Array.from(v)),delete:async k=>stored.delete(k),get:async k=>stored.has(k)?{arrayBuffer:async()=>stored.get(k).buffer}:null};
 const raw=(path,body,token='session-a',json=false)=>worker.fetch(new Request('https://vetrostudio.test'+path,{method:'POST',headers:{cookie:'vs_session='+token,'content-type':json?'application/json':'application/octet-stream'},body:json?JSON.stringify(body):body}),env);
 const unpack=async r=>{assert.equal(r.status,200,await r.clone().text());const b=Buffer.from(await r.arrayBuffer()),out={};let p=0;while(b.readUInt32LE(p)===0x04034b50){const size=b.readUInt32LE(p+18),n=b.readUInt16LE(p+26),name=b.subarray(p+30,p+30+n).toString();out[name]=b.subarray(p+30+n,p+30+n+size);p+=30+n+size}assert.equal(b.readUInt32LE(p),0x02014b50);return out};
 try{
  const j=(await call('/api/business/jobs','POST',{quote_id:'qa'})).data.id,path='/api/business/production/'+j;
  const row=(await call('/api/business/production')).data.items.find(r=>r.id===j),rev=row.revision;
  assert.equal((await call(path+'/approve','POST',{revision:rev,project_id:'qa',panels:row.panels})).status,200);
  const save=async(format,content,panel='')=>{const r=await raw(path+'/archive?project=qa&revision='+rev+'&format='+format+(panel?'&panel='+panel:''),content);assert.equal(r.status,201,await r.clone().text());return r.json()};
  const dxf=archiveFixture(row,'dxf'),html=archiveFixture(row,'html');
  const d=await save('dxf',dxf),h=await save('html',html),single=await save('dxf',archiveFixture(row,'dxf',row.panels[0].id),row.panels[0].id),other=await save('html',archiveFixture(row,'html',row.panels[1].id),row.panels[1].id);
  const packageBody={ids:[d.id,h.id],revision:rev,project_id:'qa'},bundle=()=>raw(path+'/package',packageBody,'session-a',true);
  const files=await unpack(await bundle());assert.equal(files['documenti/'+d.filename].toString(),dxf);assert.equal(files['documenti/'+h.filename].toString(),html);
  assert.ok(files['distinta-lastre.csv']);assert.ok(files['distinta-ferramenta.csv']);assert.match(files['distinta-lastre.csv'].toString(),/#lastra=/);
  const manifest=JSON.parse(files['manifest.json']);assert.equal(manifest.revision,rev);assert.equal(manifest.documents.find(r=>r.id===d.id).sha256,await hash(dxf));
  assert.equal((await raw(path+'/package',{...packageBody,ids:[single.id,h.id]},'session-a',true)).status,409);
  assert.equal((await raw(path+'/package',packageBody,'session-b',true)).status,404);
  // A legacy entry with a correct checksum but wrong references cannot enter a new production ZIP.
  const wrong=archiveFixture(row,'dxf',null,{revision:rev-1});
  stored.set('production-exports/ta/'+d.id,new TextEncoder().encode(wrong));
  await db.prepare('UPDATE vs_production_exports SET sha256=?,size_bytes=? WHERE id=?').bind(await hash(wrong),wrong.length,d.id).run();
  assert.equal((await bundle()).status,409);
  stored.set('production-exports/ta/'+d.id,new TextEncoder().encode(dxf));
  await db.prepare('UPDATE vs_production_exports SET sha256=?,size_bytes=? WHERE id=?').bind(await hash(dxf),dxf.length,d.id).run();

  const scoped=path+'/archive?panel='+row.panels[0].id+'&revision='+rev;
  const list=(await call(scoped)).data.items;assert.ok(list.some(r=>r.id===single.id));assert.ok(list.some(r=>r.id===d.id));assert.ok(!list.some(r=>r.id===other.id));
  const originalGet=env.TECH_FILES.get;let changed=false;env.TECH_FILES.get=async k=>{if(!changed){changed=true;await db.prepare("UPDATE projects SET revision=revision+1 WHERE id='qa'").run()}return originalGet(k)};
  assert.equal((await bundle()).status,409);env.TECH_FILES.get=originalGet;
  assert.equal((await bundle()).status,409);assert.equal((await call(scoped)).status,409);
  const backupRequest=ids=>worker.fetch(new Request('https://vetrostudio.test'+path+'/archive-backup?'+new URLSearchParams(ids.map(id=>['id',id])),{headers:{cookie:'vs_session=session-a'}}),env);
  const backup=await unpack(await backupRequest([d.id,single.id]));assert.ok(backup['documenti/'+d.id+'-'+d.filename]);assert.ok(backup['documenti/'+single.id+'-'+single.filename]);assert.match(JSON.parse(backup['manifest.json']).notice,/Copia storica/);
  stored.set('production-exports/ta/'+d.id,new Uint8Array([1]));
  assert.equal((await backupRequest([d.id])).status,409);
 }finally{db.sqlite.close()}
});

test('partial purchase deliveries: exact balances, atomic batches, replay, outstanding reorder and tenant isolation',async()=>{const {db,call}=await fixture();try{
 const api='/api/business/';
 const makeStock=async(sku,min_qty)=>{const r=await call(api+'stock','POST',{sku,name:sku,kind:'ferramenta',unit_cost:10,min_qty});assert.equal(r.status,200);return r.data.id};
 const a=await makeStock('PART-A',10),b=await makeStock('PART-B',0);
 const f=(await call(api+'suppliers','POST',{name:'Partial supplier'})).data.id;
 assert.equal((await call(api+'stock/supplier/'+a,'PATCH',{supplier_id:f,unit_cost:10})).status,200);
 const order=(await call(api+'purchases','POST',{supplier_id:f,reference:'Partial test'})).data.id,path=api+'purchases/'+order;
 for(const [stock_id,qty] of [[a,6],[b,3]])assert.equal((await call(path+'/lines','POST',{stock_id,qty,unit_cost:10})).status,200);
 const draft=(await call(path)).data.lines;const la=draft.find(l=>l.stock_id===a).id,lb=draft.find(l=>l.stock_id===b).id;
 const receive=(request_id,lines,token)=>call(path+'/receive','POST',{request_id,lines},token);
 const stock=async id=>(await call(api+'stock/quick/'+id)).data.item.on_hand;
 const reorder=async()=>(await call(api+'stock/reorder')).data.items.find(s=>s.id===a);
 assert.equal((await receive('draft',[{line_id:la,qty:1}])).status,409);
 assert.equal((await call(path,'PATCH',{status:'ordinato'})).status,200);
 assert.equal((await reorder()).incoming,6);assert.equal((await reorder()).suggested,4);
 const first=[{line_id:la,qty:2},{line_id:lb,qty:1}];
 assert.equal((await receive('delivery-1',first,'session-b')).status,404);
 assert.equal((await receive('invalid',[{line_id:la,qty:1},{line_id:lb,qty:4}])).status,409);
 assert.equal(await stock(a),0);assert.equal(await stock(b),0);
 assert.equal((await receive('delivery-1',first)).status,200);
 assert.equal((await receive('delivery-1',[...first].reverse())).data.already,true);
 assert.equal((await receive('delivery-1',[{line_id:la,qty:1}])).status,409);
 assert.equal(await stock(a),2);assert.equal(await stock(b),1);
 let detail=(await call(path)).data;
 assert.equal(detail.item.status,'ordinato');assert.equal(detail.lines.find(l=>l.id===la).received_qty,2);assert.equal(detail.receipts.length,2);
 const list=(await call(api+'purchases')).data.items.find(p=>p.id===order);assert.equal(list.ordered_qty,9);assert.equal(list.received_qty,3);
 assert.equal((await reorder()).incoming,4);assert.equal((await reorder()).suggested,4);
 const reorderOrder=await call(api+'stock/reorder','POST',{stock_id:a,qty:4,request_id:'reorder-partial'});assert.equal(reorderOrder.status,200,JSON.stringify(reorderOrder.data));
 assert.equal((await reorder()).draft,4);assert.equal((await reorder()).suggested,0);
 assert.equal((await call(path,'PATCH',{status:'annullato'})).status,409);
 assert.equal((await receive('duplicated-line',[{line_id:la,qty:1},{line_id:la,qty:1}])).status,400);
 assert.equal((await receive('zero',[{line_id:la,qty:0}])).status,400);
 // Try an overlapping concurrent pair. One transaction must roll back completely.
 const concurrent=await Promise.all([receive('delivery-2',[{line_id:la,qty:3},{line_id:lb,qty:1}]),receive('delivery-3',[{line_id:la,qty:3},{line_id:lb,qty:1}])]);
 assert.equal(concurrent.filter(x=>x.status===200).length,1,JSON.stringify(concurrent));assert.equal(concurrent.filter(x=>x.status===409).length,1);
 assert.equal(await stock(a),5);assert.equal(await stock(b),2);
 assert.equal((await call(path+'/receive','POST',{})).status,200);
 assert.equal((await call(path+'/receive','POST',{})).data.already,true);
 detail=(await call(path)).data;assert.equal(detail.item.status,'ricevuto');assert.equal(detail.lines.find(l=>l.id===la).received_qty,6);assert.equal(detail.receipts.length,6);
 assert.equal(await stock(a),6);assert.equal(await stock(b),3);
 assert.equal((await receive('delivery-1',first)).data.already,true);
 assert.equal((await receive('extra',[{line_id:lb,qty:1}])).status,409);
 const exportData=(await call('/api/export')).data.data;assert.equal(exportData.vs_purchase_receipts.length,6);
 for(const r of exportData.vs_purchase_receipts){const m=exportData.vs_stock_moves.find(m=>m.id===r.id);assert.equal(m.qty,r.qty);assert.equal(m.kind,'carico')}
 assert.equal((await call('/api/export','GET',undefined,'session-b')).data.data.vs_purchase_receipts.length,0);
 // Pre-upgrade orders already closed have no receipt rows; retain their original quantities.
 const legacy=(await call(api+'purchases','POST',{supplier_id:f,reference:'Legacy receipt'})).data.id;
 await call(api+'purchases/'+legacy+'/lines','POST',{stock_id:b,qty:4,unit_cost:10});
 await call(api+'stock/moves','POST',{stock_id:b,kind:'carico',qty:4,request_id:'legacy-before-upgrade'});
 db.sqlite.prepare("UPDATE vs_purchase_orders SET status='ricevuto' WHERE id=?").run(legacy);
 const old=(await call(api+'purchases/'+legacy)).data;assert.equal(old.lines[0].received_qty,4);assert.equal(old.receipts.length,0);
 assert.equal((await call(api+'purchases/'+legacy+'/receive','POST',{})).data.already,true);assert.equal(await stock(b),7);
 }finally{db.sqlite.close()}});

test('reserved sheet cut and remnant reuse conserve value, reject invalid/replayed cuts and update job contribution exactly once',async()=>{const {db,call}=await fixture();try{
 const api='/api/business/',job=(await call(api+'jobs','POST',{quote_id:'qa'})).data.id;
 const sheet=(await call(api+'stock','POST',{sku:'CUT-PARENT',name:'Lastra QA',kind:'lastra',material:'Temperato QA',width_mm:1000,height_mm:2000,thickness_mm:8,unit_cost:100})).data.id;
 const quick=async id=>(await call(api+'stock/quick/'+id)).data.item;
 const move=(id,kind,qty,request_id,job_id)=>call(api+'stock/moves','POST',{stock_id:id,kind,qty,request_id,job_id});
 const cut=(body,token)=>call(api+'stock/remnants','POST',body,token);
 const base={stock_id:sheet,job_id:job,request_id:'cut-qa-1',unit_cost:100,confirmed:true,remnants:[{sku:'CUT-R1',width_mm:400,height_mm:1000,x_mm:0,y_mm:0,location:'QA'},{sku:'CUT-R2',width_mm:600,height_mm:500,x_mm:400,y_mm:0,location:'QA'}]};
 assert.equal((await move(sheet,'carico',2,'cut-load')).status,200);
 assert.equal((await cut(base)).status,409);
 assert.equal((await move(sheet,'riserva',1,'cut-reserve',job)).status,200);
 assert.equal((await move(sheet,'riserva',1,'cut-reserve',job)).status,200);
 assert.equal((await quick(sheet)).reserved,1);
 assert.equal((await move(sheet,'scarico',2,'cut-block')).status,409);
 assert.equal((await cut(base,'session-b')).status,400);
 assert.equal((await cut({...base,confirmed:false})).status,400);
 assert.equal((await cut({...base,remnants:[null]})).status,400);
 assert.equal((await cut({...base,remnants:[base.remnants[0],{...base.remnants[1],x_mm:100}]})).status,400);
 assert.equal((await cut({...base,remnants:[{...base.remnants[0],x_mm:800}]})).status,400);
 assert.equal((await cut({...base,remnants:[base.remnants[0],{...base.remnants[1],sku:'cut-r1'}]})).status,400);
 // Duplicate SKU in the second row must roll back consumption and the first child.
 assert.equal((await cut({...base,remnants:[base.remnants[0],{...base.remnants[1],sku:'CUT-PARENT'}]})).status,409);
 assert.equal((await quick(sheet)).on_hand,2);assert.equal((await quick(sheet)).reserved,1);
 assert.equal((await call(api+'stock')).data.items.some(s=>s.sku==='CUT-R1'),false);
 const attempts=await Promise.all([cut(base),cut(base)]);
 assert.equal(attempts.every(r=>r.status===200),true,JSON.stringify(attempts));
 assert.equal(attempts.filter(r=>r.data.already).length,1);
 const result=attempts[0].data;assert.equal(result.recovery_cents,3500);assert.equal(result.cost_cents,6500);assert.deepEqual(attempts[1].data.ids,result.ids);
 assert.equal((await cut({...base,unit_cost:99})).status,409);
 assert.equal((await cut({...base,remnants:[{...base.remnants[0],width_mm:399},base.remnants[1]]})).status,409);
 assert.equal((await quick(sheet)).on_hand,1);assert.equal((await quick(sheet)).reserved,0);
 const [r1,r2]=result.ids;assert.equal((await quick(r1)).on_hand,1);assert.equal((await quick(r2)).on_hand,1);
 const article=(await call(api+'stock/article/'+sheet)).data;
 assert.equal(article.reservations.length,0);assert.equal((await call(api+'stock/reservations')).data.items.length,0);
 assert.equal((await call(api+'stock/article/'+r1)).data.reservations.length,0);
 assert.equal(article.cuts.length,1);assert.equal(article.cuts[0].remnants[0].sku,'CUT-R1');assert.equal(article.cuts[0].cost_cents,6500);
 const stock=(await call(api+'stock')).data.items;
 assert.equal(stock.find(s=>s.id===r1).unit_cost_cents,2000);assert.equal(stock.find(s=>s.id===r2).unit_cost_cents,1500);
 assert.equal(stock.find(s=>s.id===r1).parent_id,sheet);
 const fits=(await call(api+'stock/sheet-search','POST',{width_mm:350,height_mm:900,thickness_mm:8,material:'Temperato QA'})).data.items;
 assert.equal(fits[0].id,r1);
 assert.equal((await move(r1,'riserva',1,'reuse-reserve',job)).status,200);
 assert.equal((await move(r1,'consumo',1,'reuse-consume',job)).status,200);
 assert.equal((await move(r1,'consumo',1,'reuse-consume',job)).status,200);
 assert.equal((await quick(r1)).on_hand,0);assert.equal((await quick(r2)).on_hand,1);
 assert.equal((await call(api+'stock/reservations')).data.items.length,0);assert.equal((await call(api+'stock/article/'+r1)).data.reservations.length,0);
 const detail=(await call(api+'jobs/'+job)).data;assert.equal(detail.costs.length,2);assert.equal(detail.costs.reduce((n,c)=>n+c.amount_cents,0),8500);
 const stats=(await call(api+'analytics?from='+today(-2)+'&to='+today(2))).data;
 assert.equal(stats.direct,8500);assert.equal(stats.jobs.find(j=>j.id===job).margin,detail.item.net_cents-8500);
 const inv=(await call(api+'stock/statistics','POST',{from:today(-2),to:today(2)})).data;
 assert.equal(inv.consumed_cents,12000);assert.equal(inv.recovered_cents,3500);assert.equal(inv.consumed_cents-inv.recovered_cents,8500);
 const exportData=(await call('/api/export')).data.data;assert.equal(exportData.vs_stock_cuts.length,1);
 assert.equal((await call('/api/export','GET',undefined,'session-b')).data.data.vs_stock_cuts.length,0);
 }finally{db.sqlite.close()}});

test('3D offer snapshot uses the individual panel thickness, retaining legacy formats and totals',()=>{
 const panels=[{kind:'glass',name:'Walk-in',w:900,h:2050,d:8},{kind:'glass',name:'Legacy thickness',w:500,h:1000,thickness:6},{kind:'mirror',name:'Legacy t',w:500,h:1000,t:12},{kind:'glass',name:'Document default',w:500,h:1000}];
 const project={title:'QA 3D',revision:3,model:JSON.stringify({type:'doccia',glass:'clear',thickness:10,objects:panels}),quote:JSON.stringify({net:421.77,total:514.56})};
 const snap=offerSnapshot(project,{name:'QA'},{name:'QA'},'',0);
 assert.deepEqual(snap.items.map(i=>i.thickness),[8,6,12,10]);
 assert.equal(snap.gross_cents,51456);
 assert.equal(snap.items[0].width,900);assert.equal(snap.items[0].height,2050);
});

test('commercial tiers: initial prices, direct API access, shared records and tenant isolation',async()=>{
 const {db,call}=await fixture();
 try{
  const catalog=await db.prepare("SELECT id,monthly,yearly FROM plans WHERE id IN ('essential','professional-v2','enterprise-v2') ORDER BY monthly").all();
  assert.deepEqual(catalog.results.map(p=>[p.id,p.monthly,p.yearly]),[['essential',49,490],['professional-v2',99,990],['enterprise-v2',149,1490]]);
  await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES('pa','ta','ca','Progetto tecnico','bozza',?,?)").bind(JSON.stringify({type:'doccia',objects:[]}),quote).run();
  const select=async id=>db.prepare("UPDATE tenants SET plan_id=? WHERE id='ta'").bind(id).run();
  await select('essential');
  let r=await call('/api/me');assert.equal(r.data.capabilities.designer,false);assert.equal(r.data.capabilities.finance,true);
  for(const path of ['/api/clients','/api/business/jobs','/api/business/agenda','/api/business/documents','/api/business/stock','/api/business/analytics','/api/business/crm/clients/ca','/api/business/stock/quote-catalogue']){
   r=await call(path);assert.equal(r.status,200,path+': '+JSON.stringify(r.data));
  }
  assert.deepEqual((await call('/api/projects')).data.items.map(p=>p.id),['qa']);
  assert.equal((await call('/api/projects/pa')).status,403);
  assert.equal((await call('/api/projects/pa','PATCH',{title:'Bloccato'})).status,403);
  assert.equal((await call('/api/projects/pa','DELETE')).status,403);
  assert.equal((await call('/api/projects','POST',{title:'3D',model:{type:'doccia'}})).status,403);
  assert.equal((await call('/api/business/offers/preview/pa')).status,403);
  assert.equal((await call('/api/business/jobs','POST',{quote_id:'pa'})).status,403);
  assert.equal((await call('/api/business/offers','POST',{quote_id:'pa',expires_on:today(30),deposit:0})).status,403);
  assert.equal((await call('/api/business/analytics')).data.jobs,undefined);
  for(const path of ['/api/business/production','/api/business/operations','/api/production-profiles','/api/business/stock/reservations','/api/business/stock/cut-candidates','/api/technical-accessories','/api/backup/files'])assert.equal((await call(path)).status,403,path);
  const created=await call('/api/projects','POST',{title:'Nuovo preventivo',client_id:'ca',status:'bozza',model:JSON.parse(model),quote:JSON.parse(quote)});assert.equal(created.status,200,JSON.stringify(created.data));
  assert.equal((await call('/api/business/jobs','POST',{quote_id:'qa'})).status,200);
  assert.equal((await call('/api/projects/qb')).status,404);
  await select('professional-v2');
  assert.equal((await call('/api/me')).data.capabilities.cad,true);
  assert.equal((await call('/api/projects/pa')).status,200);
  assert.equal((await call('/api/business/production')).status,200);
  assert.equal((await call('/api/business/stock/reservations')).status,200);
  assert.equal((await call('/api/business/analytics')).data.jobs.length,1);
  for(const [path,method] of [['/api/export-dwg','POST'],['/api/technical-accessories','GET'],['/api/business/stock/cut-candidates','GET'],['/api/business/production/x/package','POST']])assert.equal((await call(path,method,method==='POST'?{}:undefined)).status,403,path);
  await select('enterprise-v2');assert.equal((await call('/api/me')).data.capabilities.technicalExport,true);
  assert.equal((await call('/api/technical-accessories')).status,200);
  assert.equal((await call('/api/business/stock/cut-candidates')).status,200);
  await select('professional');assert.equal((await call('/api/me')).data.capabilities.version,1);assert.equal((await call('/api/projects/pa')).status,200);
  assert.equal((await db.prepare("SELECT monthly FROM plans WHERE id='professional'").first()).monthly,49);
  assert.equal((await call('/api/me','GET',undefined,'session-b')).data.planId,'enterprise');
 }finally{db.sqlite.close()}
});

test('all three commercial plans support public offer acceptance, including cumulative offers',async()=>{
 for(const id of ['essential','professional-v2','enterprise-v2']){
  const {db,call,publish,pub}=await fixture();
  try{
   await db.prepare("UPDATE tenants SET plan_id=? WHERE id='ta'").bind(id).run();
   const a=await publish();assert.equal(a.status,200,id+': '+JSON.stringify(a.data));
   assert.equal((await pub(a.data.token,'view')).data.canRespond,true,id);
   const accepted=await pub(a.data.token,'accept',{name:'Cliente A',confirm:true});assert.equal(accepted.status,200,id+': '+JSON.stringify(accepted.data));
   for(const key of ['q2','q3'])await db.prepare("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES(?,'ta','ca','Vetrata','bozza',?,?)").bind(key,model,quote).run();
   const g=await call('/api/business/offers/group','POST',{project_ids:['q2','q3'],client_id:'ca',title:'Cumulativo',expires_on:today(30),deposit:0});
   assert.equal(g.status,200,id+': '+JSON.stringify(g.data));
   const b=await pub(g.data.token,'accept',{name:'Cliente A',confirm:true});assert.equal(b.status,200,id+': '+JSON.stringify(b.data));
  }finally{db.sqlite.close()}
 }
});

test('superadmin seeds offers safely on an existing database; plan changes take effect on existing sessions',async()=>{
 const {db,call}=await fixture();
 try{
  await db.prepare("DELETE FROM plans WHERE id IN ('essential','professional-v2','enterprise-v2')").run();
  await db.prepare("INSERT INTO users(id,email,password_salt,password_hash,role) VALUES('admin','admin@example.test','s','h','superadmin')").run();
  await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash('admin-session'),'admin',new Date(Date.now()+86400000).toISOString()).run();
  const a=(p,m='GET',b)=>call(p,m,b,'admin-session');
  const plans=await a('/api/plans');assert.equal(plans.status,200);assert.equal(plans.data.items.filter(p=>p.commercial).length,3);
  assert.equal((await a('/api/plans')).data.items.length,5);
  assert.equal((await a('/api/tenants/ta','PATCH',{name:'Vetreria invariata'})).status,200);
  assert.equal((await call('/api/me')).data.planId,'enterprise');
  assert.equal((await a('/api/tenants/ta','PATCH',{plan_id:'bogus'})).status,400);
  assert.equal((await call('/api/tenants/ta','PATCH',{plan_id:'enterprise-v2'})).status,403);
  assert.equal((await a('/api/tenants/ta','PATCH',{plan_id:'essential'})).status,200);
  assert.equal((await call('/api/me')).data.planId,'essential');
  assert.equal((await call('/api/business/production')).status,403);
  assert.equal((await a('/api/tenants/ta','PATCH',{plan_id:'professional-v2'})).status,200);
  assert.equal((await call('/api/business/production')).status,200);
  assert.equal((await call('/api/me','GET',undefined,'session-b')).data.planId,'enterprise');
  assert.equal((await db.prepare("SELECT yearly FROM plans WHERE id='enterprise'").first()).yearly,1788);
  const request=await call('/api/signup-request','POST',{company:'Vetreria nuova',email:'new@example.test',plan_id:'professional-v2'},null);
  assert.equal(request.status,200);assert.match((await a('/api/signup-requests')).data.items[0].note,/Professional/);
 }finally{db.sqlite.close()}
});

async function accessAdmin(db,call){
 await db.prepare("INSERT INTO users(id,email,password_salt,password_hash,role) VALUES('admin','admin@example.test','s','h','superadmin')").run();
 await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash('admin-session'),'admin',new Date(Date.now()+86400000).toISOString()).run();
 return (p,m='GET',b)=>call(p,m,b,'admin-session');
}
test('commercial requests: legacy proxy demo, dedicated intent, deduplication, safe transitions and throttling',async()=>{
 const {db,call,env}=await fixture();
 try{
  const a=await accessAdmin(db,call);
  // Existing deployments must initialize new tables without touching old rows.
  db.sqlite.exec("DROP TABLE vs_signup_details; DROP TABLE vs_signup_rate; DROP INDEX vs_signup_email_status");
  await db.prepare("INSERT INTO signup_requests(id,company,email,note) VALUES('legacy-demo','Storica','legacy@example.test','Piano richiesto: Essential · [SITO WEB] DEMO COMMERCIALE (solo contatto, non attivare) · Periodicità indicativa: annuale · Test')").run();
  await db.prepare("INSERT INTO vs_signup_intents(request_id,mode,requested_plan) VALUES('legacy-demo','paid','essential')").run();
  const before=await a('/api/signup-requests');assert.equal(before.data.items[0].mode,'demo');assert.equal(before.data.items[0].billing_interval,'year');
  const submit=(b)=>call('/api/signup-request','POST',b,null),base={company:'Vetreria QA',email:'qa-commercial@example.test',plan_id:'professional-v2'};
  const proxyDemo={...base,mode:'paid',note:'[SITO WEB] DEMO COMMERCIALE (solo contatto, non attivare) · Periodicità indicativa: annuale · Dimostrazione'};
  assert.equal((await submit(proxyDemo)).status,200);
  const duplicate=await Promise.all([submit({...proxyDemo,email:base.email.toUpperCase(),company:'Duplicata'}),submit({...proxyDemo,plan_id:'essential'})]);assert.ok(duplicate.every(x=>x.status===200));assert.deepEqual(duplicate[0].data,duplicate[1].data);
  assert.equal((await submit({...base,mode:'trial',note:'[SITO WEB] PROVA GRATUITA · Periodicità indicativa: mensile ·'})).status,200);
  assert.equal((await submit({...base,mode:'paid',billing_interval:'year',source:'web'})).status,200);
  assert.equal((await submit({...base,mode:'demo',email:'native@example.test'})).status,200);
  const list=(await a('/api/signup-requests')).data.items;
  const same=list.filter(r=>r.email===base.email);assert.equal(same.length,3);assert.deepEqual(same.map(r=>r.mode).sort(),['demo','paid','trial']);
  const demo=same.find(r=>r.mode==='demo'),paid=same.find(r=>r.mode==='paid'),trial=same.find(r=>r.mode==='trial');
  assert.equal(demo.company,base.company);assert.equal(demo.requested_plan,'professional-v2');assert.equal(demo.source,'web');assert.equal(demo.billing_interval,'year');assert.equal(trial.billing_interval,'month');assert.equal(paid.billing_interval,'year');
  const activation={mode:'trial',plan_id:'professional-v2',name:'QA',email:base.email,password:'Strong-test-1234'};
  assert.equal((await a('/api/tenants','POST',{...activation,request_id:demo.id})).status,409);
  assert.equal((await a('/api/tenants','POST',{...activation,request_id:paid.id})).status,409);
  assert.equal((await call('/api/signup-requests')).status,403);
  assert.equal((await call('/api/signup-requests/'+demo.id,'PATCH',{status:'closed'})).status,403);
  assert.equal((await a('/api/signup-requests/'+demo.id,'PATCH',{status:'reviewed'})).status,200);
  assert.equal((await a('/api/signup-requests/'+demo.id,'PATCH',{status:'closed'})).status,200);
  assert.equal((await a('/api/signup-requests/'+demo.id,'PATCH',{status:'pending'})).status,409);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM audit WHERE action='signup.status_changed'").first()).n,2);
  assert.equal((await a('/api/tenants','POST',{...activation,request_id:trial.id})).status,200);
  const after=(await a('/api/signup-requests')).data.items;
  assert.equal(after.find(r=>r.id===trial.id).status,'activated');
  assert.equal(after.find(r=>r.id===demo.id).status,'closed');
  assert.equal(after.find(r=>r.id===paid.id).status,'pending');
  assert.equal((await submit({...base,mode:'trial'})).status,200);
  assert.equal((await a('/api/signup-requests')).data.items.filter(r=>r.email===base.email&&r.mode==='trial').length,1);
  assert.equal((await submit({...base,mode:'demo',website:'spam'})).status,400);
  assert.equal((await submit({...base,mode:'unknown'})).status,400);
  assert.equal((await submit({...base,company:{text:'invalid'}})).status,400);
  assert.equal((await submit({...base,note:'x'.repeat(6500)})).status,413);
  const request=(headers,body)=>worker.fetch(new Request('https://vetrostudio.test/api/signup-request',{method:'POST',headers,body}),env);
  assert.equal((await request({'content-type':'text/plain'},'{}')).status,415);
  assert.equal((await request({'content-type':'application/json','origin':'https://foreign.example'},JSON.stringify(base))).status,403);
  assert.equal((await request({'content-type':'application/json','origin':'null'},JSON.stringify(base))).status,403);
  assert.equal((await request({'content-type':'application/json','origin':'http://vetrostudio.test'},JSON.stringify(base))).status,403);
  const spam={...base,email:'rate@example.test',mode:'demo'};for(let i=0;i<8;i++)assert.equal((await submit(spam)).status,200);
  assert.equal((await submit(spam)).status,429);
  assert.equal((await a('/api/signup-requests')).data.items.filter(r=>r.email===spam.email).length,1);
  const slot=Math.floor(Date.now()/600000),ip='192.0.2.42',ipBucket='ip:'+await hash('signup-ip:'+ip)+':'+slot;
  await db.prepare('INSERT INTO vs_signup_rate(bucket,attempts,expires_at) VALUES(?,?,?)').bind(ipBucket,60,(slot+1)*600).run();
  assert.equal((await request({'content-type':'application/json','cf-connecting-ip':ip},JSON.stringify({...base,email:'ip-limit@example.test'}))).status,429);
  await db.prepare('UPDATE vs_signup_rate SET attempts=300 WHERE bucket=?').bind('global:'+slot).run();
  assert.equal((await submit({...base,email:'global-limit@example.test'})).status,429);
  const rows=(await db.prepare('SELECT bucket FROM vs_signup_rate').all()).results;assert.ok(rows.every(r=>!r.bucket.includes('@')&&!r.bucket.includes(ip)));
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM tenants WHERE id IN ('ta','tb') AND status='active'").first()).n,2);
 }finally{db.sqlite.close()}
});

test('trial signup, manual activation, exact expiry, read-only and conversion preserve tenant history',async()=>{
 const {db,call,env}=await fixture();
 try{
  const a=await accessAdmin(db,call),email='trial@example.test',password='Trial-strong-1234';
  assert.equal((await call('/api/signup-request','POST',{company:'Vetreria prova',email,mode:'trial',plan_id:'professional-v2'},null)).status,200);
  const request=(await a('/api/signup-requests')).data.items[0];assert.equal(request.mode,'trial');assert.equal(request.requested_plan,'professional-v2');
  const body={mode:'trial',plan_id:'professional-v2',name:'Vetreria prova',email,password,request_id:request.id,ends_at:'2099-12-31'};
  const created=await a('/api/tenants','POST',body);assert.equal(created.status,200,JSON.stringify(created.data));
  const id=created.data.id,trial=await db.prepare('SELECT * FROM vs_access_trials WHERE tenant_id=?').bind(id).first();
  assert.equal(Date.parse(trial.ends_at)-Date.parse(trial.started_at),14*86400000);
  assert.equal((await a('/api/tenants','POST',body)).status,409);
  assert.equal((await a('/api/signup-requests/'+request.id,'PATCH',{status:'rejected'})).status,409);
  assert.equal((await a('/api/signup-requests')).data.items[0].status,'activated');
  const login=await worker.fetch(new Request('https://vetrostudio.test/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})}),env);
  assert.equal(login.status,200);const token=login.headers.get('set-cookie').match(/vs_session=([^;]+)/)[1],tenant=(p,m='GET',b)=>call(p,m,b,token);
  let me=(await tenant('/api/me')).data;assert.equal(me.planId,'trial-enterprise');assert.equal(me.capabilities.technicalExport,true);assert.equal(me.readOnly,false);assert.equal(me.trial.remainingDays,14);
  assert.equal((await tenant('/api/clients','POST',{name:'Cliente prova'})).status,200);
  assert.equal((await a('/api/tenants/'+id,'PATCH',{ends_at:'2099-12-31'})).status,200);
  assert.equal((await db.prepare('SELECT ends_at FROM tenants WHERE id=?').bind(id).first()).ends_at,trial.ends_at);
  const expired=new Date(Date.now()-1000).toISOString();await db.prepare('UPDATE tenants SET ends_at=? WHERE id=?').bind(expired,id).run();
  me=(await tenant('/api/me')).data;assert.equal(me.readOnly,true);assert.equal(me.trial.expired,true);assert.equal(me.trial.remainingDays,0);
  assert.equal((await tenant('/api/clients')).data.items.length,1);assert.equal((await tenant('/api/clients','POST',{name:'No'})).status,403);
  assert.equal((await a('/api/tenants/'+id,'PATCH',{plan_id:'professional-v2',ends_at:today(30)})).status,200);
  me=(await tenant('/api/me')).data;assert.equal(me.planId,'professional-v2');assert.equal(me.readOnly,false);assert.equal(me.trial,null);
  assert.equal((await tenant('/api/clients')).data.items.length,1);
  const history=await a('/api/tenants/'+id+'/history');assert.equal(history.status,200,JSON.stringify(history.data));assert.equal(history.data.trial.converted_plan,'professional-v2');assert.equal(history.data.counts.clients,1);
  assert.equal((await a('/api/tenants/'+id,'PATCH',{plan_id:'trial-enterprise'})).status,400);
 }finally{db.sqlite.close()}
});
test('revocation completely invalidates owner and staff access but retains company data and public links cannot respond',async()=>{
 const {db,call,publish,pub,env}=await fixture();
 try{
  const a=await accessAdmin(db,call),offer=await publish();assert.equal(offer.status,200);
  await db.prepare("INSERT INTO users(id,tenant_id,email,password_salt,password_hash,role) VALUES('employee','ta','staff@example.test','staff-salt','staff-hash','tenant')").run();
  await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash('staff-session'),'employee',new Date(Date.now()+86400000).toISOString()).run();
  assert.equal((await call('/api/tenants/ta/revoke-access','POST',{confirm:'ta'})).status,403);
  assert.equal((await a('/api/tenants/ta/revoke-access','POST',{})).status,400);
  const r=await a('/api/tenants/ta/revoke-access','POST',{confirm:'ta'});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.revokedUsers,2);assert.equal(r.data.revokedSessions,2);
  assert.equal((await call('/api/me')).status,401);assert.equal((await call('/api/me','GET',undefined,'staff-session')).status,401);assert.equal((await call('/api/me','GET',undefined,'session-b')).status,200);
  const users=(await db.prepare("SELECT active,password_salt,password_hash FROM users WHERE tenant_id='ta'").all()).results;assert.ok(users.every(u=>u.active===0&&!u.password_salt&&!u.password_hash));
  assert.equal((await pub(offer.data.token,'view')).status,404);
  assert.equal((await a('/api/tenants/ta','PATCH',{status:'active'})).status,409);
  assert.equal((await a('/api/tenants/ta/revoke-access','POST',{confirm:'ta'})).data.alreadyRevoked,true);
  const h=await a('/api/tenants/ta/history');assert.equal(h.status,200,JSON.stringify(h.data));assert.equal(h.data.counts.projects,1);assert.equal(h.data.counts.clients,1);assert.equal(h.data.counts.users,2);assert.equal(h.data.events.filter(e=>e.action==='tenant.access_revoked').length,1);
  assert.equal((await a('/api/tenants')).data.items.find(t=>t.id==='ta').status,'revoked');
  assert.equal((await a('/api/tenants','POST',{name:'Duplicato',email:'a@example.test',password:'Test-password-123',plan_id:'essential'})).status,409);
  const login=await worker.fetch(new Request('https://vetrostudio.test/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'a@example.test',password:'anything'})}),env);assert.equal(login.status,401);
  assert.throws(()=>db.sqlite.exec("UPDATE users SET active=1 WHERE id='ua'"),/Accessi revocati/);
 }finally{db.sqlite.close()}
});
test('trial public offer cannot be accepted at exact expiry, even within the same calendar day',async()=>{
 const {db,publish,pub}=await fixture();
 try{
  await db.prepare("UPDATE tenants SET plan_id='trial-enterprise',ends_at=? WHERE id='ta'").bind(new Date(Date.now()+60000).toISOString()).run();
  const r=await publish();assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await pub(r.data.token,'view')).data.canRespond,true);
  await db.prepare("UPDATE tenants SET ends_at=? WHERE id='ta'").bind(new Date(Date.now()-1000).toISOString()).run();
  assert.equal((await pub(r.data.token,'view')).data.canRespond,false);
  assert.equal((await pub(r.data.token,'accept',{name:'Cliente A',confirm:true})).status,409);
 }finally{db.sqlite.close()}
});

test('Stripe Sandbox: six mapped prices, isolated test tenant, signed paid webhook and lifecycle',async()=>{
 const {db,call,env}=await fixture(),originalFetch=globalThis.fetch;
 const {stripeChoices}=await import('../stripe-sandbox.js');
 const fakeKey='sk_test_fakeFixture',secret='whsec_fakeFixture';
 const priceObject=c=>({id:c.price,livemode:false,active:true,currency:'eur',unit_amount:c.amount,type:'recurring',recurring:{interval:c.interval,interval_count:1,usage_type:'licensed'},tax_behavior:'exclusive',product:'prod_'+c.plan.replace(/-/g,'_')});
 const mapping=stripeChoices.find(c=>c.plan==='essential'&&c.interval==='month');
 let session=null,subscription=null,createCount=0,invalidPrice=false,portalCalls=0,configCalls=0,checkoutReject=false,checkoutKeys=[];
 globalThis.fetch=async (input,opts={})=>{
  const url=new URL(input);assert.equal(url.hostname,'api.stripe.com');assert.equal(opts.headers.Authorization,'Bearer '+fakeKey);const p=url.pathname;
  if(p.startsWith('/v1/prices/')){const c=stripeChoices.find(c=>c.price===p.split('/').pop());assert.ok(c);const data=priceObject(c);if(invalidPrice&&c===mapping)data.unit_amount++;return Response.json(data)}
  if(p==='/v1/checkout/sessions'){createCount++;const body=new URLSearchParams(opts.body);assert.equal(body.get('mode'),'subscription');assert.equal(body.get('line_items[0][price]'),mapping.price);assert.equal(body.get('payment_method_types[0]'),'card');assert.equal(body.get('managed_payments[enabled]'),'false');assert.match(opts.headers['Idempotency-Key'],/^vs-sandbox-v2-/);checkoutKeys.push(opts.headers['Idempotency-Key']);if(checkoutReject)return Response.json({error:{type:'invalid_request_error',code:'parameter_invalid',param:'payment_method_types',message:'private payload not exposed'}},{status:400,headers:{'request-id':'req_fixture_bad'}});session={id:createCount>2?'cs_test_fixture_second':'cs_test_fixture',livemode:false,mode:'subscription',status:'open',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',client_reference_id:body.get('client_reference_id'),metadata:{vs_sandbox_key:body.get('metadata[vs_sandbox_key]'),vs_tenant:body.get('metadata[vs_tenant]')},subscription:null,customer:null};return Response.json(session)}
  if(p==='/v1/checkout/sessions/cs_test_fixture'||p==='/v1/checkout/sessions/cs_test_fixture_second')return Response.json(session);
  if(p==='/v1/subscriptions/sub_fixture'||p==='/v1/subscriptions/sub_fixture_second')return Response.json(subscription);
  if(p==='/v1/billing_portal/configurations'){configCalls++;const body=new URLSearchParams(opts.body);assert.equal(body.get('features[subscription_update][proration_behavior]'),'always_invoice');assert.equal(body.get('features[subscription_cancel][mode]'),'at_period_end');assert.equal([...body.keys()].filter(k=>k.includes('[prices]')).length,6);return Response.json({id:'bpc_fixture',livemode:false,active:true})}
  if(p==='/v1/billing_portal/sessions'){portalCalls++;assert.equal(new URLSearchParams(opts.body).get('customer'),'cus_fixture');assert.equal(new URLSearchParams(opts.body).get('configuration'),'bpc_fixture');return Response.json({url:'https://billing.stripe.com/p/session/test_fixture',livemode:false})}
  throw Error('Unexpected mocked Stripe call: '+p);
 };
 try{
  const a=await accessAdmin(db,call);
  assert.equal((await a('/api/billing/admin')).data.configured,false);
  assert.equal((await call('/api/billing/status')).status,403);
  assert.equal((await a('/api/billing/verify','POST',{})).status,503);
  env.STRIPE_TEST_SECRET_KEY='sk_live_fakeFixture';env.STRIPE_TEST_WEBHOOK_SECRET=secret;
  assert.equal((await a('/api/billing/admin')).data.configured,false);
  env.STRIPE_TEST_SECRET_KEY=fakeKey;
  assert.equal((await a('/api/billing/verify','POST',{})).data.ok,true);
  invalidPrice=true;const bad=await a('/api/billing/verify','POST',{});assert.equal(bad.data.ok,false);assert.equal(bad.data.items.filter(x=>!x.ok).length,1);invalidPrice=false;
  assert.equal((await a('/api/tenants','POST',{mode:'paid',sandbox:true,plan_id:'essential',name:'QA',email:'qa@example.test',password:'Test-password-123'})).status,400);
  const created=await a('/api/tenants','POST',{mode:'trial',sandbox:true,plan_id:'essential',name:'QA',email:'qa@example.test',password:'Test-password-123'});assert.equal(created.status,200,JSON.stringify(created.data));
  const id=created.data.id,user=await db.prepare("SELECT id FROM users WHERE tenant_id=?").bind(id).first();
  await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash('sandbox-session'),user.id,new Date(Date.now()+86400000).toISOString()).run();
  const t=(p,m='GET',b)=>call(p,m,b,'sandbox-session');
  assert.equal((await t('/api/me')).data.billingSandbox,true);assert.equal((await call('/api/me')).data.billingSandbox,false);
  assert.equal((await t('/api/me')).data.planId,'trial-enterprise');
  assert.equal((await t('/api/billing/admin')).status,403);
  assert.equal((await t('/api/billing/checkout','POST',{plan:'essential',interval:'week'})).status,400);
  invalidPrice=true;assert.equal((await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'})).status,502);invalidPrice=false;
  assert.equal(createCount,0);
  // A legacy attempt failed before the new request format was deployed.
  await db.prepare("UPDATE vs_stripe_sandbox SET checkout_key='old-cached-error',checkout_status='creating',price_id=? WHERE tenant_id=?").bind(mapping.price,id).run();
  checkoutReject=true;const rejected=await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'});assert.equal(rejected.status,502);assert.match(rejected.data.error,/req_fixture_bad/);assert.doesNotMatch(rejected.data.error,/private payload/);assert.equal(checkoutKeys[0],'vs-sandbox-v2-old-cached-error');assert.equal((await t('/api/billing/status')).data.checkout_status,'none');checkoutReject=false;
  const checkout=await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'});assert.equal(checkout.status,200,JSON.stringify(checkout.data));assert.match(checkout.data.url,/checkout.stripe.com/);
  assert.equal((await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'})).status,200);assert.equal(createCount,2);assert.notEqual(checkoutKeys[0],checkoutKeys[1]);
  assert.equal((await t('/api/billing/checkout','POST',{plan:'professional-v2',interval:'month'})).status,409);
  assert.equal((await t('/api/me')).data.planId,'trial-enterprise');
  session.status='complete';session.subscription='sub_fixture';session.customer='cus_fixture';
  const period=Math.floor(Date.now()/1000)+3600*24*30;
  subscription={id:'sub_fixture',livemode:false,status:'active',customer:'cus_fixture',metadata:session.metadata,latest_invoice:{id:'in_fixture',livemode:false,status:'paid',currency:'eur',amount_paid:4900,lines:{data:[{pricing:{price_details:{price:mapping.price}},currency:'eur',amount:4900,period:{end:period}}]}},items:{data:[{quantity:1,price:priceObject(mapping),current_period_end:period}]}};
  const sign=async(raw,timestamp)=>{const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+raw))).toString('hex')};
  const webhook=async(event,{badSig=false,old=false,live=false}={})=>{const raw=JSON.stringify({...event,livemode:live});const timestamp=Math.floor(Date.now()/1000)-(old?1000:0),sig=badSig?'0'.repeat(64):await sign(raw,timestamp);const res=await worker.fetch(new Request('https://vetrostudio.test/api/billing/webhook',{method:'POST',headers:{'stripe-signature':'t='+timestamp+',v1='+sig},body:raw}),env);return {status:res.status,data:await res.json()}};
  const completed={id:'evt_fixture_complete',type:'checkout.session.completed',data:{object:session}};
  assert.equal((await webhook(completed,{badSig:true})).status,400);assert.equal((await webhook(completed,{old:true})).status,400);assert.equal((await webhook(completed,{live:true})).status,400);
  assert.equal((await t('/api/me')).data.planId,'trial-enterprise');
  let r=await webhook(completed);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await t('/api/me')).data.planId,'essential');assert.equal((await t('/api/me')).data.capabilities.designer,false);assert.equal((await call('/api/me')).data.planId,'enterprise');
  assert.equal((await webhook(completed)).data.duplicate,true);
  assert.equal((await t('/api/billing/portal','POST',{})).status,200);assert.equal(portalCalls,1);
  assert.equal((await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'})).status,409);
  const professional=stripeChoices.find(c=>c.plan==='professional-v2'&&c.interval==='month');
  subscription.items.data[0].price=priceObject(professional);
  const event=(id,type='customer.subscription.updated')=>({id:'evt_fixture_'+id,type,data:{object:type.startsWith('invoice.')?{parent:{subscription_details:{subscription:'sub_fixture'}}}:{id:'sub_fixture'}}});
  assert.equal((await webhook(event('stale'))).status,200);assert.equal((await t('/api/me')).data.planId,'essential');assert.equal((await t('/api/me')).data.readOnly,false);
  subscription.latest_invoice={id:'in_upgrade',livemode:false,status:'open',currency:'eur',amount_paid:0,lines:{data:[{pricing:{price_details:{price:professional.price}},currency:'eur',amount:2500,period:{end:period}}]}};
  assert.equal((await webhook(event('pending','invoice.payment_failed'))).status,200);assert.equal((await t('/api/me')).data.planId,'essential');
  subscription.latest_invoice.status='paid';subscription.latest_invoice.amount_paid=2500;
  assert.equal((await webhook(event('upgrade','invoice.paid'))).status,200);assert.equal((await t('/api/me')).data.planId,'professional-v2');
  subscription.cancel_at_period_end=true;
  assert.equal((await webhook(event('scheduled'))).status,200);assert.equal((await t('/api/billing/status')).data.cancel_at_end,true);assert.equal((await t('/api/me')).data.readOnly,false);
  subscription.cancel_at_period_end=false;
  assert.equal((await webhook(event('unscheduled'))).status,200);assert.equal((await t('/api/billing/status')).data.cancel_at_end,false);
  // The next billing cycle starts and Stripe has not finalized its invoice.
  const renewalEnd=period+86400*30,paidUntil=new Date(period*1000).toISOString(),graceUntil=new Date((period+86400)*1000).toISOString();
  subscription.items.data[0].current_period_start=period;
  subscription.items.data[0].current_period_end=renewalEnd;
  // Subscription can advance before the invoice appears.
  assert.equal((await webhook(event('cycle_transition'))).status,200);
  assert.equal((await t('/api/billing/status')).data.billing_status,'renewal_processing');
  subscription.latest_invoice={id:'in_due',livemode:false,status:'draft',billing_reason:'subscription_cycle',collection_method:'charge_automatically',auto_advance:true,currency:'eur',amount_paid:0,attempted:false,attempt_count:0,lines:{data:[{pricing:{price_details:{price:professional.price}},currency:'eur',amount:9900,period:{start:period,end:renewalEnd}}]}};
  assert.equal((await webhook(event('draft','invoice.created'))).status,200);
  let grace=(await t('/api/billing/status')).data;
  assert.equal(grace.billing_status,'renewal_processing');assert.equal(grace.grace_until,graceUntil);assert.equal(grace.paid_until,paidUntil);assert.equal(grace.history.length,2);
  assert.equal((await t('/api/me')).data.endsAt,graceUntil);assert.equal((await t('/api/me')).data.readOnly,false);
  assert.equal((await t('/api/clients','POST',{name:'Rinnovo in elaborazione'})).status,200);
  assert.equal((await webhook(event('draft_again'))).status,200);assert.equal((await t('/api/billing/status')).data.grace_until,graceUntil);
  const {subscriptionReadOnly}=await import('../entitlements.js');
  assert.equal(subscriptionReadOnly('active',graceUntil,'2099-01-01','professional-v2',Date.parse(graceUntil)-1),false);
  assert.equal(subscriptionReadOnly('active',graceUntil,'2099-01-01','professional-v2',Date.parse(graceUntil)),true);
  const realNow=Date.now;
  try{
   Date.now=()=>Date.parse(graceUntil);
   assert.equal((await t('/api/me')).data.readOnly,true);
   assert.equal((await t('/api/clients','POST',{name:'Grace expired'})).status,403);
   assert.equal((await t('/api/billing/status')).data.billing_status,'renewal_expired');
  }finally{Date.now=realNow}

  subscription.latest_invoice.status='open';subscription.latest_invoice.attempted=true;subscription.latest_invoice.attempt_count=1;
  assert.equal((await webhook(event('finalized','invoice.finalized'))).status,200);assert.equal((await t('/api/billing/status')).data.billing_status,'renewal_processing');
  // A payment failure must immediately stop grace, even before status flips.
  assert.equal((await webhook(event('failed_before_status','invoice.payment_failed'))).status,200);
  assert.equal((await t('/api/me')).data.readOnly,true);assert.equal((await t('/api/me')).data.endsAt,paidUntil);assert.equal((await t('/api/billing/status')).data.grace_until,null);
  assert.equal((await webhook(event('late_finalized','invoice.finalized'))).status,200);assert.equal((await t('/api/me')).data.readOnly,true);assert.equal((await t('/api/billing/status')).data.billing_status,'past_due');
  subscription.status='past_due';
  r=await webhook({id:'evt_fixture_failed',type:'invoice.payment_failed',data:{object:{parent:{subscription_details:{subscription:'sub_fixture'}}}}});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await t('/api/me')).data.readOnly,true);assert.equal((await t('/api/clients','POST',{name:'Blocked'})).status,403);assert.equal((await t('/api/billing/portal','POST',{})).status,200);
  subscription.status='active';subscription.latest_invoice={...subscription.latest_invoice,id:'in_renewed',status:'paid',amount_paid:9900,lines:{data:[{pricing:{price_details:{price:professional.price}},currency:'eur',amount:9900,period:{end:period+86400*30}}]}};subscription.items.data[0].current_period_end=period+86400*30;
  assert.equal((await webhook({id:'evt_fixture_renewed',type:'invoice.paid',data:{object:{parent:{subscription_details:{subscription:'sub_fixture'}}}}})).status,200);assert.equal((await t('/api/me')).data.readOnly,false);
  assert.equal((await t('/api/billing/status')).data.history.length,3);assert.equal(configCalls,1);
  // A downgrade can be fully offset by Stripe credits.
  subscription.items.data[0].price=priceObject(mapping);
  subscription.latest_invoice={id:'in_downgrade',livemode:false,status:'paid',currency:'eur',amount_paid:0,lines:{data:[{pricing:{price_details:{price:mapping.price}},currency:'eur',amount:1500,period:{end:period+86400*30}}]}};
  assert.equal((await webhook(event('downgrade','invoice.paid'))).status,200);assert.equal((await t('/api/me')).data.planId,'essential');assert.equal((await t('/api/billing/status')).data.history.length,4);
  subscription.status='canceled';
  assert.equal((await webhook(event('canceled','customer.subscription.deleted'))).status,200);assert.equal((await t('/api/me')).data.readOnly,true);assert.equal((await t('/api/billing/status')).data.canCheckout,true);
  const previousSub=subscription;
  const again=await t('/api/billing/checkout','POST',{plan:'essential',interval:'month'});assert.equal(again.status,200,JSON.stringify(again.data));
  assert.equal((await t('/api/billing/status')).data.history.length,4);
  assert.equal((await webhook(event('late_old'))).data.ignored,true);
  session.status='complete';session.subscription='sub_fixture_second';session.customer='cus_fixture';
  subscription={...previousSub,id:'sub_fixture_second',status:'active',metadata:session.metadata,latest_invoice:{id:'in_second',livemode:false,status:'paid',currency:'eur',amount_paid:4900,lines:{data:[{pricing:{price_details:{price:mapping.price}},currency:'eur',amount:4900,period:{end:period}}]}},items:{data:[{quantity:1,price:priceObject(mapping),current_period_end:period}]}};
  assert.equal((await webhook({id:'evt_fixture_second',type:'checkout.session.completed',data:{object:session}})).status,200);assert.equal((await t('/api/me')).data.planId,'essential');assert.equal((await t('/api/me')).data.readOnly,false);
  // A verified payment must never undo a permanent access revocation.
  assert.equal((await a('/api/tenants/'+id+'/revoke-access','POST',{confirm:id})).status,200);
  assert.equal((await webhook({id:'evt_fixture_revoked',type:'customer.subscription.updated',data:{object:{id:'sub_fixture_second'}}})).status,200);
  assert.equal((await t('/api/me')).status,401);assert.equal((await db.prepare('SELECT status FROM tenants WHERE id=?').bind(id).first()).status,'revoked');
  assert.equal((await a('/api/billing/admin')).data.items[0].tenant_status,'revoked');
 }finally{globalThis.fetch=originalFetch;db.sqlite.close()}
});
