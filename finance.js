import {buildInvoice} from './fatturapa.js';
const schema=["CREATE TABLE IF NOT EXISTS vs_documents(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,client_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ordine','ddt','acconto','saldo','fattura','nota_credito')),reference_id TEXT,number INTEGER,year INTEGER NOT NULL,issued_on TEXT NOT NULL,due_on TEXT,description TEXT NOT NULL,net_cents INTEGER NOT NULL CHECK(net_cents>=0),vat_cents INTEGER NOT NULL CHECK(vat_cents>=0),gross_cents INTEGER NOT NULL CHECK(gross_cents=net_cents+vat_cents),snapshot TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'bozza' CHECK(status IN ('bozza','registrato','annullato')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE UNIQUE INDEX IF NOT EXISTS vs_document_number ON vs_documents(tenant_id,year,number,kind) WHERE number IS NOT NULL","CREATE INDEX IF NOT EXISTS vs_document_job ON vs_documents(tenant_id,job_id,status)","CREATE TABLE IF NOT EXISTS vs_receipts(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,document_id TEXT NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),paid_on TEXT NOT NULL,method TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_receipts_doc ON vs_receipts(tenant_id,document_id)","CREATE TRIGGER IF NOT EXISTS vs_receipt_guard BEFORE INSERT ON vs_receipts BEGIN\n SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id AND status='registrato' AND kind IN ('acconto','saldo','fattura','nota_credito')) THEN RAISE(ABORT,'invalid document') END;\n SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_receipts WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)>(SELECT gross_cents FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id) THEN RAISE(ABORT,'amount exceeded') END;\nEND;","CREATE TRIGGER IF NOT EXISTS vs_document_limit BEFORE UPDATE OF status ON vs_documents WHEN NEW.status='registrato' AND OLD.status='bozza' BEGIN\n SELECT CASE WHEN NEW.kind IN ('acconto','saldo','fattura') AND NEW.gross_cents+COALESCE((SELECT SUM(CASE WHEN kind='nota_credito' THEN -gross_cents ELSE gross_cents END) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND job_id=NEW.job_id AND status='registrato' AND kind IN ('acconto','saldo','fattura','nota_credito')),0)>(SELECT gross_cents FROM vs_jobs WHERE tenant_id=NEW.tenant_id AND id=NEW.job_id) THEN RAISE(ABORT,'job amount exceeded') END;\n SELECT CASE WHEN NEW.kind='nota_credito' AND (NOT EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.reference_id AND job_id=NEW.job_id AND status='registrato' AND kind IN ('acconto','saldo','fattura')) OR NEW.gross_cents+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.reference_id AND status='registrato' AND kind='nota_credito'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.reference_id)) THEN RAISE(ABORT,'credit exceeded') END;\nEND;"];
schema.push("CREATE TRIGGER IF NOT EXISTS vs_receipt_credit_guard BEFORE INSERT ON vs_receipts WHEN EXISTS(SELECT 1 FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id AND kind IN ('acconto','saldo','fattura')) BEGIN SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_receipts WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.document_id AND kind='nota_credito' AND status='registrato'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id) THEN RAISE(ABORT,'amount exceeded') END; END;");
schema.push(...["CREATE TABLE IF NOT EXISTS vs_fiscal_profiles(tenant_id TEXT PRIMARY KEY,data TEXT NOT NULL)","CREATE TABLE IF NOT EXISTS vs_client_tax(tenant_id TEXT NOT NULL,client_id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(tenant_id,client_id))","CREATE TABLE IF NOT EXISTS vs_fiscal_xml(tenant_id TEXT NOT NULL,document_id TEXT NOT NULL,year INTEGER NOT NULL,number TEXT NOT NULL,progressive TEXT NOT NULL,filename TEXT NOT NULL,xml TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(tenant_id,document_id),UNIQUE(tenant_id,year,number),UNIQUE(filename))"]);
schema.push(...["CREATE TABLE IF NOT EXISTS vs_job_payments(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),paid_on TEXT NOT NULL,method TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_job_payment_job ON vs_job_payments(tenant_id,job_id)","CREATE TABLE IF NOT EXISTS vs_payment_allocations(payment_id TEXT NOT NULL,tenant_id TEXT NOT NULL,document_id TEXT NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),PRIMARY KEY(payment_id,document_id))","CREATE INDEX IF NOT EXISTS vs_payment_alloc_doc ON vs_payment_allocations(tenant_id,document_id)","CREATE VIEW IF NOT EXISTS vs_job_cash AS SELECT p.id,p.tenant_id,p.job_id,p.amount_cents,p.paid_on,p.method,p.notes,p.created_at,'incasso' kind,NULL document_id FROM vs_job_payments p UNION ALL SELECT r.id,r.tenant_id,d.job_id,r.amount_cents,r.paid_on,r.method,r.notes,r.created_at,d.kind,r.document_id FROM vs_receipts r JOIN vs_documents d ON d.id=r.document_id AND d.tenant_id=r.tenant_id","CREATE VIEW IF NOT EXISTS vs_document_cash AS SELECT tenant_id,document_id,amount_cents FROM vs_receipts UNION ALL SELECT tenant_id,document_id,amount_cents FROM vs_payment_allocations","CREATE TRIGGER IF NOT EXISTS vs_job_payment_guard BEFORE INSERT ON vs_job_payments BEGIN SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_jobs WHERE tenant_id=NEW.tenant_id AND id=NEW.job_id AND status!='annullata') THEN RAISE(ABORT,'invalid job') END; SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(CASE WHEN kind='nota_credito' THEN -amount_cents ELSE amount_cents END) FROM vs_job_cash WHERE tenant_id=NEW.tenant_id AND job_id=NEW.job_id),0)>(SELECT gross_cents FROM vs_jobs WHERE tenant_id=NEW.tenant_id AND id=NEW.job_id) THEN RAISE(ABORT,'job cash exceeded') END; END","CREATE TRIGGER IF NOT EXISTS vs_allocation_guard BEFORE INSERT ON vs_payment_allocations BEGIN SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_job_payments p JOIN vs_documents d ON d.tenant_id=p.tenant_id AND d.job_id=p.job_id WHERE p.id=NEW.payment_id AND p.tenant_id=NEW.tenant_id AND d.id=NEW.document_id AND d.status='registrato' AND d.kind IN ('acconto','saldo','fattura')) THEN RAISE(ABORT,'invalid allocation') END; SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_payment_allocations WHERE tenant_id=NEW.tenant_id AND payment_id=NEW.payment_id),0)>(SELECT amount_cents FROM vs_job_payments WHERE tenant_id=NEW.tenant_id AND id=NEW.payment_id) THEN RAISE(ABORT,'allocation exceeded') END; SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_document_cash WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.document_id AND kind='nota_credito' AND status='registrato'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id) THEN RAISE(ABORT,'amount exceeded') END; END","CREATE TRIGGER IF NOT EXISTS vs_receipt_job_cash_guard BEFORE INSERT ON vs_receipts WHEN EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id AND kind IN ('acconto','saldo','fattura')) BEGIN SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(CASE WHEN kind='nota_credito' THEN -amount_cents ELSE amount_cents END) FROM vs_job_cash WHERE tenant_id=NEW.tenant_id AND job_id=(SELECT job_id FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id)),0)>(SELECT j.gross_cents FROM vs_jobs j JOIN vs_documents d ON d.tenant_id=j.tenant_id AND d.job_id=j.id WHERE d.tenant_id=NEW.tenant_id AND d.id=NEW.document_id) THEN RAISE(ABORT,'job cash exceeded') END; SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_document_cash WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.document_id AND kind='nota_credito' AND status='registrato'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id) THEN RAISE(ABORT,'amount exceeded') END; END","CREATE TRIGGER IF NOT EXISTS vs_receipt_refund_cash_guard BEFORE INSERT ON vs_receipts WHEN EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id AND kind='nota_credito') BEGIN SELECT CASE WHEN NEW.amount_cents>COALESCE((SELECT SUM(CASE WHEN kind='nota_credito' THEN -amount_cents ELSE amount_cents END) FROM vs_job_cash WHERE tenant_id=NEW.tenant_id AND job_id=(SELECT job_id FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id)),0) THEN RAISE(ABORT,'refund exceeded') END; END"]);
const ready=new WeakMap(),out=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}}),bad=(error,status=400)=>out({error},status);
const uid=()=>crypto.randomUUID(),txt=(x,n=200)=>String(x??'').trim().slice(0,n),decode=(x)=>{try{return JSON.parse(x)}catch{return {}}};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const money=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000?Math.round(x*100):null;
const kinds=['ordine','ddt','acconto','saldo','fattura','nota_credito'];
const financial=['acconto','saldo','fattura','nota_credito'];
export async function financeReady(db){if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
export async function finance(db,t,path,method,x){
 await financeReady(db);
 const q=(s,...a)=>db.prepare(s).bind(...a),rows=async(s,...a)=>(await q(s,...a).all()).results;
 const get=(table,key)=>q('SELECT * FROM '+table+' WHERE tenant_id=? AND id=?',t,key).first();
 const docs="SELECT d.*,c.name client_name,j.title job_title,COALESCE((SELECT SUM(r.amount_cents) FROM vs_document_cash r WHERE r.tenant_id=d.tenant_id AND r.document_id=d.id),0) paid_cents,COALESCE((SELECT SUM(n.gross_cents) FROM vs_documents n WHERE n.tenant_id=d.tenant_id AND n.reference_id=d.id AND n.kind='nota_credito' AND n.status='registrato'),0) credited_cents FROM vs_documents d JOIN clients c ON c.id=d.client_id AND c.tenant_id=d.tenant_id JOIN vs_jobs j ON j.id=d.job_id AND j.tenant_id=d.tenant_id WHERE d.tenant_id=?";
 try{
 if(path==='job-payments/group'&&method==='POST'){
 const key=txt(x.request_id,64),client=txt(x.client_id,128),parts=x.parts;
 if(!/^[a-f0-9-]{36}$/.test(key)||!Array.isArray(parts)||parts.length<2||parts.length>30||!day(x.paid_on)||x.paid_on>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'})||!['bonifico','contanti','carta','assegno','altro'].includes(x.method))return bad('Dati pagamento cumulativo non validi');
 if(!await get('clients',client))return bad('Cliente non trovato',404);
 const ids=new Set(),entries=[];
 for(const p of parts){const id=txt(p?.job_id,128),amount=money(p?.amount);if(!amount||ids.has(id))return bad('Ripartizione non valida');ids.add(id);const j=await get('vs_jobs',id);if(!j||j.client_id!==client||j.status==='annullata')return bad('Commessa non disponibile per questo cliente',409);entries.push({id,amount})}
 entries.sort((a,b)=>a.id.localeCompare(b.id));
 const existing=await rows("SELECT * FROM vs_job_payments WHERE tenant_id=? AND substr(id,1,37)=? ORDER BY job_id",t,key+'-');
 if(existing.length){if(existing.length===entries.length&&entries.every((p,i)=>existing[i].job_id===p.id&&existing[i].amount_cents===p.amount&&existing[i].paid_on===x.paid_on&&existing[i].method===x.method))return out({ok:true,id:key,existing:true});return bad('Identificativo pagamento già utilizzato',409)}
 await db.batch(entries.map((p,i)=>q('INSERT INTO vs_job_payments(id,tenant_id,job_id,amount_cents,paid_on,method,notes) VALUES(?,?,?,?,?,?,?)',key+'-'+i,t,p.id,p.amount,x.paid_on,x.method,txt(x.notes,900))));
 return out({ok:true,id:key,total_cents:entries.reduce((n,p)=>n+p.amount,0)});
 }
 const jm=path.match(/^job-payments\/([\w-]+)(?:\/([\w-]+)\/allocate)?$/);
 if(jm){const j=await get('vs_jobs',jm[1]);if(!j)return bad('Commessa non trovata',404);
 if(method==='GET'&&!jm[2]){
 const items=await rows("SELECT c.*,COALESCE((SELECT SUM(a.amount_cents) FROM vs_payment_allocations a WHERE a.tenant_id=c.tenant_id AND a.payment_id=c.id),0) allocated_cents FROM vs_job_cash c WHERE tenant_id=? AND job_id=? ORDER BY paid_on DESC,created_at DESC",t,j.id);
 const paid=items.reduce((a,p)=>a+(p.kind==='nota_credito'?-1:1)*p.amount_cents,0);const allocations=await rows("SELECT a.* FROM vs_payment_allocations a JOIN vs_job_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id WHERE a.tenant_id=? AND p.job_id=?",t,j.id);
 return out({items,allocations,paid_cents:paid,residual_cents:Math.max(0,j.gross_cents-paid),total_cents:j.gross_cents});
 }
 if(method==='POST'&&!jm[2]){
 const amount=money(x.amount),key=txt(x.request_id,80);
 if(!amount||!day(x.paid_on)||x.paid_on>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'})||!['bonifico','contanti','carta','assegno','altro'].includes(x.method)||!/^[-\w]+$/.test(key))return bad('Importo, data effettiva e metodo validi obbligatori');
 const prev=await get('vs_job_payments',key);if(prev)return prev.job_id===j.id&&prev.amount_cents===amount&&prev.paid_on===x.paid_on&&prev.method===x.method?out({ok:true,id:key}):bad('Operazione già utilizzata',409);
 await q('INSERT INTO vs_job_payments(id,tenant_id,job_id,amount_cents,paid_on,method,notes) VALUES(?,?,?,?,?,?,?)',key,t,j.id,amount,x.paid_on,x.method,txt(x.notes,1000)).run();return out({ok:true,id:key});
 }
 if(method==='POST'&&jm[2]){const p=await get('vs_job_payments',jm[2]),d=await get('vs_documents',x.document_id),amount=money(x.amount);if(!p||p.job_id!==j.id||!d||d.job_id!==j.id||!amount)return bad('Pagamento, documento o importo non valido');const prev=await q('SELECT amount_cents FROM vs_payment_allocations WHERE tenant_id=? AND payment_id=? AND document_id=?',t,p.id,d.id).first();if(prev)return prev.amount_cents===amount?out({ok:true}):bad('Pagamento già associato a questo documento',409);await q('INSERT INTO vs_payment_allocations(payment_id,tenant_id,document_id,amount_cents) VALUES(?,?,?,?)',p.id,t,d.id,amount).run();return out({ok:true});}
 }
 const final=path.match(/^job-payments\/([\w-]+)\/invoice$/);
 if(final&&method==='POST'){
 const j=await get('vs_jobs',final[1]);if(!j||j.status==='annullata')return bad('Commessa non disponibile',404);
 const cash=await rows("SELECT * FROM vs_job_cash WHERE tenant_id=? AND job_id=?",t,j.id);
 const paid=cash.reduce((a,p)=>a+(p.kind==='nota_credito'?-1:1)*p.amount_cents,0);
 if(paid!==j.gross_cents||paid<=0)return bad('La commessa deve essere interamente saldata',409);
 const ds=await rows(docs+" AND d.job_id=? AND d.kind IN ('acconto','saldo','fattura','nota_credito') AND d.status!='annullato' ORDER BY d.issued_on,d.id",t,j.id);
 if(ds.some(d=>d.kind==='nota_credito'))return bad('Sono presenti note di credito: verifica i documenti in amministrazione',409);
 if(ds.some(d=>d.status==='bozza'))return bad('Esiste una bozza contabile: registrala o annullala prima di proseguire',409);
 const net=j.net_cents-ds.reduce((a,d)=>a+d.net_cents,0),vat=j.gross_cents-j.net_cents-ds.reduce((a,d)=>a+d.vat_cents,0);
 if(net<0||vat<0)return bad('Importi fiscali da verificare',409);
 if(net+vat===0)return out({id:ds.at(-1)?.id,existing:true});
 const customer=await get('clients',j.client_id),company=await q('SELECT name,vat,address,email,phone FROM tenants WHERE id=?',t).first();
 if(!customer||!company)return bad('Anagrafiche mancanti');
 const tax=decode((await q('SELECT data FROM vs_client_tax WHERE tenant_id=? AND client_id=?',t,j.client_id).first())?.data);
 const prefs=decode((await q('SELECT data FROM tenant_preferences WHERE tenant_id=?',t).first())?.data);
 const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}),year=Number(date.slice(0,4)),key=uid(),kind=ds.length?'saldo':'fattura';
 const sellerTax=decode((await q('SELECT data FROM vs_fiscal_profiles WHERE tenant_id=?',t).first())?.data);
 const snap={customer:{...customer,tax},company,sellerTax,preferences:prefs,job:{id:j.id,title:j.title,quote_revision:j.quote_revision},transport:null};
 const allocations=await rows("SELECT a.* FROM vs_payment_allocations a JOIN vs_job_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id WHERE a.tenant_id=? AND p.job_id=?",t,j.id);
 const available=cash.filter(p=>p.kind==='incasso').map(p=>({...p,left:p.amount_cents-allocations.filter(a=>a.payment_id===p.id).reduce((n,a)=>n+a.amount_cents,0)}));
 const statements=[q("INSERT INTO vs_documents(id,tenant_id,job_id,client_id,kind,year,issued_on,due_on,description,net_cents,vat_cents,gross_cents,snapshot) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(CASE WHEN kind='nota_credito' THEN -amount_cents ELSE amount_cents END),0) FROM vs_job_cash WHERE tenant_id=? AND job_id=?)=? AND (SELECT COALESCE(SUM(gross_cents),0) FROM vs_documents WHERE tenant_id=? AND job_id=? AND kind IN ('acconto','saldo','fattura') AND status='registrato')=? AND NOT EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=? AND job_id=? AND kind IN ('acconto','saldo','fattura','nota_credito') AND status='bozza')",key,t,j.id,j.client_id,kind,year,date,date,(kind==='saldo'?'Saldo – ':'')+j.title,net,vat,net+vat,JSON.stringify(snap),t,j.id,j.gross_cents,t,j.id,j.gross_cents-net-vat,t,j.id),q("UPDATE vs_documents SET status='registrato',number=(SELECT COALESCE(MAX(number),0)+1 FROM vs_documents WHERE tenant_id=? AND year=? AND kind=?) WHERE tenant_id=? AND id=? AND status='bozza'",t,year,kind,t,key)];
 for(const d of [...ds,{id:key,gross_cents:net+vat,paid_cents:0}]){
 let left=d.gross_cents-(d.paid_cents||0);
 for(const p of available){const n=Math.min(left,p.left);if(n<=0)continue;const existing=allocations.find(a=>a.payment_id===p.id&&a.document_id===d.id);if(existing)continue;
 statements.push(q("INSERT INTO vs_payment_allocations(payment_id,tenant_id,document_id,amount_cents) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=? AND id=?)",p.id,t,d.id,n,t,key));p.left-=n;left-=n;}
 if(left>0)return bad('Associa gli incassi esistenti ai documenti precedenti prima di creare la fattura',409);
 }
 if(statements.length>90)return bad('Troppi movimenti da associare in una sola operazione: usa amministrazione',409);
 const result=await db.batch(statements);if(!result[0].meta.changes)return bad('Dati modificati nel frattempo: aggiorna la commessa',409);
 return out({id:key});
 }
 if(path==='fiscal-profile'){
  if(method==='GET'){const row=await q('SELECT data FROM vs_fiscal_profiles WHERE tenant_id=?',t).first();return out({data:decode(row?.data)})}
  if(method==='PATCH'){const data=Object.fromEntries(['name','vat','street','zip','city','province','country','regime'].map(k=>[k,txt(x[k],200)]));await q('INSERT INTO vs_fiscal_profiles(tenant_id,data) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET data=excluded.data',t,JSON.stringify(data)).run();return out({ok:true})}
 }
 const xm=path.match(/^documents\/([\w-]+)\/xml$/);
 if(xm){const d=await get('vs_documents',xm[1]);if(!d)return bad('Documento non trovato',404);
 const existing=await q('SELECT filename,xml,number FROM vs_fiscal_xml WHERE tenant_id=? AND document_id=?',t,d.id).first();
 if(existing)return out(existing);
 if(method==='GET')return bad('XML non ancora generato',404);
 if(method!=='POST')return bad('Operazione non consentita',405);
 const s=decode((await q('SELECT data FROM vs_fiscal_profiles WHERE tenant_id=?',t).first())?.data);
 const b=decode((await q('SELECT data FROM vs_client_tax WHERE tenant_id=? AND client_id=?',t,d.client_id).first())?.data);
 b.name=decode(d.snapshot).customer?.name;
 let reference=null;
 if(d.kind==='nota_credito'){const parent=await get('vs_documents',d.reference_id);const ref=await q('SELECT number FROM vs_fiscal_xml WHERE tenant_id=? AND document_id=?',t,d.reference_id).first();if(!parent||!ref)return bad('Genera prima XML del documento originale e verifica che sia stato emesso');reference={number:ref.number,date:parent.issued_on}}
 const number=txt(x.number,20),progressive=txt(x.progressive,5);
 let xml;try{xml=buildInvoice({document:d,seller:s,buyer:b,number,progressive,rate:x.rate,reference})}catch(e){return bad(e.message)}
 const filename='IT'+String(s.vat).replace(/^IT/i,'')+'_'+progressive+'.xml';
 try{await q('INSERT INTO vs_fiscal_xml(tenant_id,document_id,year,number,progressive,filename,xml) VALUES(?,?,?,?,?,?,?)',t,d.id,d.year,number,progressive,filename,xml).run()}catch(e){if(/UNIQUE/.test(e.message))return bad('Numero fiscale o progressivo file già utilizzato. Riapri il documento o scegli un identificativo libero.',409);throw e}
 return out({filename,xml,number});
 }
 if(path==='documents'&&method==='GET')return out({items:await rows(docs+' ORDER BY d.issued_on DESC,d.created_at DESC',t)});
 if(path==='documents'&&method==='POST'){
  const j=await get('vs_jobs',x.job_id),kind=x.kind,description=txt(x.description,4000),issued=x.issued_on,due=x.due_on||null;
  if(!j||!kinds.includes(kind)||!description||!day(issued)||due&&(!day(due)||due<issued))return bad('Commessa, tipo, descrizione e date valide obbligatori');
  const customer=await get('clients',j.client_id);if(!customer)return bad('Cliente non trovato');
  if(j.status==='annullata'&&kind!=='nota_credito')return bad('Commessa annullata');
  const company=await q('SELECT name,vat,address,email,phone FROM tenants WHERE id=?',t).first();
  const preferences=await q('SELECT data FROM tenant_preferences WHERE tenant_id=?',t).first();
  let net=financial.includes(kind)?money(x.net):kind==='ordine'?j.net_cents:0;
  let vat=financial.includes(kind)?money(x.vat):kind==='ordine'?j.gross_cents-j.net_cents:0;
  if(net===null||vat===null||financial.includes(kind)&&net+vat<=0)return bad('Importi non validi');
  let ref=null;if(kind==='nota_credito'){ref=await get('vs_documents',x.reference_id);if(!ref||ref.job_id!==j.id||ref.status!=='registrato'||!['acconto','saldo','fattura'].includes(ref.kind))return bad('Seleziona il documento originale registrato');}
  const tax=decode((await q('SELECT data FROM vs_client_tax WHERE tenant_id=? AND client_id=?',t,j.client_id).first())?.data),sellerTax=decode((await q('SELECT data FROM vs_fiscal_profiles WHERE tenant_id=?',t).first())?.data);
  const key=uid(),snap={customer:{...customer,tax},company,sellerTax,preferences:decode(preferences?.data),job:{id:j.id,title:j.title,quote_revision:j.quote_revision},transport:kind==='ddt'?{destination:txt(x.destination,400),reason:txt(x.reason,200),packages:txt(x.packages,100),carrier:txt(x.carrier,200)}:null};
  if(kind==='ddt'&&(!snap.transport.destination||!snap.transport.reason||!snap.transport.packages))return bad('Destinazione, causale e colli obbligatori per DDT');
  await q('INSERT INTO vs_documents(id,tenant_id,job_id,client_id,kind,reference_id,year,issued_on,due_on,description,net_cents,vat_cents,gross_cents,snapshot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',key,t,j.id,j.client_id,kind,ref?.id||null,Number(issued.slice(0,4)),issued,due,description,net,vat,net+vat,JSON.stringify(snap)).run();return out({id:key});
 }
 const dm=path.match(/^documents\/([\w-]+)(?:\/(register|receipts))?$/);
 if(dm){const d=await get('vs_documents',dm[1]);if(!d)return bad('Documento non trovato',404);
 if(method==='GET'&&!dm[2])return out({item:d,receipts:await rows("SELECT id,amount_cents,paid_on,method,notes FROM vs_receipts WHERE tenant_id=? AND document_id=? UNION ALL SELECT p.id,a.amount_cents,p.paid_on,p.method,p.notes FROM vs_payment_allocations a JOIN vs_job_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id WHERE a.tenant_id=? AND a.document_id=? ORDER BY paid_on",t,d.id,t,d.id)});
 if(method==='POST'&&dm[2]==='register'){
  if(d.status==='registrato')return out({ok:true});if(d.status!=='bozza')return bad('Documento non registrabile');
  if(d.kind==='nota_credito'){const parent=await get('vs_documents',d.reference_id);if(!parent)return bad('Documento originale non disponibile');}
  await q("UPDATE vs_documents SET status='registrato',number=(SELECT COALESCE(MAX(number),0)+1 FROM vs_documents WHERE tenant_id=? AND year=? AND kind=?) WHERE tenant_id=? AND id=? AND status='bozza'",t,d.year,d.kind,t,d.id).run();return out({ok:true});
 }
 if(method==='PATCH'&&!dm[2]){if(d.status!=='bozza'||x.status!=='annullato')return bad('Solo le bozze possono essere annullate');await q("UPDATE vs_documents SET status='annullato' WHERE tenant_id=? AND id=? AND status='bozza'",t,d.id).run();return out({ok:true})}
 if(method==='POST'&&dm[2]==='receipts'){
  const amount=money(x.amount),key=txt(x.request_id,80);
  if(!amount||!day(x.paid_on)||!['bonifico','contanti','carta','assegno','altro'].includes(x.method)||!/^[-\w]+$/.test(key))return bad('Importo, data e modalità obbligatori');
  const prev=await get('vs_receipts',key);if(prev)return prev.document_id===d.id&&prev.amount_cents===amount?out({ok:true}):bad('Operazione già utilizzata',409);
  await q('INSERT INTO vs_receipts(id,tenant_id,document_id,amount_cents,paid_on,method,notes) VALUES(?,?,?,?,?,?,?)',key,t,d.id,amount,x.paid_on,x.method,txt(x.notes,1000)).run();return out({ok:true});
 }
 }
 if(path==='receipts'&&method==='GET')return out({items:await rows('SELECT r.*,d.number,d.year,COALESCE(d.description,j.title) description,c.name client_name FROM vs_job_cash r JOIN vs_jobs j ON j.id=r.job_id AND j.tenant_id=r.tenant_id JOIN clients c ON c.id=j.client_id AND c.tenant_id=j.tenant_id LEFT JOIN vs_documents d ON d.id=r.document_id AND d.tenant_id=r.tenant_id WHERE r.tenant_id=? ORDER BY r.paid_on DESC',t)});
 return bad('Operazione sconosciuta',404);
 }catch(e){let m=String(e.message||e);if(/job cash exceeded/.test(m))return bad('Pagamento superiore al residuo della commessa',409);if(/allocation exceeded/.test(m))return bad('Importo superiore al pagamento non ancora associato',409);if(/invalid allocation|invalid job|refund exceeded/.test(m))return bad('Movimento non consentito per questa commessa o documento',409);if(/job amount exceeded/.test(m))return bad('Importo superiore al residuo fatturabile della commessa',409);if(/credit exceeded/.test(m))return bad('Nota di credito superiore al documento originale',409);if(/amount exceeded/.test(m))return bad('Importo superiore al residuo del documento',409);if(/invalid document/.test(m))return bad('Documento non registrato o non contabile',409);throw e}
}
