import {projectAllowed,subscriptionReadOnly} from './entitlements.js';
import {TRIAL_PLAN} from './access-lifecycle.js';
// Immutable customer-facing offer versions. Tokens are random bearer credentials, stored only as SHA-256 hashes.
const schema=["CREATE TABLE IF NOT EXISTS vs_offers(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,quote_id TEXT NOT NULL,client_id TEXT NOT NULL,revision INTEGER NOT NULL,token_hash TEXT NOT NULL UNIQUE,public_snapshot TEXT NOT NULL,expires_on TEXT NOT NULL,deposit_cents INTEGER NOT NULL CHECK(deposit_cents>=0),terms TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'inviata' CHECK(status IN ('inviata','revocata','accettata','rifiutata')),created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,responded_at TEXT,responded_name TEXT,job_id TEXT,decline_reason TEXT)","CREATE INDEX IF NOT EXISTS vs_offers_quote ON vs_offers(tenant_id,quote_id,created_at)","CREATE UNIQUE INDEX IF NOT EXISTS vs_offers_active ON vs_offers(tenant_id,quote_id) WHERE status='inviata'"];
schema.push(...["CREATE TABLE IF NOT EXISTS vs_offer_groups(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,client_id TEXT NOT NULL,token_hash TEXT NOT NULL UNIQUE,title TEXT NOT NULL,snapshot TEXT NOT NULL,expires_on TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'inviata' CHECK(status IN ('inviata','accettata','rifiutata','revocata')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,responded_name TEXT,responded_at TEXT)","CREATE TABLE IF NOT EXISTS vs_offer_group_items(group_id TEXT NOT NULL,tenant_id TEXT NOT NULL,project_id TEXT NOT NULL,revision INTEGER NOT NULL,net_cents INTEGER NOT NULL,gross_cents INTEGER NOT NULL,job_id TEXT NOT NULL UNIQUE,PRIMARY KEY(group_id,project_id))","CREATE INDEX IF NOT EXISTS vs_offer_group_project ON vs_offer_group_items(tenant_id,project_id)"]);
const ready=new WeakMap();
export async function offersReady(db){if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
const out=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});
const bad=(error,status=400)=>out({error},status);
const txt=(v,n=200)=>String(v??'').trim().slice(0,n);
const decode=x=>{try{return JSON.parse(x)}catch{return null}};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const cents=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000?Math.round(x*100):null;
export function offerSnapshot(project,customer,company,terms,deposit){
 const m=decode(project.model),q=decode(project.quote),isQuote=m?.type==='glass_quote',items=isQuote?m?.quoteData?.items:(m?.objects||[]).filter(o=>['glass','mirror'].includes(o.kind)).map(o=>({description:o.name||'Lastra',system:o.kind,glass:o.glass||o.material||m.glass,finish:o.finish,width:o.w,height:o.h,thickness:o.d||o.thickness||o.t||m.thickness,qty:1,panels:1}));
 const net=cents(q?.net),gross=cents(q?.total),vat=isQuote?cents(q?.vat):gross!==null&&net!==null?gross-net:null;
 if(!m||!Array.isArray(items)||!items.length||items.length>1000||net===null||vat===null||gross===null||vat<0||net+vat!==gross||gross<=0||!Number.isSafeInteger(deposit)||deposit<0||deposit>gross)throw Error('Preventivo o acconto non valido');
 const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
 const publicItems=items.map(i=>{if(i.system==='materiale'){const qty=number(i.qty,1,100000);if(!txt(i.description)||!Number.isInteger(qty)||number(i.unitPrice,0,10000000)===null)throw Error('Materiale o quantità non validi');return {system:'materiale',description:txt(i.description,1000),code:txt(i.materialCode,80),qty,notes:txt(i.notes,1000)};}const width=number(i.width,1,100000),height=number(i.height,1,100000),qty=number(i.qty,1,100000);if(width===null||height===null||qty===null||!Number.isInteger(qty))throw Error('Dimensioni o quantità non valide');return {description:txt(i.description,1000),system:txt(i.system),glass:txt(i.glass),finish:txt(i.finish),thickness:number(i.thickness,0,1000),width,height,cornerWidthB:i.system==='angolare'?number(i.cornerWidthB,1,100000):null,qty,panels:number(i.panels,1,10000),structure:txt(i.structure),seal:txt(i.seal),handles:txt(i.handles),direction:txt(i.direction),opening:txt(i.opening),layout:txt(i.layout),doorEnabled:txt(i.doorEnabled),doorSide:txt(i.doorSide),cornerModeA:txt(i.cornerModeA),cornerModeB:txt(i.cornerModeB),cornerDirectionA:txt(i.cornerDirectionA),cornerDirectionB:txt(i.cornerDirectionB),cornerDoor:txt(i.cornerDoor),edge:number(i.edge,0,100000),holes:number(i.holes,0,100000),cut:number(i.cut,0,100000),notes:txt(i.notes,1000)}});
 return {title:txt(project.title),revision:project.revision,customer:txt(customer.name),company:{name:txt(company.name),address:txt(company.address,400),email:txt(company.email),phone:txt(company.phone),vat:txt(company.vat)},items:publicItems,net_cents:net,vat_cents:vat,gross_cents:gross,deposit_cents:deposit,terms:txt(terms,8000),notes:txt(isQuote?m.quoteData?.notes:m.notes,4000),source:isQuote?'preventivo':'progetto3d',preview:!isQuote&&typeof q.commercialPreview==='string'&&q.commercialPreview.length<=300000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(q.commercialPreview)?q.commercialPreview:null};
}
export function offerState(o,date){if(o.status!=='inviata')return o.status;if(o.job_exists)return 'superata';if(o.current_revision!==o.revision)return 'superata';if(o.expires_on<date)return 'scaduta';return 'inviata'}
export async function offers(db,u,path,method,x){
 await offersReady(db);const t=u.tenant_id,q=(s,...a)=>db.prepare(s).bind(...a),rows=async(s,...a)=>(await q(s,...a).all()).results;
 if(path==='offers/group'&&method==='POST'){
 const ids=x.project_ids;if(!Array.isArray(ids)||ids.length<2||ids.length>12||new Set(ids).size!==ids.length||!ids.every(id=>typeof id==='string'&&/^[\w-]+$/.test(id))||!day(x.expires_on)||x.expires_on<today())return bad('Selezione o scadenza non valida');
 const customer=await q('SELECT * FROM clients WHERE tenant_id=? AND id=?',t,x.client_id).first(),company=await q('SELECT name,address,email,phone,vat FROM tenants WHERE id=?',t).first();if(!customer||!company)return bad('Cliente non disponibile',404);
 const projects=[],snapshots=[];for(const id of ids){const p=await q('SELECT * FROM projects WHERE tenant_id=? AND id=? AND client_id=?',t,id,customer.id).first();if(!p||!projectAllowed(u.capabilities,p.model)||await q('SELECT id FROM vs_jobs WHERE tenant_id=? AND quote_id=?',t,id).first())return bad('Seleziona solo lavori non ancora accettati dello stesso cliente',409);try{snapshots.push(offerSnapshot(p,customer,company,'',0))}catch(e){return bad(e.message)}projects.push(p)}
 const total=snapshots.reduce((a,s)=>a+s.gross_cents,0),deposit=cents(x.deposit);if(deposit===null||deposit>total)return bad('Acconto non valido');
 const snapshot={title:txt(x.title||'Preventivo cumulativo'),customer:customer.name,company:snapshots[0].company,revision:1,items:[],groups:snapshots,net_cents:snapshots.reduce((a,s)=>a+s.net_cents,0),vat_cents:snapshots.reduce((a,s)=>a+s.vat_cents,0),gross_cents:total,deposit_cents:deposit,terms:txt(x.terms,8000)};
 const id=crypto.randomUUID(),token=hex(crypto.getRandomValues(new Uint8Array(32)));const checks=projects.map(()=>"(p.id=? AND p.revision=?)").join(' OR '),args=projects.flatMap(p=>[p.id,p.revision]);
 const stm=[q("INSERT INTO vs_offer_groups(id,tenant_id,client_id,token_hash,title,snapshot,expires_on) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM projects p WHERE p.tenant_id=? AND p.client_id=? AND ("+checks+") AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=p.tenant_id AND j.quote_id=p.id))=?",id,t,customer.id,await hash(token),snapshot.title,JSON.stringify(snapshot),x.expires_on,t,customer.id,...args,projects.length)];
 for(let i=0;i<projects.length;i++){const p=projects[i],s=snapshots[i];stm.push(q("INSERT INTO vs_offer_group_items(group_id,tenant_id,project_id,revision,net_cents,gross_cents,job_id) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_offer_groups WHERE id=?)",id,t,p.id,p.revision,s.net_cents,s.gross_cents,crypto.randomUUID(),id));stm.push(q("UPDATE vs_offers SET status='revocata' WHERE tenant_id=? AND quote_id=? AND status='inviata' AND EXISTS(SELECT 1 FROM vs_offer_groups WHERE id=?)",t,p.id,id));stm.push(q("UPDATE vs_offer_groups SET status='revocata' WHERE tenant_id=? AND id!=? AND status='inviata' AND id IN(SELECT group_id FROM vs_offer_group_items WHERE tenant_id=? AND project_id=?) AND EXISTS(SELECT 1 FROM vs_offer_groups WHERE id=?)",t,id,t,p.id,id))}
 const res=await db.batch(stm);if(!res[0].meta.changes)return bad('Lavori modificati nel frattempo',409);return out({id,token,customer_phone:customer.phone||'',customer_email:customer.email||''});
 }
 if(path==='offers/groups'&&method==='GET'){const items=await rows("SELECT g.id,g.client_id,g.title,g.status,g.expires_on,g.created_at,g.responded_at,g.responded_name,g.snapshot,c.name client_name FROM vs_offer_groups g JOIN clients c ON c.tenant_id=g.tenant_id AND c.id=g.client_id WHERE g.tenant_id=? ORDER BY g.created_at DESC",t);const links=await rows("SELECT i.group_id,i.project_id,i.revision,i.net_cents,i.gross_cents,p.revision current_revision,p.client_id,EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=i.tenant_id AND j.quote_id=i.project_id) job_exists FROM vs_offer_group_items i LEFT JOIN projects p ON p.tenant_id=i.tenant_id AND p.id=i.project_id WHERE i.tenant_id=?",t);return out({items:items.map(g=>{const members=links.filter(l=>l.group_id===g.id),snapshot=decode(g.snapshot),state=g.status!=='inviata'?g.status:members.some(l=>l.current_revision!==l.revision||l.client_id!==g.client_id||l.job_exists)?'superata':g.expires_on<today()?'scaduta':'inviata';return {...g,snapshot,state,members}})})}
 
 const gr=path.match(/^offers\/groups\/([\w-]+)\/revoke$/);if(gr&&method==='POST'){const r=await q("UPDATE vs_offer_groups SET status='revocata' WHERE tenant_id=? AND id=? AND status='inviata'",t,gr[1]).run();return r.meta.changes?out({ok:true}):bad('Offerta non revocabile',409)}
 if(path==='offers'&&method==='GET'){
 const items=await rows("SELECT o.id,o.quote_id,o.revision,o.expires_on,o.deposit_cents,o.status,o.created_at,o.responded_at,o.responded_name,o.job_id,o.decline_reason,p.revision current_revision,EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=o.tenant_id AND j.quote_id=o.quote_id) job_exists FROM vs_offers o LEFT JOIN projects p ON p.tenant_id=o.tenant_id AND p.id=o.quote_id WHERE o.tenant_id=? ORDER BY o.created_at DESC",t);
 return out({items:items.map(o=>({...o,state:offerState(o,today())}))});
 }
 const preview=path.match(/^offers\/preview\/([\w-]+)$/);
 if(preview&&method==='GET'){
 const p=await q('SELECT * FROM projects WHERE tenant_id=? AND id=?',t,preview[1]).first();if(!p)return bad('Documento non trovato',404);if(!projectAllowed(u.capabilities,p.model))return bad('Progettazione non inclusa nel piano attivo',403);
 const customer=p.client_id?await q('SELECT * FROM clients WHERE tenant_id=? AND id=?',t,p.client_id).first():{name:'Non assegnato'};
 const company=await q('SELECT name,address,email,phone,vat FROM tenants WHERE id=?',t).first();
 if(!customer||!company)return bad('Anagrafica non disponibile');
 try{return out({snapshot:offerSnapshot(p,customer,company,'',0)})}catch(e){return bad(e.message)}
 }
 if(path==='offers'&&method==='POST'){
 const p=await q('SELECT * FROM projects WHERE tenant_id=? AND id=?',t,x.quote_id).first();
 if(!p||!p.client_id||!decode(p.model))return bad('Preventivo con cliente obbligatorio');if(!projectAllowed(u.capabilities,p.model))return bad('Progettazione non inclusa nel piano attivo',403);
 if(await q('SELECT id FROM vs_jobs WHERE tenant_id=? AND quote_id=?',t,p.id).first())return bad('Preventivo già convertito in commessa',409);
 const customer=await q('SELECT * FROM clients WHERE tenant_id=? AND id=?',t,p.client_id).first(),company=await q('SELECT name,address,email,phone,vat FROM tenants WHERE id=?',t).first();
 if(!customer||!company||!day(x.expires_on)||x.expires_on<today())return bad('Cliente e scadenza valida obbligatori');
 const deposit=cents(x.deposit);if(deposit===null)return bad('Acconto non valido');
 let snapshot;try{snapshot=offerSnapshot(p,customer,company,x.terms,deposit)}catch(e){return bad(e.message)}
 const token=hex(crypto.getRandomValues(new Uint8Array(32))),id=crypto.randomUUID();
 const statements=[q("UPDATE vs_offers SET status='revocata' WHERE tenant_id=? AND quote_id=? AND status='inviata' AND EXISTS(SELECT 1 FROM projects p WHERE p.tenant_id=? AND p.id=? AND p.revision=?) AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=? AND j.quote_id=?)",t,p.id,t,p.id,p.revision,t,p.id),q("INSERT INTO vs_offers(id,tenant_id,quote_id,client_id,revision,token_hash,public_snapshot,expires_on,deposit_cents,terms,created_by) SELECT ?,tenant_id,id,client_id,revision,?,?,?,?,?,? FROM projects WHERE tenant_id=? AND id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=? AND j.quote_id=?)",id,await hash(token),JSON.stringify(snapshot),x.expires_on,deposit,snapshot.terms,u.id,t,p.id,p.revision,t,p.id)];
 const result=await db.batch(statements);if(!result[1].meta.changes)return bad('Preventivo modificato o già accettato: ricarica',409);
 return out({id,token,expires_on:x.expires_on,customer_phone:customer.phone||'',customer_email:customer.email||''});
 }
 const detail=path.match(/^offers\/([\w-]+)$/);
 if(detail&&method==='GET'){const row=await q('SELECT id,quote_id,revision,public_snapshot,expires_on,status,deposit_cents,created_at,responded_at,responded_name,decline_reason,job_id FROM vs_offers WHERE tenant_id=? AND id=?',t,detail[1]).first();if(!row)return bad('Offerta non trovata',404);const {public_snapshot,...item}=row;return out({item:{...item,snapshot:decode(public_snapshot)}})}
 const revisions=path.match(/^offers\/revisions\/([\w-]+)$/);
 if(revisions&&method==='GET'){const p=await q('SELECT id,title,status,revision,model,quote,updated_at FROM projects WHERE tenant_id=? AND id=?',t,revisions[1]).first();if(!p||!decode(p.model))return bad('Documento non trovato',404);if(!projectAllowed(u.capabilities,p.model))return bad('Progettazione non inclusa nel piano attivo',403);const old=await rows('SELECT revision,model,quote,created_at FROM project_revisions WHERE tenant_id=? AND project_id=? ORDER BY revision DESC',t,p.id);return out({items:[{revision:p.revision,model:decode(p.model),quote:decode(p.quote),date:p.updated_at,current:true},...old.map(r=>({revision:r.revision,model:decode(r.model),quote:decode(r.quote),date:r.created_at,current:false}))].map(r=>({revision:r.revision,date:r.date,current:r.current,title:txt(r.model?.quoteData?.title||p.title),items:r.model?.quoteData?.items?.length||r.model?.objects?.filter(o=>['glass','mirror'].includes(o.kind)).length||0,total:r.quote?.total||0}))})}
 const revoke=path.match(/^offers\/([\w-]+)\/revoke$/);
 if(revoke&&method==='POST'){const r=await q("UPDATE vs_offers SET status='revocata' WHERE tenant_id=? AND id=? AND status='inviata'",t,revoke[1]).run();return r.meta.changes?out({ok:true}):bad('Offerta non revocabile',409)}
 if(path==='offers/duplicate'&&method==='POST'){
 const p=await q('SELECT * FROM projects WHERE tenant_id=? AND id=?',t,x.quote_id).first(),m=decode(p?.model);if(!p||m?.type!=='glass_quote')return bad('Preventivo non trovato',404);
 const title=txt(x.title||p.title+' - copia');if(!title)return bad('Titolo obbligatorio');m.quoteData={...m.quoteData,title,status:'bozza',reference:''};const id=crypto.randomUUID();
 await q("INSERT INTO projects(id,tenant_id,client_id,title,status,model,quote) VALUES(?,?,?,?,'bozza',?,?)",id,t,p.client_id,title,JSON.stringify(m),p.quote).run();return out({id});
 }
 return bad('Operazione offerta sconosciuta',404);
}
export async function publicOffer(req,env,initBusiness,initCrm){
 const db=env.DB,method=req.method;if(method!=='POST')return bad('Metodo non consentito',405);
 let x;try{x=await req.json()}catch{return bad('Richiesta non valida')}
 if(!x||typeof x.token!=='string'||!/^[a-f0-9]{64}$/.test(x.token)||!['view','accept','decline'].includes(x.action))return bad('Link non valido',404);
 await initBusiness(db);await initCrm(db);await offersReady(db);
 const q=(s,...a)=>db.prepare(s).bind(...a);
 const o=await q("SELECT o.*,p.revision current_revision,t.status tenant_status,t.ends_at,t.plan_id,pl.features,pl.enabled,EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=o.tenant_id AND j.quote_id=o.quote_id) job_exists FROM vs_offers o JOIN tenants t ON t.id=o.tenant_id LEFT JOIN projects p ON p.tenant_id=o.tenant_id AND p.id=o.quote_id LEFT JOIN plans pl ON pl.id=t.plan_id WHERE o.token_hash=?",await hash(x.token)).first();
 if(!o)return publicGroup(db,x);if(['blocked','revoked'].includes(o.tenant_status))return bad('Offerta non disponibile',404);
 const state=offerState(o,today()),snap=decode(o.public_snapshot);if(!snap)return bad('Offerta non disponibile',404);
 const active=!subscriptionReadOnly(o.tenant_status,o.ends_at,today(),o.plan_id)&&(['professional','enterprise','essential','professional-v2','enterprise-v2',TRIAL_PLAN].includes(o.plan_id)||decode(o.features)?.enterprise===true)&&o.enabled!==0;
 if(['revocata','superata'].includes(state))return bad('Link revocato o sostituito: chiedi una nuova offerta alla vetreria',410);
 if(x.action==='view')return out({state,snapshot:snap,expires_on:o.expires_on,canRespond:state==='inviata'&&active});
 if(!active||state!=='inviata')return bad('Offerta non più accettabile o rifiutabile',409);
 const name=txt(x.name,160);if(!name||x.confirm!==true)return bad('Nome e conferma obbligatori');
 const date=today(),id=crypto.randomUUID();
 // Repeat all conditions inside the transaction, including tenant/plan status and quote revision.
 const eligible="o.id=? AND o.status='inviata' AND o.expires_on>=? AND p.revision=o.revision AND t.status='active' AND (CASE WHEN t.plan_id='trial-enterprise' OR substr(t.ends_at,11,1)='T' THEN julianday(t.ends_at)>julianday('now') ELSE (t.ends_at IS NULL OR substr(t.ends_at,1,10)>=?) END) AND (t.plan_id IN ('professional','enterprise','essential','professional-v2','enterprise-v2','trial-enterprise') OR CASE WHEN json_valid(pl.features) THEN json_extract(pl.features,'$.enterprise')=1 ELSE 0 END) AND COALESCE(pl.enabled,1)=1 AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=o.tenant_id AND j.quote_id=o.quote_id)";
 const joins=" FROM vs_offers o JOIN projects p ON p.tenant_id=o.tenant_id AND p.id=o.quote_id JOIN tenants t ON t.id=o.tenant_id LEFT JOIN plans pl ON pl.id=t.plan_id WHERE "+eligible;
 if(x.action==='decline'){
 const r=await q("UPDATE vs_offers SET status='rifiutata',responded_name=?,responded_at=CURRENT_TIMESTAMP,decline_reason=? WHERE id IN (SELECT o.id"+joins+")",name,txt(x.reason,1000),o.id,date,date).run();return r.meta.changes?out({state:'rifiutata'}):bad('Offerta non più valida',409)
 }
 const r=await db.batch([
 q("INSERT INTO vs_jobs(id,tenant_id,client_id,quote_id,project_id,title,quote_revision,quote_snapshot,net_cents,gross_cents,status) SELECT ?,o.tenant_id,o.client_id,o.quote_id,CASE WHEN json_extract(p.model,'$.type')='glass_quote' THEN NULL ELSE p.id END,p.title,o.revision,json_object('model',json(p.model),'quote',json(p.quote)),?,?,'produzione'"+joins+" ON CONFLICT(tenant_id,quote_id) DO NOTHING",id,snap.net_cents,snap.gross_cents,o.id,date,date),
 q("UPDATE vs_offers SET status='accettata',responded_name=?,responded_at=CURRENT_TIMESTAMP,job_id=? WHERE id=? AND status='inviata' AND EXISTS(SELECT 1 FROM vs_jobs j WHERE j.id=? AND j.tenant_id=vs_offers.tenant_id AND j.quote_id=vs_offers.quote_id)",name,id,o.id,id),
 q("UPDATE projects SET status='accettato' WHERE tenant_id=? AND id=? AND EXISTS(SELECT 1 FROM vs_offers WHERE id=? AND status='accettata' AND job_id=?)",o.tenant_id,o.quote_id,o.id,id),
 q("UPDATE vs_crm_deals SET stage='vinta',probability=100,estimated_cents=?,loss_reason='',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND quote_id=? AND EXISTS(SELECT 1 FROM vs_offers WHERE id=? AND status='accettata' AND job_id=?)",snap.net_cents,o.tenant_id,o.quote_id,o.id,id)
 ]);
 return r[0].meta.changes&&r[1].meta.changes?out({state:'accettata'}):bad('Offerta non più valida: contatta la vetreria',409);
}

