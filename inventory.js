const schema=["CREATE TABLE IF NOT EXISTS vs_suppliers(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,name TEXT NOT NULL,vat TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',address TEXT NOT NULL DEFAULT '',notes TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1)","CREATE TABLE IF NOT EXISTS vs_stock(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,sku TEXT NOT NULL,name TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('lastra','rimanenza','ferramenta','consumabile')),material TEXT NOT NULL DEFAULT '',width_mm REAL NOT NULL DEFAULT 0,height_mm REAL NOT NULL DEFAULT 0,thickness_mm REAL NOT NULL DEFAULT 0,location TEXT NOT NULL DEFAULT '',unit_cost_cents INTEGER NOT NULL CHECK(unit_cost_cents>=0),min_qty INTEGER NOT NULL DEFAULT 0 CHECK(min_qty>=0),parent_id TEXT,UNIQUE(tenant_id,sku))","CREATE TABLE IF NOT EXISTS vs_stock_moves(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,stock_id TEXT NOT NULL,job_id TEXT,kind TEXT NOT NULL CHECK(kind IN ('carico','scarico','riserva','rilascio','consumo')),qty INTEGER NOT NULL CHECK(qty>0),unit_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK(unit_cost_cents>=0),notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_stock_moves_idx ON vs_stock_moves(tenant_id,stock_id,job_id)","CREATE TABLE IF NOT EXISTS vs_purchase_orders(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,supplier_id TEXT NOT NULL,job_id TEXT,reference TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'bozza' CHECK(status IN ('bozza','ordinato','ricevuto','annullato')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,due_date TEXT)","CREATE TABLE IF NOT EXISTS vs_purchase_lines(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,order_id TEXT NOT NULL,stock_id TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>0),unit_cost_cents INTEGER NOT NULL CHECK(unit_cost_cents>=0),UNIQUE(tenant_id,order_id,stock_id))","CREATE INDEX IF NOT EXISTS vs_purchase_idx ON vs_purchase_orders(tenant_id,status)","CREATE TRIGGER IF NOT EXISTS vs_stock_move_guard BEFORE INSERT ON vs_stock_moves BEGIN\n SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_stock WHERE id=NEW.stock_id AND tenant_id=NEW.tenant_id) THEN RAISE(ABORT,'stock missing') END;\n SELECT CASE WHEN NEW.kind IN ('riserva','rilascio','consumo') AND NOT EXISTS(SELECT 1 FROM vs_jobs WHERE id=NEW.job_id AND tenant_id=NEW.tenant_id AND (NEW.kind='rilascio' OR status NOT IN ('completata','annullata'))) THEN RAISE(ABORT,'job invalid') END;\n SELECT CASE WHEN NEW.kind IN ('scarico','riserva') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'carico' THEN qty WHEN 'scarico' THEN -qty WHEN 'riserva' THEN -qty WHEN 'rilascio' THEN qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id),0) THEN RAISE(ABORT,'stock insufficient') END;\n SELECT CASE WHEN NEW.kind IN ('rilascio','consumo') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id AND job_id=NEW.job_id),0) THEN RAISE(ABORT,'reservation insufficient') END;\nEND;"];
schema.push("CREATE TRIGGER IF NOT EXISTS vs_stock_move_guard_v2 BEFORE INSERT ON vs_stock_moves BEGIN\n SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_stock WHERE id=NEW.stock_id AND tenant_id=NEW.tenant_id) THEN RAISE(ABORT,'stock missing') END;\n SELECT CASE WHEN NEW.kind IN ('riserva','rilascio','consumo') AND NOT EXISTS(SELECT 1 FROM vs_jobs WHERE id=NEW.job_id AND tenant_id=NEW.tenant_id AND (NEW.kind='rilascio' OR status NOT IN ('completata','annullata'))) THEN RAISE(ABORT,'job invalid') END;\n SELECT CASE WHEN NEW.kind IN ('scarico','riserva') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'carico' THEN qty WHEN 'scarico' THEN -qty WHEN 'riserva' THEN -qty WHEN 'rilascio' THEN qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id),0) THEN RAISE(ABORT,'stock insufficient') END;\n SELECT CASE WHEN NEW.kind IN ('rilascio','consumo') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id AND job_id=NEW.job_id),0) THEN RAISE(ABORT,'reservation insufficient') END;\nEND;","DROP TRIGGER IF EXISTS vs_stock_move_guard");
// Never recreate the legacy trigger on a later isolate.
schema.splice(schema.findIndex(s=>s.startsWith('CREATE TRIGGER IF NOT EXISTS vs_stock_move_guard ')),1);
schema.push("CREATE TABLE IF NOT EXISTS vs_material_requests(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,source_key TEXT NOT NULL,description TEXT NOT NULL,sku TEXT NOT NULL DEFAULT '',stock_id TEXT,qty INTEGER NOT NULL CHECK(qty>0),order_on TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'da_ordinare' CHECK(status IN ('da_ordinare','ordinato','ricevuto','annullato')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,job_id,source_key))");
schema.push("CREATE TABLE IF NOT EXISTS vs_stock_sale_prices(tenant_id TEXT NOT NULL,stock_id TEXT NOT NULL,sale_cents INTEGER NOT NULL CHECK(sale_cents>=0),PRIMARY KEY(tenant_id,stock_id))");
schema.push("CREATE TABLE IF NOT EXISTS vs_technical_stock_links(tenant_id TEXT NOT NULL,technical_id TEXT NOT NULL,stock_id TEXT NOT NULL,PRIMARY KEY(tenant_id,technical_id),UNIQUE(tenant_id,stock_id))");
schema.push("CREATE TABLE IF NOT EXISTS vs_stock_suppliers(tenant_id TEXT NOT NULL,stock_id TEXT NOT NULL,supplier_id TEXT NOT NULL,supplier_code TEXT NOT NULL DEFAULT '',unit_cost_cents INTEGER NOT NULL CHECK(unit_cost_cents>=0),PRIMARY KEY(tenant_id,stock_id))");
// Partial deliveries are append-only; each receipt line is also one stock movement.
schema.push(`CREATE TABLE IF NOT EXISTS vs_purchase_receipts(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,order_id TEXT NOT NULL,line_id TEXT NOT NULL,request_id TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>0),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,order_id,request_id,line_id))`,
`CREATE INDEX IF NOT EXISTS vs_purchase_receipts_line_idx ON vs_purchase_receipts(tenant_id,line_id)`,
`CREATE TRIGGER IF NOT EXISTS vs_purchase_receipt_guard BEFORE INSERT ON vs_purchase_receipts BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_purchase_lines l JOIN vs_purchase_orders p ON p.tenant_id=l.tenant_id AND p.id=l.order_id WHERE l.tenant_id=NEW.tenant_id AND l.id=NEW.line_id AND l.order_id=NEW.order_id AND p.status='ordinato' AND NEW.qty<=l.qty-COALESCE((SELECT SUM(r.qty) FROM vs_purchase_receipts r WHERE r.tenant_id=l.tenant_id AND r.line_id=l.id),0)) THEN RAISE(ABORT,'purchase receipt conflict') END;
END`,
`CREATE TRIGGER IF NOT EXISTS vs_purchase_receipt_apply AFTER INSERT ON vs_purchase_receipts BEGIN
 INSERT INTO vs_stock_moves(id,tenant_id,stock_id,kind,qty,unit_cost_cents,notes) SELECT NEW.id,NEW.tenant_id,l.stock_id,'carico',NEW.qty,l.unit_cost_cents,'Ricezione '||p.reference FROM vs_purchase_lines l JOIN vs_purchase_orders p ON p.tenant_id=l.tenant_id AND p.id=l.order_id WHERE l.tenant_id=NEW.tenant_id AND l.id=NEW.line_id;
 UPDATE vs_purchase_orders SET status='ricevuto' WHERE tenant_id=NEW.tenant_id AND id=NEW.order_id AND NOT EXISTS(SELECT 1 FROM vs_purchase_lines l WHERE l.tenant_id=NEW.tenant_id AND l.order_id=NEW.order_id AND l.qty>COALESCE((SELECT SUM(r.qty) FROM vs_purchase_receipts r WHERE r.tenant_id=l.tenant_id AND r.line_id=l.id),0));
END`);
const purchaseReceived=(line='l')=>`COALESCE((SELECT SUM(pr.qty) FROM vs_purchase_receipts pr WHERE pr.tenant_id=${line}.tenant_id AND pr.line_id=${line}.id),0)`;
schema.push("CREATE TABLE IF NOT EXISTS vs_stock_cuts(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,stock_id TEXT NOT NULL,job_id TEXT NOT NULL,request_json TEXT NOT NULL,result_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_stock_cuts_stock_idx ON vs_stock_cuts(tenant_id,stock_id)");
const ready=new WeakMap();
export async function inventoryReady(db){if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
// All quantities originate exclusively from stock movements. Existing prices and movements are preserved.
export function technicalStockStatements(db,t,technicalId){
 const q=(s,...a)=>db.prepare(s).bind(...a);
 const scope="a.tenant_id=?"+(technicalId?" AND a.id=?":"");
 const args=technicalId?[t,technicalId]:[t];
 return [
 q("INSERT INTO vs_stock(id,tenant_id,sku,name,kind,material,unit_cost_cents) SELECT lower(hex(randomblob(16))),a.tenant_id,a.code,a.name,'ferramenta',trim(a.category||' '||COALESCE(a.manufacturer,'')),0 FROM technical_accessories a WHERE "+scope+" AND NOT EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=a.tenant_id AND l.technical_id=a.id) AND NOT EXISTS(SELECT 1 FROM vs_stock s WHERE s.tenant_id=a.tenant_id AND lower(s.sku)=lower(a.code)) ON CONFLICT(tenant_id,sku) DO NOTHING",...args),
 q("INSERT INTO vs_stock_sale_prices(tenant_id,stock_id,sale_cents) SELECT a.tenant_id,s.id,CAST(round(a.price*100) AS INTEGER) FROM technical_accessories a JOIN vs_stock s ON s.tenant_id=a.tenant_id AND lower(s.sku)=lower(a.code) AND s.kind='ferramenta' WHERE "+scope+" AND a.price>0 AND a.price<=10000000 AND NOT EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=a.tenant_id AND (l.technical_id=a.id OR l.stock_id=s.id)) AND (SELECT COUNT(*) FROM vs_stock b WHERE b.tenant_id=a.tenant_id AND lower(b.sku)=lower(a.code))=1 ON CONFLICT(tenant_id,stock_id) DO NOTHING",...args),
 q("INSERT INTO vs_technical_stock_links(tenant_id,technical_id,stock_id) SELECT a.tenant_id,a.id,s.id FROM technical_accessories a JOIN vs_stock s ON s.tenant_id=a.tenant_id AND lower(s.sku)=lower(a.code) AND s.kind='ferramenta' WHERE "+scope+" AND (SELECT COUNT(*) FROM vs_stock b WHERE b.tenant_id=a.tenant_id AND lower(b.sku)=lower(a.code))=1 AND NOT EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=a.tenant_id AND (l.technical_id=a.id OR l.stock_id=s.id)) ON CONFLICT DO NOTHING",...args),
 q("UPDATE vs_stock SET sku=(SELECT a.code FROM vs_technical_stock_links l JOIN technical_accessories a ON a.tenant_id=l.tenant_id AND a.id=l.technical_id WHERE l.tenant_id=vs_stock.tenant_id AND l.stock_id=vs_stock.id),name=(SELECT a.name FROM vs_technical_stock_links l JOIN technical_accessories a ON a.tenant_id=l.tenant_id AND a.id=l.technical_id WHERE l.tenant_id=vs_stock.tenant_id AND l.stock_id=vs_stock.id) WHERE tenant_id=? AND EXISTS(SELECT 1 FROM vs_technical_stock_links l JOIN technical_accessories a ON a.tenant_id=l.tenant_id AND a.id=l.technical_id WHERE l.tenant_id=vs_stock.tenant_id AND l.stock_id=vs_stock.id"+(technicalId?" AND a.id=?":"")+" AND NOT EXISTS(SELECT 1 FROM vs_stock other WHERE other.tenant_id=a.tenant_id AND lower(other.sku)=lower(a.code) AND other.id<>vs_stock.id))",...args)
 ];
}
export async function syncTechnicalStock(db,t){await inventoryReady(db);const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='technical_accessories'").first();if(exists)await db.batch(technicalStockStatements(db,t));}

function materialNeeds(snapshot){
 let m;try{m=JSON.parse(snapshot).model}catch{return []}
 const needs=[];
 const add=(key,description,kind,quantity,extra={})=>{if(Number.isSafeInteger(quantity)&&quantity>0&&quantity<=1000000)needs.push({key,description:text(description,300),kind,quantity,...extra})};
 if(m?.type==='glass_quote'){
 for(const [i,o] of (m.quoteData?.items||[]).entries()){
 const n=Number(o.qty),w=Number(o.width),h=Number(o.height),d=Number(o.thickness);
 if(o.system==='materiale'){add('quote-'+i,[o.description,o.notes].filter(Boolean).join(' · '),['lastra','consumabile','ferramenta'].includes(o.stockKind)?o.stockKind:'ferramenta',n,{code:text(o.materialCode,80),stockId:text(o.stockId,80),w:Number(o.stockWidth)||0,h:Number(o.stockHeight)||0,d:Number(o.stockThickness)||0});continue;}
 if(![w,h,d].every(v=>Number.isFinite(v)&&v>0))continue;
 // Complex configurations are commercial assemblies, not a confirmed cutting list.
 const simple=o.system==='lastra'&&Number(o.panels||1)===1;
 add('quote-'+i,(o.description||'Vetro')+' · '+[o.glass,o.finish].filter(Boolean).join(' ')+' · '+w+' × '+h+' × '+d+' mm',simple?'lastra':'configurazione',n,{w,h,d,material:[o.glass,o.finish].filter(Boolean).join(' '),review:!simple});
 }
 }else for(const [i,o] of (m?.objects||[]).entries()){
 if(o.visualDetail)continue;
 if(['glass','mirror'].includes(o.kind)){
 const w=Number(o.w),h=Number(o.h),d=Number(o.d);if(![w,h,d].every(v=>Number.isFinite(v)&&v>0))continue;
 add('obj-'+i,(o.name||'Lastra')+' · '+w+' × '+h+' × '+d+' mm','lastra',1,{w,h,d,material:o.kind==='mirror'?'specchio':o.finish||'',review:!!o.curve});
 }else if(['accessory','profile'].includes(o.kind))add('obj-'+i,o.name||'Ferramenta','ferramenta',1,{code:text(o.technicalCode,80),review:o.kind==='profile'});
 }
 return needs;
}

const res=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
const bad=(s,status=400)=>res({error:s},status);
const id=()=>crypto.randomUUID(), text=(v,n=200)=>String(v??'').trim().slice(0,n);
const qty=v=>Number.isSafeInteger(v)&&v>0&&v<=1000000;
const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000000?Math.round(v*100):null;
const dim=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100000;
const date=v=>!v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
function sheetFits(s,w,h,d,rotate=true){return ['lastra','rimanenza'].includes(s.kind)&&s.thickness_mm===d&&((s.width_mm>=w&&s.height_mm>=h)||(rotate&&s.width_mm>=h&&s.height_mm>=w))}
function sheetRank(a,b){return Number(b.on_hand-b.reserved>0)-Number(a.on_hand-a.reserved>0)||Number(b.kind==='rimanenza')-Number(a.kind==='rimanenza')||a.width_mm*a.height_mm-b.width_mm*b.height_mm||String(a.sku).localeCompare(String(b.sku))}
export async function inventory(db,t,path,method,x){
 await inventoryReady(db);
 if(method==='GET'&&['stock','stock/quote-catalogue'].includes(path))await syncTechnicalStock(db,t);
 const q=(s,...a)=>db.prepare(s).bind(...a), rows=async(s,...a)=>(await q(s,...a).all()).results;
 const get=(table,key)=>q('SELECT * FROM '+table+' WHERE tenant_id=? AND id=?',t,key).first();
 const stock=key=>get('vs_stock',key), job=key=>get('vs_jobs',key);
 const balances="SELECT s.*,sp.sale_cents,tl.technical_id,COALESCE(SUM(CASE m.kind WHEN 'carico' THEN m.qty WHEN 'scarico' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END),0) on_hand,COALESCE(SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END),0) reserved FROM vs_stock s LEFT JOIN vs_technical_stock_links tl ON tl.tenant_id=s.tenant_id AND tl.stock_id=s.id LEFT JOIN vs_stock_sale_prices sp ON sp.tenant_id=s.tenant_id AND sp.stock_id=s.id LEFT JOIN vs_stock_moves m ON m.tenant_id=s.tenant_id AND m.stock_id=s.id WHERE s.tenant_id=? GROUP BY s.id ORDER BY s.name";
 try{
 const mm=path.match(/^stock\/materials\/([\w-]+)$/);
 if(mm){
 const j=await job(mm[1]);if(!j)return bad('Commessa non trovata',404);
 const needs=materialNeeds(j.quote_snapshot),items=await rows(balances,t),requests=await rows('SELECT * FROM vs_material_requests WHERE tenant_id=? AND job_id=?',t,j.id);
 const reservations=await rows("SELECT stock_id,SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END) reserved,SUM(CASE kind WHEN 'consumo' THEN qty ELSE 0 END) consumed FROM vs_stock_moves WHERE tenant_id=? AND job_id=? GROUP BY stock_id",t,j.id);
 const compatible=(n,s)=>n.kind==='lastra'?sheetFits(s,n.w,n.h,n.d):n.kind===s.kind;
 const norm=v=>String(v||'').trim().toLowerCase();
 const tracked=await rows("SELECT id,stock_id,qty FROM vs_stock_moves WHERE tenant_id=? AND job_id=? AND kind='riserva' AND id LIKE 'mat-%'",t,j.id);
 const suggested=needs.map(n=>{const candidates=items.filter(s=>compatible(n,s));if(n.kind==='lastra')candidates.sort(sheetRank);const match=!n.review?(candidates.find(s=>n.stockId&&s.id===n.stockId)||((n.kind!=='lastra'||n.stockId)&&n.code?candidates.find(s=>norm(s.sku)===norm(n.code)):null)):null;return {...n,candidates:candidates.map(s=>({id:s.id,sku:s.sku,name:s.name,kind:s.kind,material:s.material,w:s.width_mm,h:s.height_mm,d:s.thickness_mm,location:s.location,unit_cost_cents:s.unit_cost_cents,available:s.on_hand-s.reserved})),suggested:match?.id||null,reservation:tracked.find(v=>v.id==='mat-'+j.id+'-'+n.key)||null,request:requests.find(r=>r.source_key===n.key)||null}});
 if(method==='GET')return res({items:suggested,reservations,stock:items.map(s=>({id:s.id,sku:s.sku,name:s.name,unit_cost_cents:s.unit_cost_cents,available:s.on_hand-s.reserved})),closed:['completata','annullata'].includes(j.status)});
 if(method==='POST'){
 if(['completata','annullata'].includes(j.status))return bad('Commessa chiusa',409);
 const n=needs.find(n=>n.key===x.source_key);if(!n||!qty(x.qty)||!['reserve','order'].includes(x.action))return bad('Materiale o quantità non validi');
 const s=x.stock_id?items.find(s=>s.id===x.stock_id):null;if(x.stock_id&&!s)return bad('Articolo non trovato');
 if(s&&!compatible(n,s))return bad('Articolo non compatibile per categoria o dimensioni');
 if(x.action==='reserve'){
 if(!s||n.review||x.confirmed!==true||x.qty>n.quantity-(requests.find(r=>r.source_key===n.key&&r.status!=='annullato')?.qty||0))return bad('Conferma la compatibilità e la quantità del materiale');
 const key='mat-'+j.id+'-'+n.key;
 const old=await get('vs_stock_moves',key);if(old)return old.stock_id===s.id&&old.qty===x.qty?res({ok:true,already:true}):bad('Riserva già registrata: gestiscila nelle movimentazioni',409);
 await q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) VALUES(?,?,?,?,'riserva',?,?,?)",key,t,s.id,j.id,x.qty,s.unit_cost_cents,'Distinta '+n.description).run();return res({ok:true});
 }
 if(!date(x.order_on)||!x.order_on||x.qty>n.quantity-(tracked.find(v=>v.id==='mat-'+j.id+'-'+n.key)?.qty||0))return bad('Data o quantità non valide');
 const old=requests.find(r=>r.source_key===n.key);if(old&&old.status!=='da_ordinare'&&old.status!=='annullato')return bad('Materiale già ordinato o ricevuto',409);
 await q("INSERT INTO vs_material_requests(id,tenant_id,job_id,source_key,description,sku,stock_id,qty,order_on) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_jobs WHERE tenant_id=? AND id=? AND status NOT IN ('completata','annullata')) ON CONFLICT(tenant_id,job_id,source_key) DO UPDATE SET description=excluded.description,sku=excluded.sku,stock_id=excluded.stock_id,qty=excluded.qty,order_on=excluded.order_on,status='da_ordinare' WHERE vs_material_requests.status IN ('da_ordinare','annullato')",id(),t,j.id,n.key,n.description,s?.sku||n.code||'',s?.kind==='rimanenza'?null:s?.id||null,x.qty,x.order_on,t,j.id).run();return res({ok:true});
 }
 }
 if(path==='purchases/requests'&&method==='GET')return res({items:await rows("SELECT r.*,j.title job_title,c.name client_name FROM vs_material_requests r JOIN vs_jobs j ON j.tenant_id=r.tenant_id AND j.id=r.job_id JOIN clients c ON c.tenant_id=j.tenant_id AND c.id=j.client_id WHERE r.tenant_id=? AND j.status!='annullata' ORDER BY r.order_on,r.description",t)});
 if(path==='purchases/requests/bulk'&&method==='PATCH'){
 if(x.status!=='ordinato'||!Array.isArray(x.ids)||!x.ids.length||x.ids.length>500||new Set(x.ids).size!==x.ids.length||x.ids.some(v=>typeof v!=='string'||!/^[-\w]+$/.test(v)))return bad('Selezione non valida');
 const ids=JSON.stringify(x.ids);
 const result=await q("WITH eligible AS MATERIALIZED (SELECT r.id FROM vs_material_requests r JOIN vs_jobs j ON j.tenant_id=r.tenant_id AND j.id=r.job_id WHERE r.tenant_id=? AND r.id IN (SELECT value FROM json_each(?)) AND r.status='da_ordinare' AND j.status NOT IN ('completata','annullata')) UPDATE vs_material_requests SET status='ordinato' WHERE tenant_id=? AND id IN (SELECT id FROM eligible) AND (SELECT COUNT(*) FROM eligible)=? RETURNING id",t,ids,t,x.ids.length).run();
 return (result.results?.length||result.meta.changes)===x.ids.length?res({ok:true}):bad('Selezione modificata: aggiorna la lista',409);
 }
 const rm=path.match(/^purchases\/requests\/([\w-]+)$/);
 if(rm&&method==='PATCH'){
 const r=await get('vs_material_requests',rm[1]);if(!r)return bad('Richiesta non trovata',404);
 const status=x.status;if(!((r.status==='da_ordinare'&&['ordinato','annullato'].includes(status))||(r.status==='ordinato'&&['ricevuto','da_ordinare','annullato'].includes(status))))return bad('Transizione non consentita');
 if(status==='ricevuto'&&x.receive_stock===true){
 const s=r.stock_id&&await stock(r.stock_id),cost=money(x.unit_cost);
 if(!s||s.kind==='rimanenza'||cost===null)return bad('Articolo codificato e costo effettivo obbligatori');
 const key='req-receive-'+r.id;
 const result=await db.batch([q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) SELECT ?,tenant_id,stock_id,job_id,'carico',qty,?,? FROM vs_material_requests WHERE tenant_id=? AND id=? AND status='ordinato'",key,cost,'Ricezione richiesta '+r.description,t,r.id),q("UPDATE vs_material_requests SET status='ricevuto' WHERE tenant_id=? AND id=? AND status='ordinato' AND EXISTS(SELECT 1 FROM vs_stock_moves WHERE tenant_id=? AND id=?)",t,r.id,t,key)]);
 return result[1].meta.changes?res({ok:true}):bad('Ricezione già registrata o richiesta modificata',409);
 }
 const result=await q('UPDATE vs_material_requests SET status=? WHERE tenant_id=? AND id=? AND status=?',status,t,r.id,r.status).run();return result.meta.changes?res({ok:true}):bad('Richiesta modificata',409);
 }
 if(path==='stock/quote-catalogue'&&method==='GET')return res({items:(await rows(balances,t)).filter(s=>['ferramenta','consumabile','lastra'].includes(s.kind)).map(s=>({id:s.id,sku:s.sku,name:s.name,kind:s.kind,material:s.material,width_mm:s.width_mm,height_mm:s.height_mm,thickness_mm:s.thickness_mm,sale_cents:s.sale_cents,available:s.on_hand-s.reserved}))});
 const priceRoute=path.match(/^stock\/([\w-]+)\/sale-price$/);
 if(priceRoute&&method==='PATCH'){
 const s=await stock(priceRoute[1]);if(!s)return bad('Articolo non trovato',404);
 if(x.sale_price===null){await q('DELETE FROM vs_stock_sale_prices WHERE tenant_id=? AND stock_id=?',t,s.id).run();return res({ok:true})}
 const price=money(x.sale_price);if(price===null)return bad('Prezzo di vendita non valido');
 await q('INSERT INTO vs_stock_sale_prices(tenant_id,stock_id,sale_cents) VALUES(?,?,?) ON CONFLICT(tenant_id,stock_id) DO UPDATE SET sale_cents=excluded.sale_cents',t,s.id,price).run();return res({ok:true});
 }
 const supplierLink=path.match(/^stock\/supplier\/([\w-]+)$/);
 if(supplierLink&&method==='PATCH'){
 const s=await stock(supplierLink[1]);if(!s||s.kind==='rimanenza')return bad('Articolo non acquistabile',404);
 if(x.supplier_id===null){await q('DELETE FROM vs_stock_suppliers WHERE tenant_id=? AND stock_id=?',t,s.id).run();return res({ok:true})}
 const f=await get('vs_suppliers',x.supplier_id),cost=money(x.unit_cost);if(!f||!f.active||cost===null)return bad('Fornitore attivo e costo validi obbligatori');
 await q("INSERT INTO vs_stock_suppliers(tenant_id,stock_id,supplier_id,supplier_code,unit_cost_cents) VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,stock_id) DO UPDATE SET supplier_id=excluded.supplier_id,supplier_code=excluded.supplier_code,unit_cost_cents=excluded.unit_cost_cents",t,s.id,f.id,text(x.supplier_code,100),cost).run();return res({ok:true});
 }
 if(path==='stock/statistics'&&method==='POST'){
 const from=x.from,to=x.to;if(!from||!to||!date(from)||!date(to)||from>to)return bad('Periodo non valido');
 const category=x.category||'all',search=text(x.search,200).toLowerCase();
 if(!['all','lastra','rimanenza','ferramenta','consumabile'].includes(category))return bad('Categoria non valida');
 const items=(await rows(balances,t)).filter(s=>(category==='all'||s.kind===category)&&(!search||[s.name,s.sku,s.material,s.location].some(v=>String(v||'').toLowerCase().includes(search))));
 const ids=new Set(items.map(s=>s.id));
 const movements=(await rows("SELECT m.stock_id,s.name,s.sku,s.kind,SUM(CASE WHEN m.kind='consumo' THEN m.qty ELSE 0 END) consumed,SUM(CASE WHEN m.kind='consumo' THEN m.qty*m.unit_cost_cents ELSE 0 END) consumed_cents,SUM(CASE WHEN m.kind='scarico' THEN m.qty ELSE 0 END) removed,SUM(CASE WHEN m.kind='carico' THEN m.qty ELSE 0 END) loaded,SUM(CASE WHEN s.kind='rimanenza' AND m.kind='carico' AND m.notes LIKE 'Rimanenza da taglio%' THEN m.qty*m.unit_cost_cents ELSE 0 END) recovered_cents FROM vs_stock_moves m JOIN vs_stock s ON s.tenant_id=m.tenant_id AND s.id=m.stock_id WHERE m.tenant_id=? AND date(m.created_at) BETWEEN ? AND ? GROUP BY m.stock_id",t,from,to)).filter(m=>ids.has(m.stock_id));
 const history=await rows("SELECT stock_id,MAX(created_at) last_move FROM vs_stock_moves WHERE tenant_id=? GROUP BY stock_id",t);
 const categories=['lastra','rimanenza','ferramenta','consumabile'].map(kind=>{const a=items.filter(s=>s.kind===kind);return {kind,articles:a.length,pieces:a.reduce((n,s)=>n+s.on_hand,0),reserved:a.reduce((n,s)=>n+s.reserved,0),value_cents:a.reduce((n,s)=>n+s.on_hand*s.unit_cost_cents,0)}});
 const idle=items.filter(s=>s.on_hand>0&&!movements.some(m=>m.stock_id===s.id&&(m.consumed||m.removed))).map(s=>({sku:s.sku,name:s.name,kind:s.kind,qty:s.on_hand,value_cents:s.on_hand*s.unit_cost_cents,last_move:history.find(h=>h.stock_id===s.id)?.last_move||null})).sort((a,b)=>b.value_cents-a.value_cents);
 const recoveries=(await rows("SELECT m.stock_id,MIN(m.created_at) created_at,SUM(m.qty) recovered_qty,SUM(m.qty*m.unit_cost_cents) recovered_cents,p.sku parent_sku FROM vs_stock_moves m JOIN vs_stock s ON s.tenant_id=m.tenant_id AND s.id=m.stock_id LEFT JOIN vs_stock p ON p.tenant_id=s.tenant_id AND p.id=s.parent_id WHERE m.tenant_id=? AND s.kind='rimanenza' AND m.kind='carico' AND m.notes LIKE 'Rimanenza da taglio%' AND date(m.created_at) BETWEEN ? AND ? GROUP BY m.stock_id",t,from,to)).filter(m=>ids.has(m.stock_id)).map(m=>{const s=items.find(v=>v.id===m.stock_id);return {...m,sku:s.sku,name:s.name,w:s.width_mm,h:s.height_mm,d:s.thickness_mm,on_hand:s.on_hand,available:s.on_hand-s.reserved}});
 const monthly=(await rows("SELECT substr(m.created_at,1,7) month,m.stock_id,SUM(CASE WHEN m.kind='consumo' THEN m.qty*m.unit_cost_cents ELSE 0 END) consumed_cents,SUM(CASE WHEN s.kind='rimanenza' AND m.kind='carico' AND m.notes LIKE 'Rimanenza da taglio%' THEN m.qty*m.unit_cost_cents ELSE 0 END) recovered_cents,SUM(CASE WHEN m.kind='carico' AND m.notes NOT LIKE 'Rimanenza da taglio%' THEN m.qty*m.unit_cost_cents ELSE 0 END) loaded_cents FROM vs_stock_moves m JOIN vs_stock s ON s.tenant_id=m.tenant_id AND s.id=m.stock_id WHERE m.tenant_id=? AND date(m.created_at) BETWEEN ? AND ? GROUP BY month,m.stock_id",t,from,to)).filter(m=>ids.has(m.stock_id));
 const trend=new Map();for(const m of monthly){const v=trend.get(m.month)||{month:m.month,consumed_cents:0,recovered_cents:0,loaded_cents:0};for(const k of ['consumed_cents','recovered_cents','loaded_cents'])v[k]+=m[k];trend.set(m.month,v)}
 return res({categories,movements,idle,recoveries,trend:[...trend.values()].sort((a,b)=>a.month.localeCompare(b.month)),summary:{articles:items.length,available:items.reduce((a,s)=>a+s.on_hand-s.reserved,0),reserved:items.reduce((a,s)=>a+s.reserved,0),below_min:items.filter(s=>s.min_qty>0&&s.on_hand-s.reserved<s.min_qty).length,idle_value:idle.reduce((a,s)=>a+s.value_cents,0)},recovered_cents:movements.reduce((a,m)=>a+m.recovered_cents,0),consumed_cents:movements.reduce((a,m)=>a+m.consumed_cents,0)});
 }
 if(path==='stock/cut-candidates'&&method==='GET'){
 return res({items:(await rows(balances,t)).filter(s=>['lastra','rimanenza'].includes(s.kind)&&s.on_hand>s.reserved&&s.width_mm>0&&s.height_mm>0&&s.thickness_mm>0).sort(sheetRank).map(s=>({id:s.id,sku:s.sku,name:s.name,kind:s.kind,material:s.material,w:s.width_mm,h:s.height_mm,d:s.thickness_mm,qty:s.on_hand-s.reserved,location:s.location,cost:s.unit_cost_cents}))});
 }
 if(path==='stock/sheet-search'&&method==='POST'){
 const w=x.width_mm,h=x.height_mm,d=x.thickness_mm,rotate=x.rotate!==false,material=text(x.material,200).toLowerCase();
 if(![w,h,d].every(v=>dim(v)&&v>0))return bad('Misure e spessore obbligatori');
 const items=(await rows(balances,t)).filter(s=>sheetFits(s,w,h,d,rotate)&&s.on_hand-s.reserved>0&&(!material||String(s.material).toLowerCase().includes(material))).sort(sheetRank);
 return res({items:items.map(s=>({id:s.id,sku:s.sku,name:s.name,kind:s.kind,material:s.material,location:s.location,width_mm:s.width_mm,height_mm:s.height_mm,thickness_mm:s.thickness_mm,available:s.on_hand-s.reserved,unit_cost_cents:s.unit_cost_cents,rotation_required:!(s.width_mm>=w&&s.height_mm>=h),unused_area_mm2:s.width_mm*s.height_mm-w*h,utilization:Math.round(w*h/(s.width_mm*s.height_mm)*1000)/10}))});
 }
 if(path==='stock/reorder'&&method==='POST'){
 const s=await stock(x.stock_id),key=text(x.request_id,80);
 if(!s||s.kind==='rimanenza'||!key||!/^[\w-]+$/.test(key)||!qty(x.qty)||!date(x.due_date))return bad('Dati riordino non validi');
 const link=await q("SELECT l.*,f.active FROM vs_stock_suppliers l JOIN vs_suppliers f ON f.tenant_id=l.tenant_id AND f.id=l.supplier_id WHERE l.tenant_id=? AND l.stock_id=?",t,s.id).first();
 if(!link||!link.active)return bad('Associa un fornitore attivo');
 const old=await get('vs_purchase_orders',key);
 if(old){const line=await q('SELECT * FROM vs_purchase_lines WHERE tenant_id=? AND order_id=? AND stock_id=?',t,key,s.id).first();return line&&line.qty===x.qty?res({id:key,already:true}):bad('Identificativo già utilizzato',409)}
 const guard="EXISTS(SELECT 1 FROM vs_stock s JOIN vs_stock_suppliers l ON l.tenant_id=s.tenant_id AND l.stock_id=s.id JOIN vs_suppliers f ON f.tenant_id=l.tenant_id AND f.id=l.supplier_id AND f.active=1 WHERE s.tenant_id=? AND s.id=? AND l.supplier_id=? AND s.min_qty-COALESCE((SELECT SUM(CASE m.kind WHEN 'carico' THEN m.qty WHEN 'scarico' THEN -m.qty WHEN 'riserva' THEN -m.qty WHEN 'rilascio' THEN m.qty ELSE 0 END) FROM vs_stock_moves m WHERE m.tenant_id=s.tenant_id AND m.stock_id=s.id),0)-COALESCE((SELECT SUM(pl.qty-COALESCE((SELECT SUM(pr.qty) FROM vs_purchase_receipts pr WHERE pr.tenant_id=pl.tenant_id AND pr.line_id=pl.id),0)) FROM vs_purchase_lines pl JOIN vs_purchase_orders po ON po.tenant_id=pl.tenant_id AND po.id=pl.order_id WHERE pl.tenant_id=s.tenant_id AND pl.stock_id=s.id AND po.status IN ('bozza','ordinato')),0)>=? AND NOT EXISTS(SELECT 1 FROM vs_material_requests r JOIN vs_jobs j ON j.tenant_id=r.tenant_id AND j.id=r.job_id WHERE r.tenant_id=s.tenant_id AND r.stock_id=s.id AND r.status IN ('da_ordinare','ordinato') AND j.status NOT IN ('completata','annullata')))";
 const result=await db.batch([q("INSERT INTO vs_purchase_orders(id,tenant_id,supplier_id,reference,due_date) SELECT ?,?,?,?,? WHERE "+guard,key,t,link.supplier_id,'Riordino '+s.sku,x.due_date||null,t,s.id,link.supplier_id,x.qty),q("INSERT INTO vs_purchase_lines(id,tenant_id,order_id,stock_id,qty,unit_cost_cents) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_purchase_orders WHERE tenant_id=? AND id=? AND status='bozza')",id(),t,key,s.id,x.qty,link.unit_cost_cents,t,key)]);
 return result[0].meta.changes?res({id:key}):bad('Fabbisogno modificato o richiesta già presente: aggiorna la lista',409);
 }
 if(path==='stock/reorder'&&method==='GET'){
 const items=await rows(balances,t),links=await rows("SELECT l.*,f.name supplier_name,f.active FROM vs_stock_suppliers l JOIN vs_suppliers f ON f.tenant_id=l.tenant_id AND f.id=l.supplier_id WHERE l.tenant_id=?",t);
 const incoming=await rows("SELECT l.stock_id,SUM(CASE WHEN p.status='ordinato' THEN l.qty-COALESCE((SELECT SUM(pr.qty) FROM vs_purchase_receipts pr WHERE pr.tenant_id=l.tenant_id AND pr.line_id=l.id),0) ELSE 0 END) incoming,SUM(CASE WHEN p.status='bozza' THEN l.qty ELSE 0 END) draft FROM vs_purchase_lines l JOIN vs_purchase_orders p ON p.tenant_id=l.tenant_id AND p.id=l.order_id WHERE l.tenant_id=? AND p.status IN ('bozza','ordinato') GROUP BY l.stock_id",t);
 const requests=await rows("SELECT r.stock_id,SUM(r.qty) qty FROM vs_material_requests r JOIN vs_jobs j ON j.tenant_id=r.tenant_id AND j.id=r.job_id WHERE r.tenant_id=? AND r.status IN ('da_ordinare','ordinato') AND j.status NOT IN ('completata','annullata') AND r.stock_id IS NOT NULL GROUP BY r.stock_id",t);
 return res({items:items.filter(s=>s.kind!=='rimanenza').map(s=>{const p=incoming.find(v=>v.stock_id===s.id),request=requests.find(v=>v.stock_id===s.id)?.qty||0,link=links.find(v=>v.stock_id===s.id),available=s.on_hand-s.reserved,need=Math.max(0,s.min_qty-available-(p?.incoming||0)-(p?.draft||0));return {id:s.id,sku:s.sku,name:s.name,available,min_qty:s.min_qty,incoming:p?.incoming||0,draft:p?.draft||0,requests:request,suggested:request?0:need,review:request>0&&need>0,supplier:link||null,unit_cost_cents:s.unit_cost_cents}}).filter(s=>s.available<s.min_qty||s.incoming||s.draft||s.requests)});
 }
 const article=path.match(/^stock\/article\/([\w-]+)$/);
 if(article){
 const s=await stock(article[1]);if(!s)return bad('Articolo non trovato',404);
 if(method==='GET'){
 const item=(await rows(balances,t)).find(v=>v.id===s.id);
 const moves=await rows("SELECT m.*,j.title job_title FROM vs_stock_moves m LEFT JOIN vs_jobs j ON j.tenant_id=m.tenant_id AND j.id=m.job_id WHERE m.tenant_id=? AND m.stock_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT 200",t,s.id);
 const reservations=await rows("SELECT m.job_id,j.title job_title,j.status,SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END) qty FROM vs_stock_moves m JOIN vs_jobs j ON j.tenant_id=m.tenant_id AND j.id=m.job_id WHERE m.tenant_id=? AND m.stock_id=? GROUP BY m.job_id HAVING SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END)>0",t,s.id);
 const orders=await rows("SELECT p.id,p.reference,p.status,p.due_date,f.name supplier_name,l.qty,l.unit_cost_cents,CASE WHEN p.status='ricevuto' THEN l.qty ELSE COALESCE((SELECT SUM(pr.qty) FROM vs_purchase_receipts pr WHERE pr.tenant_id=l.tenant_id AND pr.line_id=l.id),0) END received_qty FROM vs_purchase_lines l JOIN vs_purchase_orders p ON p.tenant_id=l.tenant_id AND p.id=l.order_id JOIN vs_suppliers f ON f.tenant_id=p.tenant_id AND f.id=p.supplier_id WHERE l.tenant_id=? AND l.stock_id=? ORDER BY p.created_at DESC LIMIT 200",t,s.id);
 const requests=await rows("SELECT r.id,r.description,r.qty,r.status,r.order_on,j.title job_title FROM vs_material_requests r JOIN vs_jobs j ON j.tenant_id=r.tenant_id AND j.id=r.job_id WHERE r.tenant_id=? AND r.stock_id=? AND j.status!='annullata' ORDER BY r.order_on DESC LIMIT 200",t,s.id);
 const supplier=await q('SELECT l.*,f.name supplier_name,f.active FROM vs_stock_suppliers l JOIN vs_suppliers f ON f.tenant_id=l.tenant_id AND f.id=l.supplier_id WHERE l.tenant_id=? AND l.stock_id=?',t,s.id).first();const cuts=(await rows("SELECT v.*,j.title job_title FROM vs_stock_cuts v JOIN vs_jobs j ON j.tenant_id=v.tenant_id AND j.id=v.job_id WHERE v.tenant_id=? AND v.stock_id=? ORDER BY v.created_at DESC,v.id DESC LIMIT 200",t,s.id)).map(c=>{const r=JSON.parse(c.result_json),p=JSON.parse(c.request_json);return {id:c.id,job_id:c.job_id,job_title:c.job_title,created_at:c.created_at,recovery_cents:r.recovery_cents,cost_cents:r.cost_cents,remnants:p.remnants.map((v,i)=>({id:r.ids[i],sku:v.sku,w:v.w,h:v.h,x:v.x,y:v.y}))}});
 return res({item,moves,reservations,orders,requests,supplier,cuts});
 }
 if(method==='PATCH'){
 const link=await q('SELECT technical_id FROM vs_technical_stock_links WHERE tenant_id=? AND stock_id=?',t,s.id).first();
 const sku=text(x.sku??s.sku,80),name=text(x.name??s.name,200),material=text(x.material??s.material),loc=text(x.location??s.location),min=x.min_qty??s.min_qty,cost=x.unit_cost===undefined?s.unit_cost_cents:money(x.unit_cost);
 const w=x.width_mm??s.width_mm,h=x.height_mm??s.height_mm,d=x.thickness_mm??s.thickness_mm;
 if(!sku||!name||cost===null||!Number.isSafeInteger(min)||min<0||![w,h,d].every(dim))return bad('Dati articolo non validi');
 if(link&&(sku!==s.sku||name!==s.name))return bad('Modifica codice e nome dalla libreria tecnica',409);
 if(x.kind!==undefined&&x.kind!==s.kind)return bad('Categoria non modificabile',409);
 if(['lastra','rimanenza'].includes(s.kind)&&(!w||!h||!d||!material))return bad('Materiale e misure obbligatori');
 if((w!==s.width_mm||h!==s.height_mm||d!==s.thickness_mm||material!==s.material)&&['lastra','rimanenza'].includes(s.kind)){
 const used=await q('SELECT id FROM vs_stock_moves WHERE tenant_id=? AND stock_id=? LIMIT 1',t,s.id).first();if(used)return bad('Articolo già movimentato: crea un nuovo codice per misure o materiale differenti',409);
 }
 if(await q('SELECT id FROM vs_stock WHERE tenant_id=? AND lower(sku)=lower(?) AND id<>?',t,sku,s.id).first())return bad('Codice già presente',409);
 const sale=x.sale_price==null?null:money(x.sale_price);if(x.sale_price!=null&&sale===null)return bad('Prezzo vendita non valido');
 const statements=[q('UPDATE vs_stock SET sku=?,name=?,material=?,location=?,min_qty=?,unit_cost_cents=?,width_mm=?,height_mm=?,thickness_mm=? WHERE tenant_id=? AND id=?',sku,name,material,loc,min,cost,w,h,d,t,s.id)];
 if(Object.hasOwn(x,'sale_price'))statements.push(sale===null?q('DELETE FROM vs_stock_sale_prices WHERE tenant_id=? AND stock_id=?',t,s.id):q('INSERT INTO vs_stock_sale_prices(tenant_id,stock_id,sale_cents) VALUES(?,?,?) ON CONFLICT(tenant_id,stock_id) DO UPDATE SET sale_cents=excluded.sale_cents',t,s.id,sale));
 await db.batch(statements);return res({ok:true});
 }
 }
 if(path==='stock'&&method==='GET')return res({items:await rows(balances,t)});
 if(path==='suppliers'&&method==='GET')return res({items:await rows('SELECT * FROM vs_suppliers WHERE tenant_id=? ORDER BY name',t)});
 if(path==='suppliers'&&method==='POST'){if(!text(x.name))return bad('Ragione sociale obbligatoria');const key=id();await q('INSERT INTO vs_suppliers(id,tenant_id,name,vat,email,phone,address,notes) VALUES(?,?,?,?,?,?,?,?)',key,t,text(x.name),text(x.vat,40),text(x.email),text(x.phone,50),text(x.address,400),text(x.notes,2000)).run();return res({id:key})}
 const sm=path.match(/^suppliers\/([\w-]+)$/);
 if(sm&&method==='PATCH'){const s=await get('vs_suppliers',sm[1]);if(!s)return bad('Fornitore non trovato',404);const v={...s,...x};if(!text(v.name))return bad('Nome obbligatorio');await q('UPDATE vs_suppliers SET name=?,vat=?,email=?,phone=?,address=?,notes=?,active=? WHERE tenant_id=? AND id=?',text(v.name),text(v.vat,40),text(v.email),text(v.phone,50),text(v.address,400),text(v.notes,2000),v.active?1:0,t,s.id).run();return res({ok:true})}
 if(path==='stock/import'&&method==='POST'){
 await syncTechnicalStock(db,t);
 if(!Array.isArray(x.items)||!x.items.length||x.items.length>5000)return bad('Importazione: da 1 a 5000 righe');
 const existing=await rows('SELECT sku FROM vs_stock WHERE tenant_id=?',t),known=new Set(existing.map(s=>s.sku.trim().toLowerCase())),seen=new Set(),valid=[],report=[];
 for(const [i,v] of x.items.entries()){
 const row=i+2,sku=typeof v?.sku==='string'?v.sku.trim():'',name=typeof v?.name==='string'?v.name.trim():'',kind=v?.kind,cost=money(v?.unit_cost),sale=v?.sale_price==null?null:money(v.sale_price),w=v?.width_mm??0,h=v?.height_mm??0,d=v?.thickness_mm??0,min=v?.min_qty??0,initial=v?.initial_qty??0;
 let issue='';
 if(!sku||sku.length>60||!name||name.length>200||!['lastra','ferramenta','consumabile'].includes(kind)||cost===null||v.sale_price!=null&&sale===null||![w,h,d].every(dim)||!Number.isSafeInteger(min)||min<0||!Number.isSafeInteger(initial)||initial<0||initial>1000000)issue='Dati non validi';
 else if(kind==='lastra'&&(!w||!h||!d||!text(v.material)))issue='Materiale e misure obbligatori per le lastre';
 else if(seen.has(sku.toLowerCase()))issue='Codice duplicato nel file';
 if(sku)seen.add(sku.toLowerCase());
 if(issue){report.push({row,sku,status:'error',message:issue});continue}
 if(known.has(sku.toLowerCase())){report.push({row,sku,status:'skip',message:'Articolo già presente: nessuna modifica'});continue}
 valid.push({row,sku,name,kind,cost,sale,w,h,d,min,initial,material:text(v.material),location:text(v.location)});report.push({row,sku,status:'ready',message:'Nuovo articolo'});
 }
 if(x.confirmed!==true)return res({report,ready:valid.length,skipped:report.filter(r=>r.status==='skip').length,errors:report.filter(r=>r.status==='error').length});
 if(report.some(r=>r.status==='error'))return bad('Correggi gli errori prima di importare');
 if(valid.length>40)return bad('Conferma al massimo 40 nuovi articoli per blocco');
 const statements=[];
 for(const v of valid){
 const key=id();
 statements.push(q("INSERT INTO vs_stock(id,tenant_id,sku,name,kind,material,width_mm,height_mm,thickness_mm,location,unit_cost_cents,min_qty) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM vs_stock WHERE tenant_id=? AND lower(sku)=lower(?))",key,t,v.sku,v.name,v.kind,v.material,v.w,v.h,v.d,v.location,v.cost,v.min,t,v.sku));
 if(v.sale!==null)statements.push(q("INSERT INTO vs_stock_sale_prices(tenant_id,stock_id,sale_cents) SELECT tenant_id,id,? FROM vs_stock WHERE tenant_id=? AND id=?",v.sale,t,key));
 if(v.initial>0)statements.push(q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,kind,qty,unit_cost_cents,notes) SELECT ?,tenant_id,id,'carico',?,unit_cost_cents,'Giacenza iniziale da importazione' FROM vs_stock WHERE tenant_id=? AND id=?",id(),v.initial,t,key));
 }
 if(statements.length)await db.batch(statements);
 return res({ok:true,report,processed:valid.length});
 }
 if(path==='stock'&&method==='POST'){
  const kind=x.kind,sku=text(x.sku,60),name=text(x.name),cost=money(x.unit_cost),w=x.width_mm??0,h=x.height_mm??0,d=x.thickness_mm??0,min=x.min_qty??0;
  if(!sku||!name||!['lastra','rimanenza','ferramenta','consumabile'].includes(kind)||cost===null||![w,h,d].every(dim)||!Number.isSafeInteger(min)||min<0)return bad('Dati articolo non validi');
  if(['lastra','rimanenza'].includes(kind)&&(!w||!h||!d||!text(x.material)))return bad('Materiale e misure obbligatori');
  if(kind==='rimanenza')return bad('Registra la rimanenza mediante la lavorazione di una lastra');
  const sale=x.sale_price==null?null:money(x.sale_price);if(x.sale_price!=null&&sale===null)return bad('Prezzo di vendita non valido');
 const key=id();await db.batch([q('INSERT INTO vs_stock(id,tenant_id,sku,name,kind,material,width_mm,height_mm,thickness_mm,location,unit_cost_cents,min_qty) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',key,t,sku,name,kind,text(x.material),w,h,d,text(x.location),cost,min),...(sale===null?[]:[q('INSERT INTO vs_stock_sale_prices(tenant_id,stock_id,sale_cents) VALUES(?,?,?)',t,key,sale)])]);return res({id:key})
 }
 if(path==='stock/moves'&&method==='GET')return res({items:await rows('SELECT m.*,s.name stock_name,j.title job_title FROM vs_stock_moves m JOIN vs_stock s ON s.id=m.stock_id AND s.tenant_id=m.tenant_id LEFT JOIN vs_jobs j ON j.id=m.job_id AND j.tenant_id=m.tenant_id WHERE m.tenant_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT 500',t)});
 if(path==='stock/reservations'&&method==='GET')return res({items:await rows("SELECT m.stock_id,m.job_id,s.name stock_name,j.title job_title,SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END) qty FROM vs_stock_moves m JOIN vs_stock s ON s.id=m.stock_id AND s.tenant_id=m.tenant_id JOIN vs_jobs j ON j.id=m.job_id AND j.tenant_id=m.tenant_id WHERE m.tenant_id=? GROUP BY m.stock_id,m.job_id HAVING SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END)>0",t)});
 const consume=path.match(/^stock\/materials\/([\w-]+)\/consume$/);
 if(consume&&method==='POST'){
 const j=await job(consume[1]);if(!j||['completata','annullata'].includes(j.status))return bad('Commessa non disponibile',409);
 const s=await stock(x.stock_id),key=text(x.request_id,80);
 if(!s||!qty(x.qty)||!key||!/^[\w-]+$/.test(key)||x.confirmed!==true)return bad('Conferma materiale e consumo effettivo');
 const existing=await get('vs_stock_moves',key);if(existing)return existing.job_id===j.id&&existing.stock_id===s.id&&existing.kind==='consumo'&&existing.qty===x.qty?res({ok:true,already:true}):bad('Identificativo già utilizzato',409);
 const unit=money(x.unit_cost);if(unit===null)return bad('Conferma il costo unitario effettivo');const cost=unit*x.qty;if(!Number.isSafeInteger(cost))return bad('Costo non valido');
 await db.batch([q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) VALUES(?,?,?,?,'consumo',?,?,?)",key,t,s.id,j.id,x.qty,unit,'Consumo effettivo da commessa'),...(cost>0?[q("INSERT INTO vs_job_costs(id,tenant_id,job_id,kind,description,amount_cents,incurred_on) VALUES(?,?,?,'materiali',?,?,date('now'))",key,t,j.id,s.name+' × '+x.qty,cost)]:[])]);
 return res({ok:true,cost_cents:cost});
 }
 const quick=path.match(/^stock\/quick\/([\w-]+)$/);
 if(quick){
 const s=await stock(quick[1]);if(!s)return bad('Articolo non trovato',404);
 const balanceSql="SELECT COALESCE(SUM(CASE kind WHEN 'carico' THEN qty WHEN 'scarico' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END),0) on_hand,COALESCE(SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END),0) reserved FROM vs_stock_moves WHERE tenant_id=? AND stock_id=?";
 const current=await q(balanceSql,t,s.id).first();
 if(method==='GET')return res({item:{id:s.id,sku:s.sku,name:s.name,kind:s.kind,material:s.material,location:s.location,width_mm:s.width_mm,height_mm:s.height_mm,thickness_mm:s.thickness_mm,...current}});
 if(method==='POST'){
 const key=text(x.request_id,80),action=x.action,reason=text(x.reason,500);
 if(!key||!/^[\w-]+$/.test(key)||!['carico','scarico','inventario'].includes(action)||!Number.isSafeInteger(x.quantity)||x.quantity<0||x.quantity>1000000||!reason||!Number.isSafeInteger(x.expected_on_hand)||!Number.isSafeInteger(x.expected_reserved))return bad('Quantità, causale e giacenza di riferimento obbligatorie');
 const label=(action==='inventario'?'Rettifica inventario: '+x.expected_on_hand+' → '+x.quantity+' pz · ': 'Movimento rapido · ')+reason;
 const delta=action==='inventario'?x.quantity-x.expected_on_hand:action==='carico'?x.quantity:-x.quantity;
 const kind=delta>0?'carico':'scarico',amount=Math.abs(delta);
 const existing=await get('vs_stock_moves',key);
 if(existing)return existing.stock_id===s.id&&existing.kind===kind&&existing.qty===amount&&existing.notes===label?res({ok:true,already:true}):bad('Identificativo già utilizzato',409);
 if(current.on_hand!==x.expected_on_hand||current.reserved!==x.expected_reserved)return bad('Giacenza modificata da un altro operatore: aggiorna e ricontrolla',409);
 if(action!=='inventario'&&!amount)return bad('Quantità maggiore di zero obbligatoria');
 if(current.on_hand+delta<current.reserved)return bad('Quantità insufficiente: il materiale riservato deve essere preservato',409);
 if(!amount)return res({ok:true,unchanged:true});
 const result=await q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,kind,qty,unit_cost_cents,notes) SELECT ?,s.tenant_id,s.id,?,?,s.unit_cost_cents,? FROM vs_stock s CROSS JOIN ("+balanceSql+") b WHERE s.tenant_id=? AND s.id=? AND b.on_hand=? AND b.reserved=? AND b.on_hand+?>=b.reserved",key,kind,amount,label,t,s.id,t,s.id,x.expected_on_hand,x.expected_reserved,delta).run();
 return result.meta.changes?res({ok:true}):bad('Giacenza modificata: aggiorna e ricontrolla',409);
 }
 }
 if(path==='stock/moves'&&method==='POST'){
  const s=await stock(x.stock_id),kind=x.kind,jid=x.job_id||null,key=text(x.request_id,80);
  if(!s||!qty(x.qty)||!key||!/^[\w-]+$/.test(key)||!['carico','scarico','riserva','rilascio','consumo'].includes(kind))return bad('Movimento non valido');
  if(['riserva','rilascio','consumo'].includes(kind)&&!jid)return bad('Commessa obbligatoria');
  if(jid&&!await job(jid))return bad('Commessa non trovata');
  const movement=id();const cost=s.unit_cost_cents*x.qty;if(!Number.isSafeInteger(cost))return bad('Importo non valido');
  const existing=await get('vs_stock_moves',key);if(existing)return existing.stock_id===s.id&&existing.job_id===jid&&existing.kind===kind&&existing.qty===x.qty?res({ok:true,id:existing.id}):bad('Identificativo già utilizzato per un altro movimento',409);
  const statements=[q('INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) VALUES(?,?,?,?,?,?,?,?)',key,t,s.id,jid,kind,x.qty,s.unit_cost_cents,text(x.notes,2000))];
  if(kind==='consumo'&&cost>0)statements.push(q("INSERT INTO vs_job_costs(id,tenant_id,job_id,kind,description,amount_cents,incurred_on) VALUES(?,?,?,'materiali',?,?,date('now'))",movement,t,jid,s.name+' × '+x.qty,cost));
  await db.batch(statements);return res({ok:true,id:key})
 }
 if(path==='stock/remnants'&&method==='POST'){
 if(typeof x.stock_id!=='string'||typeof x.job_id!=='string'||!x.stock_id||!x.job_id)return bad('Lastra e commessa obbligatorie');
 const s=await stock(x.stock_id),key=text(x.request_id,80),jid=x.job_id,j=await job(jid);
 if(!s||!['lastra','rimanenza'].includes(s.kind)||!key||!/^[\w-]+$/.test(key)||!j)return bad('Lastra o commessa non valida');
 const legacy=!Array.isArray(x.remnants),remnants=legacy?[{sku:x.sku,width_mm:x.width_mm,height_mm:x.height_mm,location:x.location,name:x.name}]:x.remnants;
 if(!remnants.length||remnants.length>8||remnants.some(r=>!r||typeof r!=='object'||Array.isArray(r)))return bad('Da una a otto rimanenze valide per taglio');
 if(!legacy&&x.confirmed!==true)return bad('Conferma le misure e la riutilizzabilità dei residui');
 // The request fingerprint uses submitted values rather than mutable article defaults.
 const signature=JSON.stringify({stock_id:s.id,job_id:jid,legacy,unit_cost:legacy||x.unit_cost===undefined?null:x.unit_cost,remnants:remnants.map(r=>({sku:text(r.sku,60),w:r.width_mm,h:r.height_mm,x:legacy?null:r.x_mm,y:legacy?null:r.y_mm,location:text(r.location),name:text(r.name)}))});
 const replay=async()=>{const cut=await get('vs_stock_cuts',key);return cut?(cut.request_json===signature?res({...JSON.parse(cut.result_json),already:true}):bad('Identificativo già utilizzato per un taglio differente',409)):null};
 const saved=await replay();if(saved)return saved;
 const existing=await get('vs_stock_moves',key);
 // Old cuts had no durable payload; never execute them again.
 if(existing)return existing.stock_id===s.id&&existing.job_id===jid&&existing.kind==='consumo'&&existing.notes.startsWith('Taglio con rimanenza')?res({ok:true,already:true,legacy:true}):bad('Identificativo già utilizzato',409);
 if(['completata','annullata'].includes(j.status))return bad('Commessa chiusa',409);
 const clean=remnants.map(r=>({sku:text(r.sku,60),w:r.width_mm,h:r.height_mm,location:text(r.location)||s.location,name:text(r.name)||'Rimanenza '+s.name,x:r.x_mm,y:r.y_mm}));
 if(new Set(clean.map(r=>r.sku.toLowerCase())).size!==clean.length||clean.some(r=>!r.sku||![r.w,r.h].every(v=>dim(v)&&v>0)))return bad('Codici e misure dei residui non validi');
 if(legacy){const r=clean[0];if(!((r.w<=s.width_mm&&r.h<=s.height_mm)||(r.h<=s.width_mm&&r.w<=s.height_mm)))return bad('Rimanenza non compatibile')}
 else{
 if(clean.some(r=>![r.x,r.y].every(v=>dim(v)&&v>=0)||r.x+r.w>s.width_mm||r.y+r.h>s.height_mm))return bad('Rimanenza fuori dai limiti della lastra');
 for(let i=0;i<clean.length;i++)for(let k=i+1;k<clean.length;k++){const a=clean[i],b=clean[k];if(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)return bad('Rimanenze sovrapposte')}
 }
 const area=s.width_mm*s.height_mm,total=clean.reduce((a,r)=>a+r.w*r.h,0);
 if(!area||total>=area)return bad('La superficie recuperata deve essere inferiore alla lastra originale');
 const unit=legacy||x.unit_cost===undefined?s.unit_cost_cents:money(x.unit_cost);if(unit===null)return bad('Costo lastra non valido');
 const recovery=Math.round(unit*total/area),used=unit-recovery,created=[];
 let allocated=0;
 const stm=[q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) VALUES(?,?,?,?,'consumo',1,?,?)",key,t,s.id,jid,unit,'Taglio con rimanenza '+clean.map(r=>r.sku).join(', '))];
 for(const [i,r] of clean.entries()){
 const nid=id(),value=i===clean.length-1?recovery-allocated:Math.min(recovery-allocated,Math.round(unit*r.w*r.h/area));allocated+=value;created.push(nid);
 stm.push(q("INSERT INTO vs_stock(id,tenant_id,sku,name,kind,material,width_mm,height_mm,thickness_mm,location,unit_cost_cents,parent_id) VALUES(?,?,?,?,'rimanenza',?,?,?,?,?,?,?)",nid,t,r.sku,r.name,s.material,r.w,r.h,s.thickness_mm,r.location,value,s.id),q("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty,unit_cost_cents,notes) VALUES(?,?,?,?,'carico',1,?,?)",id(),t,nid,jid,value,'Rimanenza da taglio '+s.sku+(legacy?'':' · X '+r.x+' Y '+r.y)));
 }
 if(used>0)stm.push(q("INSERT INTO vs_job_costs(id,tenant_id,job_id,kind,description,amount_cents,incurred_on) VALUES(?,?,?,'materiali',?,?,date('now'))",id(),t,jid,'Taglio '+s.name+' al netto delle rimanenze',used));
 const result={ok:true,id:created[0],ids:created,recovery_cents:recovery,cost_cents:used};
 stm.push(q('INSERT INTO vs_stock_cuts(id,tenant_id,stock_id,job_id,request_json,result_json) VALUES(?,?,?,?,?,?)',key,t,s.id,jid,signature,JSON.stringify(result)));
 try{await db.batch(stm)}catch(e){const previous=await replay();if(previous)return previous;throw e}
 return res(result);
 }
 if(path==='purchases'&&method==='GET')return res({items:await rows('SELECT p.*,s.name supplier_name,j.title job_title,COALESCE((SELECT SUM(l.qty) FROM vs_purchase_lines l WHERE l.tenant_id=p.tenant_id AND l.order_id=p.id),0) ordered_qty,CASE WHEN p.status=\'ricevuto\' THEN COALESCE((SELECT SUM(l.qty) FROM vs_purchase_lines l WHERE l.tenant_id=p.tenant_id AND l.order_id=p.id),0) ELSE COALESCE((SELECT SUM(r.qty) FROM vs_purchase_receipts r WHERE r.tenant_id=p.tenant_id AND r.order_id=p.id),0) END received_qty,COALESCE((SELECT SUM(l.qty*l.unit_cost_cents) FROM vs_purchase_lines l WHERE l.tenant_id=p.tenant_id AND l.order_id=p.id),0) total_cents FROM vs_purchase_orders p JOIN vs_suppliers s ON s.id=p.supplier_id AND s.tenant_id=p.tenant_id LEFT JOIN vs_jobs j ON j.id=p.job_id AND j.tenant_id=p.tenant_id WHERE p.tenant_id=? ORDER BY p.created_at DESC',t)});
 if(path==='purchases'&&method==='POST'){const s=await get('vs_suppliers',x.supplier_id);if(!s||!s.active||!text(x.reference)||!date(x.due_date)||x.job_id&&!await job(x.job_id))return bad('Dati ordine non validi');const key=id();await q('INSERT INTO vs_purchase_orders(id,tenant_id,supplier_id,job_id,reference,due_date) VALUES(?,?,?,?,?,?)',key,t,s.id,x.job_id||null,text(x.reference),x.due_date||null).run();return res({id:key})}
 const pm=path.match(/^purchases\/([\w-]+)(?:\/(lines|receive))?$/);
 if(pm){const p=await get('vs_purchase_orders',pm[1]);if(!p)return bad('Ordine non trovato',404);
 const receiptLines=async()=>rows("SELECT l.*,s.name stock_name,"+purchaseReceived()+" received_qty FROM vs_purchase_lines l JOIN vs_stock s ON s.id=l.stock_id AND s.tenant_id=l.tenant_id WHERE l.tenant_id=? AND l.order_id=? ORDER BY l.id",t,p.id);
 if(method==='GET'&&!pm[2]){const lines=await receiptLines();return res({item:p,lines:lines.map(l=>({...l,received_qty:p.status==='ricevuto'?l.qty:l.received_qty})),receipts:await rows('SELECT * FROM vs_purchase_receipts WHERE tenant_id=? AND order_id=? ORDER BY created_at DESC,id',t,p.id)})}
 if(method==='POST'&&pm[2]==='lines'){const s=await stock(x.stock_id),cost=money(x.unit_cost);if(p.status!=='bozza'||!s||s.kind==='rimanenza'||!qty(x.qty)||cost===null)return bad('Riga non valida o ordine non modificabile');await q("INSERT INTO vs_purchase_lines(id,tenant_id,order_id,stock_id,qty,unit_cost_cents) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_purchase_orders WHERE tenant_id=? AND id=? AND status='bozza') ON CONFLICT(tenant_id,order_id,stock_id) DO UPDATE SET qty=excluded.qty,unit_cost_cents=excluded.unit_cost_cents",id(),t,p.id,s.id,x.qty,cost,t,p.id).run();return res({ok:true})}
 if(method==='PATCH'&&!pm[2]){if(!((p.status==='bozza'&&['ordinato','annullato'].includes(x.status))||(p.status==='ordinato'&&x.status==='annullato')))return bad('Transizione non consentita');if(x.status==='ordinato'&&!(await q('SELECT COUNT(*) n FROM vs_purchase_lines WHERE tenant_id=? AND order_id=?',t,p.id).first()).n)return bad('Aggiungi almeno una riga');const changed=await q("UPDATE vs_purchase_orders SET status=? WHERE tenant_id=? AND id=? AND status=? AND (?<>'annullato' OR NOT EXISTS(SELECT 1 FROM vs_purchase_receipts r WHERE r.tenant_id=vs_purchase_orders.tenant_id AND r.order_id=vs_purchase_orders.id))",x.status,t,p.id,p.status,x.status).run();return changed.meta.changes?res({ok:true}):bad('Ordine modificato o già parzialmente ricevuto',409)}
 if(method==='POST'&&pm[2]==='receive'){
 const explicit=x.lines!==undefined;
 if(explicit&&(!Array.isArray(x.lines)||!x.lines.length||x.lines.length>100||typeof x.request_id!=='string'||!/^[\w-]{1,80}$/.test(x.request_id)||x.lines.some(l=>!l||typeof l.line_id!=='string'||!qty(l.qty))||new Set(x.lines.map(l=>l.line_id)).size!==x.lines.length))return bad('Quantità o identificativo ricezione non validi');
 const key=explicit?x.request_id:id();
 const previous=()=>rows('SELECT line_id,qty FROM vs_purchase_receipts WHERE tenant_id=? AND order_id=? AND request_id=? ORDER BY line_id',t,p.id,key);
 const matches=old=>old.length===x.lines.length&&old.every(l=>x.lines.some(v=>v.line_id===l.line_id&&v.qty===l.qty));
 if(explicit){const old=await previous();if(old.length)return matches(old)?res({ok:true,already:true}):bad('Identificativo ricezione già utilizzato',409)}
 // Legacy clients may still request the whole outstanding balance.
 if(!explicit&&p.status==='ricevuto')return res({ok:true,already:true});
 if(p.status!=='ordinato')return bad('Ordine non ricevibile',409);
 const lines=await receiptLines();
 const selected=explicit?x.lines:lines.filter(l=>l.qty>l.received_qty).map(l=>({line_id:l.id,qty:l.qty-l.received_qty}));
 if(!selected.length)return bad('Nessuna quantità residua',409);
 for(const l of selected){const ordered=lines.find(v=>v.id===l.line_id);if(!ordered||l.qty>ordered.qty-ordered.received_qty)return bad('Quantità superiore al residuo o riga non appartenente all’ordine',409)}
 try{await db.batch(selected.map(l=>q('INSERT INTO vs_purchase_receipts(id,tenant_id,order_id,line_id,request_id,qty) VALUES(?,?,?,?,?,?)',id(),t,p.id,l.line_id,key,l.qty)))}catch(e){
 if(explicit){const old=await previous();if(old.length)return matches(old)?res({ok:true,already:true}):bad('Identificativo ricezione già utilizzato',409)}
 if(!explicit&&(await get('vs_purchase_orders',p.id))?.status==='ricevuto')return res({ok:true,already:true});
 if(/purchase receipt conflict|UNIQUE constraint/.test(String(e.message||e)))return bad('Quantità residua modificata: aggiorna l’ordine',409);throw e;
 }
 return res({ok:true,status:(await get('vs_purchase_orders',p.id)).status});
 }
 }
 return bad('Operazione sconosciuta',404);
 }catch(e){const msg=String(e.message||e);if(/stock insufficient/.test(msg))return bad('Disponibilità insufficiente',409);if(/reservation insufficient/.test(msg))return bad('Quantità riservata insufficiente',409);if(/job invalid/.test(msg))return bad('Commessa chiusa o non valida',409);if(/UNIQUE constraint/.test(msg))return bad('Codice già presente o operazione già registrata',409);throw e}
}
