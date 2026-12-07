import {buildInvoice} from './fatturapa.js';
const schema=["CREATE TABLE IF NOT EXISTS vs_documents(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,client_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ordine','ddt','acconto','saldo','fattura','nota_credito')),reference_id TEXT,number INTEGER,year INTEGER NOT NULL,issued_on TEXT NOT NULL,due_on TEXT,description TEXT NOT NULL,net_cents INTEGER NOT NULL CHECK(net_cents>=0),vat_cents INTEGER NOT NULL CHECK(vat_cents>=0),gross_cents INTEGER NOT NULL CHECK(gross_cents=net_cents+vat_cents),snapshot TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'bozza' CHECK(status IN ('bozza','registrato','annullato')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE UNIQUE INDEX IF NOT EXISTS vs_document_number ON vs_documents(tenant_id,year,number,kind) WHERE number IS NOT NULL","CREATE INDEX IF NOT EXISTS vs_document_job ON vs_documents(tenant_id,job_id,status)","CREATE TABLE IF NOT EXISTS vs_receipts(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,document_id TEXT NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),paid_on TEXT NOT NULL,method TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_receipts_doc ON vs_receipts(tenant_id,document_id)","CREATE TRIGGER IF NOT EXISTS vs_receipt_guard BEFORE INSERT ON vs_receipts BEGIN\n SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id AND status='registrato' AND kind IN ('acconto','saldo','fattura','nota_credito')) THEN RAISE(ABORT,'invalid document') END;\n SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_receipts WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)>(SELECT gross_cents FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id) THEN RAISE(ABORT,'amount exceeded') END;\nEND;","CREATE TRIGGER IF NOT EXISTS vs_document_limit BEFORE UPDATE OF status ON vs_documents WHEN NEW.status='registrato' AND OLD.status='bozza' BEGIN\n SELECT CASE WHEN NEW.kind IN ('acconto','saldo','fattura') AND NEW.gross_cents+COALESCE((SELECT SUM(CASE WHEN kind='nota_credito' THEN -gross_cents ELSE gross_cents END) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND job_id=NEW.job_id AND status='registrato' AND kind IN ('acconto','saldo','fattura','nota_credito')),0)>(SELECT gross_cents FROM vs_jobs WHERE tenant_id=NEW.tenant_id AND id=NEW.job_id) THEN RAISE(ABORT,'job amount exceeded') END;\n SELECT CASE WHEN NEW.kind='nota_credito' AND (NOT EXISTS(SELECT 1 FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.reference_id AND job_id=NEW.job_id AND status='registrato' AND kind IN ('acconto','saldo','fattura')) OR NEW.gross_cents+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.reference_id AND status='registrato' AND kind='nota_credito'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.reference_id)) THEN RAISE(ABORT,'credit exceeded') END;\nEND;"];
schema.push("CREATE TRIGGER IF NOT EXISTS vs_receipt_credit_guard BEFORE INSERT ON vs_receipts WHEN EXISTS(SELECT 1 FROM vs_documents WHERE id=NEW.document_id AND tenant_id=NEW.tenant_id AND kind IN ('acconto','saldo','fattura')) BEGIN SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_receipts WHERE tenant_id=NEW.tenant_id AND document_id=NEW.document_id),0)+COALESCE((SELECT SUM(gross_cents) FROM vs_documents WHERE tenant_id=NEW.tenant_id AND reference_id=NEW.document_id AND kind='nota_credito' AND status='registrato'),0)>(SELECT gross_cents FROM vs_documents WHERE tenant_id=NEW.tenant_id AND id=NEW.document_id) THEN RAISE(ABORT,'amount exceeded') END; END;");
schema.push(...["CREATE TABLE IF NOT EXISTS vs_fiscal_profiles(tenant_id TEXT PRIMARY KEY,data TEXT NOT NULL)","CREATE TABLE IF NOT EXISTS vs_client_tax(tenant_id TEXT NOT NULL,client_id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(tenant_id,client_id))","CREATE TABLE IF NOT EXISTS vs_fiscal_xml(tenant_id TEXT NOT NULL,document_id TEXT NOT NULL,year INTEGER NOT NULL,number TEXT NOT NULL,progressive TEXT NOT NULL,filename TEXT NOT NULL,xml TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(tenant_id,document_id),UNIQUE(tenant_id,year,number),UNIQUE(filename))"]);
const ready=new WeakMap(),out=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}}),bad=(error,status=400)=>out({error},status);
const uid=()=>crypto.randomUUID(),txt=(x,n=200)=>String(x??'').trim().slice(0,n),decode=(x)=>{try{return JSON.parse(x)}catch{return {}}};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const money=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000?Math.round(x*100):null;
const kinds=['ordine','ddt','acconto','saldo','fattura','nota_credito'];
const financial=['acconto','saldo','fattura','nota_credito'];
export async function finance(db,t,path,method,x){
 if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db);
 const q=(s,...a)=>db.prepare(s).bind(...a),rows=async(s,...a)=>(await q(s,...a).all()).results;
 const get=(table,key)=>q('SELECT * FROM '+table+' WHERE tenant_id=? AND id=?',t,key).first();
 const docs="SELECT d.*,c.name client_name,j.title job_title,COALESCE((SELECT SUM(r.amount_cents) FROM vs_receipts r WHERE r.tenant_id=d.tenant_id AND r.document_id=d.id),0) paid_cents,COALESCE((SELECT SUM(n.gross_cents) FROM vs_documents n WHERE n.tenant_id=d.tenant_id AND n.reference_id=d.id AND n.kind='nota_credito' AND n.status='registrato'),0) credited_cents FROM vs_documents d JOIN clients c ON c.id=d.client_id AND c.tenant_id=d.tenant_id JOIN vs_jobs j ON j.id=d.job_id AND j.tenant_id=d.tenant_id WHERE d.tenant_id=?";
 try{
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
  const key=uid(),snap={customer,company,preferences:decode(preferences?.data),job:{id:j.id,title:j.title,quote_revision:j.quote_revision},transport:kind==='ddt'?{destination:txt(x.destination,400),reason:txt(x.reason,200),packages:txt(x.packages,100),carrier:txt(x.carrier,200)}:null};
  if(kind==='ddt'&&(!snap.transport.destination||!snap.transport.reason||!snap.transport.packages))return bad('Destinazione, causale e colli obbligatori per DDT');
  await q('INSERT INTO vs_documents(id,tenant_id,job_id,client_id,kind,reference_id,year,issued_on,due_on,description,net_cents,vat_cents,gross_cents,snapshot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',key,t,j.id,j.client_id,kind,ref?.id||null,Number(issued.slice(0,4)),issued,due,description,net,vat,net+vat,JSON.stringify(snap)).run();return out({id:key});
 }
 const dm=path.match(/^documents\/([\w-]+)(?:\/(register|receipts))?$/);
 if(dm){const d=await get('vs_documents',dm[1]);if(!d)return bad('Documento non trovato',404);
 if(method==='GET'&&!dm[2])return out({item:d,receipts:await rows('SELECT * FROM vs_receipts WHERE tenant_id=? AND document_id=? ORDER BY paid_on',t,d.id)});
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
 if(path==='receipts'&&method==='GET')return out({items:await rows('SELECT r.*,d.kind,d.number,d.year,d.description,c.name client_name FROM vs_receipts r JOIN vs_documents d ON d.id=r.document_id AND d.tenant_id=r.tenant_id JOIN clients c ON c.id=d.client_id AND c.tenant_id=d.tenant_id WHERE r.tenant_id=? ORDER BY r.paid_on DESC',t)});
 return bad('Operazione sconosciuta',404);
 }catch(e){let m=String(e.message||e);if(/job amount exceeded/.test(m))return bad('Importo superiore al residuo fatturabile della commessa',409);if(/credit exceeded/.test(m))return bad('Nota di credito superiore al documento originale',409);if(/amount exceeded/.test(m))return bad('Importo superiore al residuo del documento',409);if(/invalid document/.test(m))return bad('Documento non registrato o non contabile',409);throw e}
}