async function publicGroup(db,x){
 const q=(s,...a)=>db.prepare(s).bind(...a),g=await q("SELECT g.*,t.status tenant_status,t.ends_at,t.plan_id,pl.enabled,pl.features FROM vs_offer_groups g JOIN tenants t ON t.id=g.tenant_id LEFT JOIN plans pl ON pl.id=t.plan_id WHERE g.token_hash=?",await hash(x.token)).first();
 if(!g||['blocked','revoked'].includes(g.tenant_status))return bad('Offerta non disponibile',404);
 const valid="NOT EXISTS(SELECT 1 FROM vs_offer_group_items i LEFT JOIN projects p ON p.tenant_id=i.tenant_id AND p.id=i.project_id WHERE i.group_id=g.id AND (p.id IS NULL OR p.revision!=i.revision OR p.client_id!=g.client_id OR EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=i.tenant_id AND j.quote_id=i.project_id)))";
 const current=await q("SELECT "+valid+" valid FROM vs_offer_groups g WHERE id=?",g.id).first();
 const state=g.status!=='inviata'?g.status:!current.valid?'superata':g.expires_on<today()?'scaduta':'inviata';
 if(['revocata','superata'].includes(state))return bad('Offerta sostituita o revocata',410);
 const active=!subscriptionReadOnly(g.tenant_status,g.ends_at,today(),g.plan_id)&&g.enabled!==0&&(['professional','enterprise','essential','professional-v2','enterprise-v2',TRIAL_PLAN].includes(g.plan_id)||decode(g.features)?.enterprise===true);
 if(x.action==='view')return out({state,snapshot:decode(g.snapshot),expires_on:g.expires_on,canRespond:active&&state==='inviata'});
 if(!active||state!=='inviata'||!txt(x.name,160)||x.confirm!==true)return bad('Offerta non accettabile o conferma mancante',409);
 const name=txt(x.name,160),status=x.action==='accept'?'accettata':'rifiutata',date=today();
 const guard="id=? AND status='inviata' AND expires_on>=? AND "+valid+" AND EXISTS(SELECT 1 FROM tenants t LEFT JOIN plans pl ON pl.id=t.plan_id WHERE t.id=g.tenant_id AND t.status='active' AND (CASE WHEN t.plan_id='trial-enterprise' OR substr(t.ends_at,11,1)='T' THEN julianday(t.ends_at)>julianday('now') ELSE (t.ends_at IS NULL OR substr(t.ends_at,1,10)>=?) END) AND COALESCE(pl.enabled,1)=1 AND (t.plan_id IN ('professional','enterprise','essential','professional-v2','enterprise-v2','trial-enterprise') OR CASE WHEN json_valid(pl.features) THEN json_extract(pl.features,'$.enterprise')=1 ELSE 0 END))";
 const stm=[q("UPDATE vs_offer_groups AS g SET status=?,responded_name=?,responded_at=CURRENT_TIMESTAMP WHERE "+guard,status,name,g.id,date,date)];
 if(status==='accettata'){
 stm.push(q("INSERT INTO vs_jobs(id,tenant_id,client_id,quote_id,project_id,title,quote_revision,quote_snapshot,net_cents,gross_cents,status) SELECT i.job_id,i.tenant_id,g.client_id,i.project_id,CASE WHEN json_extract(p.model,'$.type')='glass_quote' THEN NULL ELSE p.id END,p.title,i.revision,json_object('model',json(p.model),'quote',json(p.quote)),i.net_cents,i.gross_cents,'produzione' FROM vs_offer_group_items i JOIN vs_offer_groups g ON g.id=i.group_id JOIN projects p ON p.tenant_id=i.tenant_id AND p.id=i.project_id WHERE g.id=? AND g.status='accettata' AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.id=i.job_id)",g.id));
 stm.push(q("UPDATE projects SET status='accettato' WHERE tenant_id=? AND id IN(SELECT i.project_id FROM vs_offer_group_items i JOIN vs_offer_groups g ON g.id=i.group_id WHERE g.id=? AND g.status='accettata')",g.tenant_id,g.id));
 stm.push(q("UPDATE vs_crm_deals SET stage='vinta',probability=100,estimated_cents=(SELECT i.net_cents FROM vs_offer_group_items i WHERE i.group_id=? AND i.project_id=vs_crm_deals.quote_id),loss_reason='',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND quote_id IN(SELECT i.project_id FROM vs_offer_group_items i JOIN vs_offer_groups g ON g.id=i.group_id WHERE g.id=? AND g.status='accettata')",g.id,g.tenant_id,g.id));
 }
 const result=await db.batch(stm);return result[0].meta.changes?out({state:status}):bad('Offerta non più valida',409)
}
