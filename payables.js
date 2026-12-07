const schema=["CREATE TABLE IF NOT EXISTS vs_supplier_bills(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,supplier_id TEXT NOT NULL,order_id TEXT,number TEXT NOT NULL,issued_on TEXT NOT NULL,due_on TEXT,net_cents INTEGER NOT NULL CHECK(net_cents>=0),vat_cents INTEGER NOT NULL CHECK(vat_cents>=0),description TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,supplier_id,number,issued_on))","CREATE TABLE IF NOT EXISTS vs_supplier_payments(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,bill_id TEXT NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),paid_on TEXT NOT NULL,method TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '')","CREATE INDEX IF NOT EXISTS vs_supplier_payments_idx ON vs_supplier_payments(tenant_id,bill_id)","CREATE TRIGGER IF NOT EXISTS vs_supplier_payment_guard BEFORE INSERT ON vs_supplier_payments BEGIN\n SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_supplier_bills WHERE tenant_id=NEW.tenant_id AND id=NEW.bill_id) THEN RAISE(ABORT,'invalid bill') END;\n SELECT CASE WHEN NEW.amount_cents+COALESCE((SELECT SUM(amount_cents) FROM vs_supplier_payments WHERE tenant_id=NEW.tenant_id AND bill_id=NEW.bill_id),0)>(SELECT net_cents+vat_cents FROM vs_supplier_bills WHERE tenant_id=NEW.tenant_id AND id=NEW.bill_id) THEN RAISE(ABORT,'payment exceeded') END;\nEND;","CREATE TABLE IF NOT EXISTS vs_client_tax(tenant_id TEXT NOT NULL,client_id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(tenant_id,client_id));"];
const ready=new WeakMap(),out=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}}),bad=(error,status=400)=>out({error},status);
const txt=(x,n=200)=>String(x??'').trim().slice(0,n),uid=()=>crypto.randomUUID();
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const money=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000?Math.round(x*100):null;
export async function payables(db,t,path,method,x){
 if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db);
 const q=(s,...a)=>db.prepare(s).bind(...a),rows=async(s,...a)=>(await q(s,...a).all()).results;
 const get=(table,key)=>q('SELECT * FROM '+table+' WHERE tenant_id=? AND id=?',t,key).first();
 try{
 if(path==='supplier-bills'&&method==='GET')return out({items:await rows('SELECT b.*,s.name supplier_name,COALESCE((SELECT SUM(p.amount_cents) FROM vs_supplier_payments p WHERE p.tenant_id=b.tenant_id AND p.bill_id=b.id),0) paid_cents FROM vs_supplier_bills b JOIN vs_suppliers s ON s.id=b.supplier_id AND s.tenant_id=b.tenant_id WHERE b.tenant_id=? ORDER BY b.issued_on DESC',t)});
 if(path==='supplier-bills'&&method==='POST'){
 const s=await get('vs_suppliers',x.supplier_id),net=money(x.net),vat=money(x.vat),number=txt(x.number,80),due=x.due_on||null;
 if(!s||net===null||vat===null||net+vat<=0||!number||!day(x.issued_on)||due&&(!day(due)||due<x.issued_on))return bad('Dati fattura non validi');
 if(x.order_id){const p=await get('vs_purchase_orders',x.order_id);if(!p||p.supplier_id!==s.id)return bad('Ordine non appartenente al fornitore');}
 const key=uid();await q('INSERT INTO vs_supplier_bills(id,tenant_id,supplier_id,order_id,number,issued_on,due_on,net_cents,vat_cents,description) VALUES(?,?,?,?,?,?,?,?,?,?)',key,t,s.id,x.order_id||null,number,x.issued_on,due,net,vat,txt(x.description,4000)).run();return out({id:key});
 }
 const m=path.match(/^supplier-bills\/([\w-]+)(?:\/payments)?$/);
 if(m){const b=await get('vs_supplier_bills',m[1]);if(!b)return bad('Fattura non trovata',404);
 if(method==='GET')return out({item:b,payments:await rows('SELECT * FROM vs_supplier_payments WHERE tenant_id=? AND bill_id=? ORDER BY paid_on',t,b.id)});
 if(method==='POST'&&path.endsWith('/payments')){const a=money(x.amount),key=txt(x.request_id,80);if(!a||!day(x.paid_on)||!['bonifico','contanti','carta','assegno','altro'].includes(x.method)||!/^[-\w]+$/.test(key))return bad('Pagamento non valido');const prev=await get('vs_supplier_payments',key);if(prev)return prev.bill_id===b.id&&prev.amount_cents===a?out({ok:true}):bad('Richiesta già utilizzata',409);await q('INSERT INTO vs_supplier_payments(id,tenant_id,bill_id,amount_cents,paid_on,method,notes) VALUES(?,?,?,?,?,?,?)',key,t,b.id,a,x.paid_on,x.method,txt(x.notes,1000)).run();return out({ok:true});}
 }
 if(path==='supplier-payments'&&method==='GET')return out({items:await rows('SELECT p.*,b.number,b.issued_on,s.name supplier_name FROM vs_supplier_payments p JOIN vs_supplier_bills b ON b.id=p.bill_id AND b.tenant_id=p.tenant_id JOIN vs_suppliers s ON s.id=b.supplier_id AND s.tenant_id=b.tenant_id WHERE p.tenant_id=? ORDER BY p.paid_on DESC',t)});
 const cm=path.match(/^client-tax\/([\w-]+)$/);
 if(cm){if(!await get('clients',cm[1]))return bad('Cliente non trovato',404);
 if(method==='GET'){const row=await q('SELECT data FROM vs_client_tax WHERE tenant_id=? AND client_id=?',t,cm[1]).first();return out({data:row?JSON.parse(row.data):{}})}
 if(method==='PATCH'){const data=Object.fromEntries(['vat','fiscal_code','street','zip','city','province','country','pec','sdi'].map(k=>[k,txt(x[k],200)]));if(data.country&&!/^[A-Z]{2}$/.test(data.country)||data.sdi&&!/^[A-Z0-9]{6,7}$/.test(data.sdi))return bad('Codice paese o destinatario non valido');await q('INSERT INTO vs_client_tax(tenant_id,client_id,data) VALUES(?,?,?) ON CONFLICT(tenant_id,client_id) DO UPDATE SET data=excluded.data',t,cm[1],JSON.stringify(data)).run();return out({ok:true})}
 }
 return bad('Operazione sconosciuta',404);
 }catch(e){if(/payment exceeded/.test(e.message))return bad('Pagamento superiore al residuo',409);if(/UNIQUE constraint/.test(e.message))return bad('Documento o movimento già registrato',409);throw e}
}