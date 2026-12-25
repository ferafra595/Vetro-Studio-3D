import {projectAllowed} from './entitlements.js';
import {zipFiles,productionLists,packageLimit} from './production-package.js';
import {offers,offersReady} from './offers.js';
import {crm,crmReady} from './crm.js';
import {analytics} from './analytics.js';
import {payables} from './payables.js';
import {finance,financeReady} from './finance.js';
import {inventory} from './inventory.js';
// VetroStudio operations API. All records are scoped to the authenticated tenant.
const schema=["CREATE TABLE IF NOT EXISTS vs_jobs (\n id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, client_id TEXT NOT NULL, quote_id TEXT NOT NULL, project_id TEXT, title TEXT NOT NULL, quote_revision INTEGER NOT NULL, quote_snapshot TEXT NOT NULL, net_cents INTEGER NOT NULL CHECK(net_cents>=0), gross_cents INTEGER NOT NULL CHECK(gross_cents>=0), status TEXT NOT NULL DEFAULT 'confermata' CHECK(status IN ('confermata','progettazione','produzione','pronta','montaggio','completata','annullata')), due_date TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(tenant_id,quote_id))","CREATE INDEX IF NOT EXISTS vs_jobs_tenant ON vs_jobs(tenant_id,status)","CREATE TABLE IF NOT EXISTS vs_job_operations (\n id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, panel_id TEXT NOT NULL, panel_label TEXT NOT NULL, revision INTEGER NOT NULL, operation TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'da_fare' CHECK(status IN ('da_fare','in_corso','completata','bloccata')), notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(tenant_id,job_id,panel_id,revision,operation))","CREATE INDEX IF NOT EXISTS vs_ops_job ON vs_job_operations(tenant_id,job_id)","CREATE TABLE IF NOT EXISTS vs_agenda (\n id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('sopralluogo','appuntamento','produzione','consegna','montaggio')), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'programmato' CHECK(status IN ('programmato','completato','annullato')), notes TEXT NOT NULL DEFAULT '')","CREATE INDEX IF NOT EXISTS vs_agenda_tenant ON vs_agenda(tenant_id,starts_at)","CREATE TABLE IF NOT EXISTS vs_job_costs (\n id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), incurred_on TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_costs_job ON vs_job_costs(tenant_id,job_id)"];
schema.push("CREATE TABLE IF NOT EXISTS vs_production_plans(tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,project_id TEXT NOT NULL,revision INTEGER NOT NULL,panels TEXT NOT NULL,approved_by TEXT NOT NULL,approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(tenant_id,job_id,revision))");
schema.push("CREATE TABLE IF NOT EXISTS vs_production_exports(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,project_id TEXT NOT NULL,revision INTEGER NOT NULL,panel_id TEXT,panel_label TEXT,format TEXT NOT NULL CHECK(format IN ('html','dxf','dwg')),filename TEXT NOT NULL,size_bytes INTEGER NOT NULL,sha256 TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
schema.push("CREATE INDEX IF NOT EXISTS vs_production_exports_job ON vs_production_exports(tenant_id,job_id,created_at,id)");
const archiveFormats={html:'text/html',dxf:'application/dxf',dwg:'application/acad'};
const archiveLimit=12*1024*1024;
const archiveKey=(t,id)=>'production-exports/'+encodeURIComponent(t)+'/'+id;
const archiveHash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
function archiveFileValid(format,bytes){
 const head=new TextDecoder().decode(bytes.slice(0,128));
 if(format==='dwg')return /^AC10[0-9]{2}/.test(head);
 if(format==='html')return /^<!doctype html>/i.test(head);
 if(format==='dxf')return /^0\r?\nSECTION\r?\n2\r?\nHEADER\r?\n/.test(head)&&/0\r?\nEOF\s*$/.test(new TextDecoder().decode(bytes.slice(-64)));
 return false;
}
// Verify trace references in the bytes, not just the caller's URL. DWG conversion
// may discard DXF comments; binary DWG is still checked by magic and SHA-256.
function archiveTraceValid(format,bytes,projectId,jobId,revision,panels,panelId){
 if(format==='dwg')return true;
 const expected=panels.map((p,i)=>({id:p.id,layer:'LASTRA_'+(i+1)})).filter(p=>panelId===null||p.id===panelId);
 const same=(refs)=>Array.isArray(refs)&&refs.length===expected.length&&refs.every((r,i)=>r?.id===expected[i].id&&r.layer===expected[i].layer);
 const text=new TextDecoder().decode(bytes);
 try{
  if(format==='html'){
   const matches=[...text.matchAll(/<!--VetroStudio trace=([^<>]*?)-->/g)];
   if(matches.length!==1)return false;
   const trace=JSON.parse(decodeURIComponent(matches[0][1]));return trace.projectId===projectId&&trace.jobId===jobId&&trace.revision===revision&&same(trace.panels);
  }
  if(format==='dxf'){
   const lines=text.split(/\r?\n/),meta={},refs=[];
   for(let i=0;i+1<lines.length;i+=2){
    if(lines[i].trim()!=='999')continue;
    const value=lines[i+1],m=value.match(/^VetroStudio (projectId|jobId|revision)=(.*)$/);
    if(m){if(Object.hasOwn(meta,m[1]))return false;meta[m[1]]=JSON.parse(m[2]);continue}
    const panel=value.match(/^VetroStudio layer=(LASTRA_\d+) panel_id=(.*)$/);
    if(panel)refs.push({layer:panel[1],id:JSON.parse(panel[2])});
   }
   return meta.projectId===projectId&&meta.jobId===jobId&&meta.revision===revision&&same(refs);
  }
 }catch{return false}
 return false;
}
const productionOps=['taglio','molatura','foratura','scassi','tempra','controllo','imballaggio'];
function technicalQuoteModel(model){
 if(model?.type!=='glass_quote')return model;
 const items=Array.isArray(model.quoteData?.items)?model.quoteData.items:[],glass=items.filter(o=>o.system!=='materiale');
 if(!glass.length)return {objects:[]};
 if(glass.some(o=>o.system!=='lastra'||Number(o.panels||1)!==1))throw Error('Configurazione multipla: collega un progetto tecnico esecutivo');
 const objects=[];
 for(const [i,o] of items.entries()){
 if(o.system==='materiale')continue;
 const n=Number(o.qty),w=Number(o.width),h=Number(o.height),d=Number(o.thickness);
 if(!Number.isSafeInteger(n)||n<1||n>80||![w,h,d].every(v=>Number.isFinite(v)&&v>0))throw Error('Quantità o misure della lastra non valide');
 for(let k=0;k<n;k++)objects.push({id:'quote-'+i+'-'+k,kind:o.glass==='specchio'?'mirror':'glass',name:(txt(o.description)||'Lastra')+(n>1?' '+(k+1)+'/'+n:''),w,h,d,finish:o.finish,glass:o.glass,quoteOnly:true,quoteEdge:Number(o.edge)||0,quoteHoles:Number(o.holes)||0,quoteCuts:Number(o.cut)||0});
 }
 if(objects.length>80)throw Error('Massimo 80 lastre per commessa');
 return {objects};
}
function productionPanels(model){
 model=technicalQuoteModel(model);
 const objects=Array.isArray(model?.objects)?model.objects:[],ids=new Set();
 return objects.filter(o=>['glass','mirror'].includes(o.kind)).map(o=>{
 const key=String(o.id||''),w=Number(o.w),h=Number(o.h),d=Number(o.d);if(!key||ids.has(key)||![w,h,d].every(n=>Number.isFinite(n)&&n>0))throw Error('Lastra con identificativo o dimensioni non validi');ids.add(key);
 const attached=objects.filter(a=>a.kind==='accessory'&&(a.attachTo===o.id||a.sharedMount?.panelId===o.id)).map(a=>a.attachTo===o.id?a.technicalSpec:('technicalSpec' in a.sharedMount?a.sharedMount.technicalSpec:a.technicalSpec)),holes=(o.quoteHoles||0)+(Array.isArray(o.holes)?o.holes.length:0)+attached.reduce((n,a)=>n+(Array.isArray(a?.holes)?a.holes.length:0),0),cutouts=(o.quoteCuts||0)+(Array.isArray(o.cutouts)?o.cutouts.length:0)+attached.reduce((n,a)=>n+(Array.isArray(a?.cutouts)?a.cutouts.length:0),0);
 const ops=['taglio','molatura',...(holes?['foratura']:[]),...(cutouts?['scassi']:[]),'controllo','imballaggio'];
 return {id:key,label:txt(o.name)||'Lastra',kind:o.kind,w,h,d,holes,cutouts,quote_only:!!o.quoteOnly,technical_pending:!!o.quoteOnly&&!!(holes||cutouts),shaped:!!o.curve||Array.isArray(o.shape)&&o.shape.length>=3,operations:ops};
 });
}
// A previously approved plan is immutable; require a new revision if machining changed.
function productionPlanIssue(model,stored){
 const warning='Piano tecnico non allineato: salva una nuova revisione e riapprova le lavorazioni';
 try{
  const expected=productionPanels(model);
  if(!Array.isArray(stored)||!expected.length||stored.length!==expected.length||new Set(stored.map(p=>p?.id)).size!==expected.length)return warning;
  for(const p of expected){const old=stored.find(v=>v?.id===p.id);if(!old||old.holes!==p.holes||old.cutouts!==p.cutouts||!Array.isArray(old.operations)||!old.operations.includes('controllo')||p.holes&&!old.operations.includes('foratura')||p.cutouts&&!old.operations.includes('scassi'))return warning+' · '+p.label;}
  return null;
 }catch{return warning}
}
schema.push("CREATE TABLE IF NOT EXISTS vs_production_assignments(tenant_id TEXT NOT NULL,operation_id TEXT NOT NULL,assignee_id TEXT NOT NULL,assignee_name TEXT NOT NULL,assigned_by TEXT NOT NULL,assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(tenant_id,operation_id))");
let initialized=new WeakMap();
export async function ensure(db){if(!initialized.has(db)){const p=db.batch(schema.map(s=>db.prepare(s))).catch(e=>{initialized.delete(db);throw e});initialized.set(db,p)}await initialized.get(db)}
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
const error=(msg,status=400)=>response({error:msg},status);
const id=()=>crypto.randomUUID();
const txt=(x,n=200)=>String(x??'').trim().slice(0,n);
const day=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const cents=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000?Math.round(x*100):null;
const decode=x=>{try{return JSON.parse(x)}catch{return null}};
export async function business(req,env,u){
 if(u.role!=='tenant'||!u.tenant_id)return error('Accesso riservato',403);
 const db=env.DB,t=u.tenant_id,path=new URL(req.url).pathname.replace('/api/business/',''),method=req.method;
 await ensure(db);
 const query=(s,...a)=>db.prepare(s).bind(...a), rows=async(s,...a)=>(await query(s,...a).all()).results;
 const job=key=>query('SELECT * FROM vs_jobs WHERE tenant_id=? AND id=?',t,key).first();
 const project=key=>query('SELECT * FROM projects WHERE tenant_id=? AND id=?',t,key).first();
 // Deliver exact archived artifacts with a manifest. Backups are explicit owner-only selections.
 const bundle=path.match(/^production\/([\w-]+)\/(package|archive-backup)$/);
 if(bundle&&(bundle[2]==='archive-backup'?method==='GET':method==='POST')){
  const backup=bundle[2]==='archive-backup',role=u.staff_role||'titolare';
  if(backup?role!=='titolare':!['titolare','commerciale','tecnico','produzione'].includes(role))return error('Permessi insufficienti',403);
  const j=await job(bundle[1]);if(!j)return error('Commessa non trovata',404);
  if(!env.TECH_FILES)return error('Archivio R2 non collegato',503);
  let x;try{x=backup?{ids:new URL(req.url).searchParams.getAll('id')}:await req.json()}catch{return error('Dati non validi')}
  if(!Array.isArray(x?.ids)||!x.ids.length||x.ids.length>(backup?50:3)||new Set(x.ids).size!==x.ids.length||x.ids.some(v=>typeof v!=='string'||!/^[-\w]{1,128}$/.test(v)))return error('Selezione documenti non valida');
  const records=await rows('SELECT * FROM vs_production_exports WHERE tenant_id=? AND job_id=? AND id IN (SELECT value FROM json_each(?))',t,j.id,JSON.stringify(x.ids));
  if(records.length!==x.ids.length)return error('Documento non trovato',404);
  if(records.reduce((n,r)=>n+r.size_bytes,0)>packageLimit)return error('Pacchetto oltre 24 MB: suddividi i documenti',413);
  let payload=null,p=null,plan=null;
  if(!backup){
   p=j.project_id&&await project(j.project_id);
   if(!p||j.status==='annullata'||x.revision!==p.revision||x.project_id!==p.id)return error('Revisione superata: aggiorna la produzione',409);
   plan=await query('SELECT panels FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,p.revision).first();
   if(!plan||productionPlanIssue(decode(p.model),decode(plan.panels)))return error('Revisione tecnica non approvata',409);
   if(records.some(r=>r.revision!==p.revision||r.project_id!==p.id||r.panel_id!==null)||new Set(records.map(r=>r.format)).size!==records.length||!records.some(r=>r.format==='html')||!records.some(r=>r.format==='dxf'))return error('Servono DXF e scheda dell’intera commessa per la stessa revisione; DWG facoltativo',409);
   const technical=await business(new Request(new URL('/api/business/production/'+j.id+'/technical?revision='+p.revision,req.url)),env,u);if(!technical.ok)return technical;payload=await technical.json();
  }
  const entries=[],manifest=[];
  for(const record of records){
   const object=await env.TECH_FILES.get(archiveKey(t,record.id));if(!object)return error('File archiviato non disponibile: '+record.filename,404);
   const bytes=await object.arrayBuffer();if(bytes.byteLength!==record.size_bytes||await archiveHash(bytes)!==record.sha256)return error('Integrità del documento non verificata: '+record.filename,409);
   if(!backup&&(!archiveFileValid(record.format,new Uint8Array(bytes))||!archiveTraceValid(record.format,bytes,p.id,j.id,p.revision,payload.panels,null)))return error('Riferimenti del documento non verificabili: rigenera il pacchetto',409);
   const filename=backup?'documenti/'+record.id+'-'+record.filename:'documenti/'+record.filename;
   entries.push({name:filename,data:bytes});manifest.push({id:record.id,project_id:record.project_id,revision:record.revision,panel_id:record.panel_id,format:record.format,filename,size_bytes:record.size_bytes,sha256:record.sha256,created_at:record.created_at,created_by:record.created_by});
  }
  if(!backup){
   // Recheck the revision and plan AFTER storage reads; never issue a mixed or superseded bundle.
   const current=await query("SELECT p.model,a.panels FROM vs_jobs j JOIN projects p ON p.tenant_id=j.tenant_id AND p.id=j.project_id JOIN vs_production_plans a ON a.tenant_id=j.tenant_id AND a.job_id=j.id AND a.project_id=p.id AND a.revision=p.revision WHERE j.tenant_id=? AND j.id=? AND p.id=? AND p.revision=? AND j.status!='annullata'",t,j.id,p.id,p.revision).first();
   if(!current||current.model!==p.model||current.panels!==plan.panels)return error('Revisione cambiata durante la preparazione',409);
   entries.push(...productionLists(payload,new URL(req.url).origin));
  }
  entries.push({name:'manifest.json',data:JSON.stringify({format:'vetrostudio-production-'+(backup?'backup':'package'),version:1,job_id:j.id,project_id:backup?null:p.id,revision:backup?null:p.revision,generated_at:new Date().toISOString(),documents:manifest,notice:backup?'Copia storica: non utilizzare per produzione senza nuova verifica.':'Verificare elaborati e distinta prima della lavorazione. La distinta contiene misure nominali; i profili CAD valgono per la geometria.'},null,2)});
  entries.push({name:'LEGGIMI.txt',data:backup?'BACKUP STORICO: i documenti possono essere superati. Non usare per nuove lavorazioni. Conservare manifest e file.':'Pacchetto della revisione approvata. Verificare che sia ancora corrente prima di lavorare. La scheda HTML si può stampare o salvare in PDF. I link etichetta richiedono accesso a VetroStudio. SHA-256 verifica i file, non la geometria.'});
  let zip;try{zip=zipFiles(entries)}catch(e){return error(e.message,413)}
  const filename=(backup?'backup-storico-':'produzione-r'+p.revision+'-')+j.id+'.zip';
  return new Response(zip,{headers:{'content-type':'application/zip','content-disposition':'attachment; filename="'+filename+'"','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 }
 // The archive stores exact generated bytes, never replaces an existing export.
 const archive=path.match(/^production\/([\w-]+)\/archive(?:\/([\w-]+))?$/);
 if(archive){
  if(!['titolare','commerciale','tecnico','produzione'].includes(u.staff_role||'titolare'))return error('Permessi insufficienti',403);
  const j=await job(archive[1]);if(!j)return error('Commessa non trovata',404);
  const p=j.project_id&&await project(j.project_id);
  const plan=p&&await query('SELECT panels FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,p.revision).first();
  const valid=!!plan&&!productionPlanIssue(decode(p.model),decode(plan.panels))&&j.status!=='annullata';
  const obsolete=r=>!valid||r.project_id!==p?.id||r.revision!==p?.revision;
  const url=new URL(req.url);
  if(method==='GET'&&!archive[2]){
   const offset=Number(url.searchParams.get('offset')||0);if(!Number.isSafeInteger(offset)||offset<0)return error('Pagina non valida');
   const panel=url.searchParams.get('panel');
   if(panel!==null&&(!valid||Number(url.searchParams.get('revision'))!==p.revision||!decode(plan.panels).some(v=>v.id===panel)))return error('Etichetta superata o lastra non disponibile',409);
   const records=panel===null?await rows('SELECT * FROM vs_production_exports WHERE tenant_id=? AND job_id=? ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET ?',t,j.id,offset):await rows('SELECT * FROM vs_production_exports WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=? AND (panel_id=? OR panel_id IS NULL) ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET ?',t,j.id,p.id,p.revision,panel,offset);
   return response({available:!!env.TECH_FILES,items:records.slice(0,50).filter(r=>u.capabilities?.version!==2||u.capabilities.technicalExport||r.format==='html').map(r=>({...r,obsolete:obsolete(r)})),next:records.length>50?offset+50:null});
  }
  if(method==='GET'&&archive[2]){
   const r=await query('SELECT * FROM vs_production_exports WHERE tenant_id=? AND job_id=? AND id=?',t,j.id,archive[2]).first();if(!r)return error('Documento non trovato',404);
   if(u.capabilities?.version===2&&!u.capabilities.technicalExport&&r.format!=='html')return error('Formato non incluso nel piano attivo',403);
   if(!env.TECH_FILES)return error('Archivio R2 non collegato',503);
   const object=await env.TECH_FILES.get(archiveKey(t,r.id));if(!object)return error('File archiviato non disponibile',404);
   const bytes=await object.arrayBuffer();if(bytes.byteLength!==r.size_bytes||await archiveHash(bytes)!==r.sha256)return error('Integrità del documento non verificata',409);
   return new Response(bytes,{headers:{'content-type':'application/octet-stream','content-disposition':'attachment; filename="'+(obsolete(r)?'SUPERATA-':'')+r.filename+'"','cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"sandbox; default-src 'none'"}});
  }
  if(method!=='POST'||archive[2])return error('Metodo non previsto',405);
  if(!env.TECH_FILES)return error('Archivio R2 non collegato: esportazione non registrata',503);
  const revision=Number(url.searchParams.get('revision')),format=url.searchParams.get('format'),panelId=url.searchParams.get('panel')||null;
  if(u.capabilities?.version===2&&!u.capabilities.technicalExport&&format!=='html')return error('Formato non incluso nel piano attivo',403);
  if(!Number.isInteger(revision)||!Object.hasOwn(archiveFormats,format))return error('Formato o revisione non validi');
  if(!valid||revision!==p.revision||url.searchParams.get('project')!==p.id)return error('Revisione non più approvata: aggiorna la produzione',409);
  const panels=decode(plan.panels),index=panelId===null?-1:panels.findIndex(v=>v.id===panelId);
  if(panelId!==null&&index<0)return error('Lastra non approvata',409);
  if(panels.some(v=>v.technical_pending))return error('Coordinate di lavorazione mancanti',409);
  if(Number(req.headers.get('content-length')||0)>archiveLimit)return error('File oltre 12 MB',413);
  // Bounded streaming read even if Content-Length is absent.
  const reader=req.body?.getReader(),chunks=[];let size=0;
  if(!reader)return error('File mancante');
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>archiveLimit){await reader.cancel();return error('File oltre 12 MB',413)}chunks.push(value)}
  const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength}
  if(!size||!archiveFileValid(format,data))return error('File tecnico non riconosciuto');
  if(!archiveTraceValid(format,data,p.id,j.id,revision,panels,panelId))return error('Riferimenti del documento non corrispondenti: rigenera il file dalla revisione approvata',409);
  const hash=await archiveHash(data),key=id(),safe=v=>String(v).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,48);
  const filename=(format==='html'?'scheda-lavorazioni-':'vetri-')+safe(p.title)+'-r'+revision+'-p'+safe(p.id)+'-j'+safe(j.id)+(index<0?'':'-lastra-'+(index+1))+'.'+format;
  const storageKey=archiveKey(t,key);
  try{
   await env.TECH_FILES.put(storageKey,data,{httpMetadata:{contentType:archiveFormats[format]}});
   const saved=await query("INSERT INTO vs_production_exports(id,tenant_id,job_id,project_id,revision,panel_id,panel_label,format,filename,size_bytes,sha256,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vs_jobs j JOIN projects p ON p.tenant_id=j.tenant_id AND p.id=j.project_id JOIN vs_production_plans a ON a.tenant_id=j.tenant_id AND a.job_id=j.id AND a.project_id=p.id AND a.revision=p.revision WHERE j.tenant_id=? AND j.id=? AND p.id=? AND p.revision=? AND p.model=? AND a.panels=? AND j.status!='annullata')",key,t,j.id,p.id,revision,panelId,index<0?null:panels[index].label,format,filename,size,hash,String(u.id||''),t,j.id,p.id,revision,p.model,plan.panels).run();
   if(!saved.meta.changes){await env.TECH_FILES.delete(storageKey);return error('Revisione cambiata durante l’archiviazione',409)}
  }catch(e){try{await env.TECH_FILES.delete(storageKey)}catch{}return error('Archiviazione non riuscita: riprova',503)}
  return response({id:key,filename,sha256:hash,size_bytes:size},201);
 }
 let x={};if(method!=='GET'){try{x=await req.json();if(!x||Array.isArray(x)||typeof x!=='object')return error('Dati non validi')}catch{return error('Dati non validi')}}
 if(/^offers(?:\/|$)/.test(path))return offers(db,u,path,method,x);
 if(path.startsWith('crm/'))return crm(db,u,path,method,x);
 if(path==='analytics'&&method==='GET')return analytics(req,db,t,async key=>{
  const result=await business(new Request(new URL('/api/business/'+key,req.url),{method:'GET'}),env,u);
  if(!result.ok)throw Error('Analytics source unavailable: '+key);
  return (await result.json()).items;
 },u.capabilities);
 if(/^(supplier-bills|supplier-payments|client-tax)(\/|$)/.test(path)){if(path.startsWith('supplier-'))await inventory(db,t,'suppliers','GET',{});return payables(db,t,path,method,x);}
 if(u.capabilities?.version===2&&!u.capabilities.advancedStock&&path==='stock/moves'&&method==='POST'&&x.kind==='riserva')return error('Riserve non incluse nel piano attivo',403);
 if(/^(stock|suppliers|purchases)(\/|$)/.test(path))return inventory(db,t,path,method,x);
 if(/^(documents|receipts|job-payments|fiscal-profile)(\/|$)/.test(path))return finance(db,t,path,method,x);
 // Link accepted simple glass quotes to their own immutable source; no extra CAD project is necessary.
 if(path==='production'&&method==='GET'){
 await query("UPDATE vs_jobs SET project_id=quote_id WHERE tenant_id=? AND project_id IS NULL AND status IN ('confermata','progettazione','produzione') AND NOT EXISTS(SELECT 1 FROM vs_job_operations o WHERE o.tenant_id=vs_jobs.tenant_id AND o.job_id=vs_jobs.id) AND EXISTS(SELECT 1 FROM projects p WHERE p.tenant_id=vs_jobs.tenant_id AND p.id=vs_jobs.quote_id AND p.revision=vs_jobs.quote_revision AND json_extract(p.model,'$.type')='glass_quote' AND EXISTS(SELECT 1 FROM json_each(p.model,'$.quoteData.items') v WHERE json_extract(v.value,'$.system')='lastra') AND NOT EXISTS(SELECT 1 FROM json_each(p.model,'$.quoteData.items') v WHERE COALESCE(json_extract(v.value,'$.system'),'') NOT IN ('lastra','materiale') OR (json_extract(v.value,'$.system')='lastra' AND COALESCE(json_extract(v.value,'$.panels'),1)<>1)))",t).run();
 const jobs=await rows("SELECT j.id,j.title,j.status,j.due_date,j.project_id,c.name client_name,p.title project_title,p.revision,p.model,j.quote_snapshot FROM vs_jobs j JOIN clients c ON c.id=j.client_id AND c.tenant_id=j.tenant_id LEFT JOIN projects p ON p.id=j.project_id AND p.tenant_id=j.tenant_id WHERE j.tenant_id=? ORDER BY COALESCE(j.due_date,'9999-12-31'),j.created_at",t);
 const plans=await rows('SELECT * FROM vs_production_plans WHERE tenant_id=?',t),ops=await rows('SELECT o.*,a.assignee_id,a.assignee_name FROM vs_job_operations o LEFT JOIN vs_production_assignments a ON a.tenant_id=o.tenant_id AND a.operation_id=o.id WHERE o.tenant_id=?',t);
 const staffTable=await query("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_staff'").first();const operators=staffTable?await rows("SELECT s.user_id id,s.name FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=? AND u.active=1 AND s.role='produzione' ORDER BY s.name",t):[];
 const delivery=await rows("SELECT id,job_id,kind,starts_at,ends_at,status,notes FROM vs_agenda WHERE tenant_id=? AND kind IN ('consegna','montaggio') AND status!='annullato' ORDER BY starts_at",t);
 return response({operators,items:jobs.map(({model,quote_snapshot,...j})=>{let panels=[],issue='';const source=decode(quote_snapshot)?.model,materialOnly=source?.type==='glass_quote'&&Array.isArray(source.quoteData?.items)&&source.quoteData.items.length>0&&source.quoteData.items.every(o=>o.system==='materiale');try{panels=productionPanels(decode(model));if(!panels.length)issue=materialOnly?'Solo materiali: nessuna lavorazione del vetro':j.project_id?'Nessuna lastra tecnica disponibile':'Progetto tecnico non collegato'}catch(e){issue=e.message}
 const history=plans.filter(p=>p.job_id===j.id),plan=history.find(p=>p.revision===j.revision&&p.project_id===j.project_id),current=ops.filter(o=>o.job_id===j.id&&o.revision===j.revision);
 const planIssue=plan?productionPlanIssue(decode(model),decode(plan.panels)):null;if(planIssue)issue=planIssue;else if(plan)panels=decode(plan.panels)||[];const done=current.filter(o=>o.status==='completata').length,total=current.length,blocked=current.filter(o=>o.status==='bloccata').length;
 return {...j,material_only:materialOnly,quote_source:decode(model)?.type==='glass_quote',delivery:delivery.filter(a=>a.job_id===j.id),panels,issue,approved:!!plan&&!planIssue,approved_at:plan?.approved_at||null,obsolete:!!planIssue||!plan&&history.length>0,operations:current,old_operations:ops.filter(o=>o.job_id===j.id&&o.revision!==j.revision).length,done,total,blocked,progress:plan&&!planIssue&&total?Math.round(done/total*100):0};
 })});
 }
 const dispatch=path.match(/^production\/([\w-]+)\/dispatch$/);
 if(dispatch&&method==='POST'){
 const j=await job(dispatch[1]);if(!j)return error('Commessa non trovata',404);
 const action=x.action;
 if(!['ready','schedule','finish'].includes(action))return error('Azione non valida');
 if(!['titolare','commerciale','produzione'].includes(u.staff_role||'titolare')||u.staff_role==='produzione'&&action!=='ready')return error('Permessi insufficienti',403);
 const p=j.project_id&&await project(j.project_id);
 if(!p||x.revision!==p.revision)return error('Revisione modificata o progetto assente',409);
 const plan=await query('SELECT panels FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,p.revision).first();
 if(!plan)return error('Approva prima la revisione tecnica',409);
 const panels=decode(plan.panels);if(!Array.isArray(panels)||!panels.length)return error('Scheda tecnica non valida',409);
 const planIssue=productionPlanIssue(decode(p.model),panels);if(planIssue)return error(planIssue,409);
 // The guard is evaluated in the write itself; all planned operations and each quality check must exist and be complete.
 const guard="EXISTS(SELECT 1 FROM projects p JOIN vs_production_plans a ON a.tenant_id=p.tenant_id AND a.project_id=p.id AND a.revision=p.revision WHERE p.tenant_id=vs_jobs.tenant_id AND p.id=vs_jobs.project_id AND p.revision=? AND a.job_id=vs_jobs.id AND json_array_length(a.panels)>0 AND NOT EXISTS(SELECT 1 FROM json_each(a.panels) v JOIN json_each(json_extract(v.value,'$.operations')) k WHERE NOT EXISTS(SELECT 1 FROM vs_job_operations o WHERE o.tenant_id=a.tenant_id AND o.job_id=a.job_id AND o.revision=a.revision AND o.panel_id=json_extract(v.value,'$.id') AND o.operation=k.value AND o.status='completata')) AND NOT EXISTS(SELECT 1 FROM vs_job_operations o WHERE o.tenant_id=a.tenant_id AND o.job_id=a.job_id AND o.revision=a.revision AND o.status!='completata'))";
 if(action==='ready'){
 if(j.status==='pronta'||j.status==='montaggio')return response({ok:true});
 const result=await query("UPDATE vs_jobs SET status='pronta',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=? AND status IN ('confermata','progettazione','produzione') AND "+guard,t,j.id,p.revision).run();
 return result.meta.changes?response({ok:true}):error('Completa tutte le lavorazioni e il controllo qualità',409);
 }
 if(!['pronta','montaggio'].includes(j.status))return error('Conferma prima la fine produzione',409);
 if(action==='schedule'){
 const start=Date.parse(x.starts_at),end=Date.parse(x.ends_at),kind=x.kind;
 if(!['consegna','montaggio'].includes(kind)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return error('Tipo, data e orari validi obbligatori');
 const key=id(),starts=new Date(start).toISOString(),ends=new Date(end).toISOString(),due=new Date(start).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
 const existing=await query("SELECT id FROM vs_agenda WHERE tenant_id=? AND job_id=? AND kind IN ('consegna','montaggio') AND status='programmato'",t,j.id).first();
 const statements=[
 query("UPDATE vs_jobs SET due_date=?,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=? AND status IN ('pronta','montaggio') AND "+guard,due,t,j.id,p.revision),
 query("UPDATE vs_agenda SET status='annullato' WHERE tenant_id=? AND job_id=? AND kind IN ('consegna','montaggio') AND status='programmato' AND EXISTS(SELECT 1 FROM vs_jobs WHERE tenant_id=? AND id=? AND status IN ('pronta','montaggio') AND "+guard+")",t,j.id,t,j.id,p.revision),
 query("INSERT INTO vs_agenda(id,tenant_id,job_id,title,kind,starts_at,ends_at,notes) SELECT ?,tenant_id,id,?,?,?,?,? FROM vs_jobs WHERE tenant_id=? AND id=? AND status IN ('pronta','montaggio') AND "+guard,key,(kind==='montaggio'?'Montaggio · ':'Consegna · ')+j.title,kind,starts,ends,txt(x.notes,2000),t,j.id,p.revision)];
 const result=await db.batch(statements);return result[2].meta.changes?response({ok:true,id:key,replaced:!!existing}):error('Pianificazione non effettuata: aggiorna la commessa',409);
 }
 if(x.confirmed!==true)return error('Conferma la consegna o il montaggio effettivo');
 const stockTable=await query("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_stock_moves'").first();
 const stockGuard=stockTable?" AND NOT EXISTS(SELECT 1 FROM vs_stock_moves m WHERE m.tenant_id=vs_jobs.tenant_id AND m.job_id=vs_jobs.id GROUP BY m.stock_id HAVING SUM(CASE m.kind WHEN 'riserva' THEN m.qty WHEN 'rilascio' THEN -m.qty WHEN 'consumo' THEN -m.qty ELSE 0 END)>0)":"";
 const result=await db.batch([query("UPDATE vs_jobs SET status='completata',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=? AND status IN ('pronta','montaggio') AND "+guard+stockGuard,t,j.id,p.revision),query("UPDATE vs_agenda SET status=CASE WHEN kind IN ('consegna','montaggio') THEN 'completato' ELSE 'annullato' END WHERE tenant_id=? AND job_id=? AND status='programmato' AND EXISTS(SELECT 1 FROM vs_jobs WHERE tenant_id=? AND id=? AND status='completata')",t,j.id,t,j.id)]);
 return result[0].meta.changes?response({ok:true}):error('Verifica lavorazioni, revisione e materiali ancora riservati prima di chiudere',409);
 }
 const assign=path.match(/^production\/([\w-]+)\/assign$/);
 if(assign&&method==='PATCH'){
 if(!['titolare','commerciale'].includes(u.staff_role||'titolare'))return error('Permessi insufficienti',403);
 const j=await job(assign[1]);if(!j)return error('Commessa non trovata',404);
 if(!['confermata','progettazione','produzione'].includes(j.status))return error('Commessa non modificabile',409);
 const p=j.project_id&&await project(j.project_id);
 if(!p||p.revision!==x.revision)return error('Revisione modificata',409);
 if(!Array.isArray(x.ids)||!x.ids.length||x.ids.length>560||new Set(x.ids).size!==x.ids.length||x.ids.some(k=>typeof k!=='string'||!/^[-\w]+$/.test(k)))return error('Selezione non valida');
 const ids=JSON.stringify(x.ids);
 const selected=await rows('SELECT id,status FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?))',t,j.id,p.revision,ids);
 if(selected.length!==x.ids.length||selected.some(o=>o.status==='completata'))return error('Seleziona soltanto lavorazioni non completate della revisione corrente',409);
 const assignee=x.assignee_id===null?null:typeof x.assignee_id==='string'?x.assignee_id:undefined;
 if(assignee===undefined)return error('Operatore non valido');
 const person=assignee===null?null:await query("SELECT s.user_id id,s.name FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=? AND s.user_id=? AND s.role='produzione' AND u.active=1",t,assignee).first();
 if(assignee!==null&&!person)return error('Operatore non disponibile',404);
 const guard="EXISTS(SELECT 1 FROM vs_jobs j JOIN projects p ON p.tenant_id=j.tenant_id AND p.id=j.project_id JOIN vs_production_plans a ON a.tenant_id=j.tenant_id AND a.job_id=j.id AND a.project_id=p.id AND a.revision=p.revision WHERE j.tenant_id=? AND j.id=? AND p.revision=? AND j.status IN ('confermata','progettazione','produzione')) AND (SELECT COUNT(*) FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?)) AND status!='completata')=?";
 const params=[t,j.id,p.revision,t,j.id,p.revision,ids,x.ids.length];
 const result=person?await query("INSERT INTO vs_production_assignments(tenant_id,operation_id,assignee_id,assignee_name,assigned_by) SELECT o.tenant_id,o.id,?,?,? FROM vs_job_operations o WHERE o.tenant_id=? AND o.job_id=? AND o.revision=? AND o.id IN (SELECT value FROM json_each(?)) AND "+guard+" AND EXISTS(SELECT 1 FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=? AND s.user_id=? AND s.role='produzione' AND u.active=1) ON CONFLICT(tenant_id,operation_id) DO UPDATE SET assignee_id=excluded.assignee_id,assignee_name=excluded.assignee_name,assigned_by=excluded.assigned_by,assigned_at=CURRENT_TIMESTAMP",person.id,person.name,String(u.id||''),t,j.id,p.revision,ids,...params,t,person.id).run():await query("DELETE FROM vs_production_assignments WHERE tenant_id=? AND operation_id IN (SELECT value FROM json_each(?)) AND "+guard,t,ids,...params).run();
 if(person&&result.meta.changes!==x.ids.length)return error('Assegnazione non effettuata: aggiorna la scheda',409);
 if(!person){const remaining=await query('SELECT COUNT(*) n FROM vs_production_assignments WHERE tenant_id=? AND operation_id IN (SELECT value FROM json_each(?))',t,ids).first();if(remaining.n)return error('Rimozione non effettuata: aggiorna la scheda',409)}
 return response({ok:true});
 }
 const tech=path.match(/^production\/([\w-]+)\/technical$/);
 if(tech&&method==='GET'){
 const j=await job(tech[1]);if(!j)return error('Commessa non trovata',404);
 const p=j.project_id&&await project(j.project_id);if(!p)return error('Progetto tecnico non collegato',409);
 const revision=Number(new URL(req.url).searchParams.get('revision'));
 if(!Number.isInteger(revision)||revision!==p.revision)return error('Revisione superata: aggiorna la produzione',409);
 const plan=await query('SELECT panels,approved_at FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,revision).first();
 if(!plan)return error('Revisione tecnica non approvata',409);
 const rawModel=decode(p.model);let model;try{model=technicalQuoteModel(rawModel)}catch(e){return error(e.message,409)}if(!Array.isArray(model?.objects))return error('Modello tecnico non valido',409);
 const panels=decode(plan.panels);if(!Array.isArray(panels)||!panels.length)return error('Scheda tecnica non valida',409);
 const planIssue=productionPlanIssue(decode(p.model),panels);if(planIssue)return error(planIssue,409);
 if(rawModel?.type==='glass_quote'&&panels.some(o=>o.technical_pending))return error('Fori o scassi senza coordinate: collega un progetto esecutivo prima di esportare CAD',409);
 const allowed=new Set(panels.map(o=>o.id));
 // Include accessories linked to either approved side and indirect accessory descendants.
 let added=true;while(added){added=false;for(const o of model.objects){if(o.kind==='accessory'&&!allowed.has(o.id)&&(allowed.has(o.attachTo)||allowed.has(o.sharedMount?.panelId))){allowed.add(o.id);added=true}}}
 const objects=model.objects.filter(o=>allowed.has(o.id));
 return response({project:{id:p.id,title:p.title,revision,model:{objects}},job:{id:j.id,title:j.title,due_date:j.due_date},panels,approved_at:plan.approved_at});
 }
 const pm=path.match(/^production\/([\w-]+)\/approve$/);
 if(pm&&method==='POST'){
 const j=await job(pm[1]),p=j?.project_id&&await project(j.project_id);if(!j)return error('Commessa non trovata',404);if(!p)return error('Collega un progetto tecnico',409);
 if(!['confermata','progettazione','produzione'].includes(j.status)||x.revision!==p.revision||x.project_id!==p.id)return error('Commessa o revisione cambiata: aggiorna la scheda',409);
 const existing=await query('SELECT revision,panels FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND revision=? AND project_id=?',t,j.id,p.revision,p.id).first();if(existing){const issue=productionPlanIssue(decode(p.model),decode(existing.panels));return issue?error(issue,409):response({ok:true,already:true})}
 let panels;try{panels=productionPanels(decode(p.model))}catch(e){return error(e.message)}if(!panels.length)return error('Nessuna lastra disponibile');
 // Proposed operations require explicit technical review; optional tempering is never inferred.
 if(!Array.isArray(x.panels)||x.panels.length!==panels.length||new Set(x.panels.map(v=>v?.id)).size!==panels.length)return error('Verifica tutte le lastre');
 for(const panel of panels){const selected=x.panels.find(v=>v?.id===panel.id)?.operations;if(!Array.isArray(selected)||selected.some(v=>!productionOps.includes(v))||!selected.includes('controllo')||panel.holes&&!selected.includes('foratura')||panel.cutouts&&!selected.includes('scassi'))return error('Verifica lavorazioni necessarie per '+panel.label);panel.operations=[...new Set(selected)]}
 const legacy=await rows('SELECT panel_id,operation FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=?',t,j.id,p.revision);for(const o of legacy){const panel=panels.find(v=>v.id===o.panel_id);if(!panel)return error('Lavorazioni esistenti non corrispondenti alle lastre',409);if(!panel.operations.includes(o.operation))panel.operations.push(o.operation)}
 // Atomic approval: guard against concurrent project or job changes before inserting.
 const guard="EXISTS(SELECT 1 FROM vs_jobs j JOIN projects p ON p.tenant_id=j.tenant_id AND p.id=j.project_id WHERE j.tenant_id=? AND j.id=? AND p.id=? AND p.revision=? AND j.status IN ('confermata','progettazione','produzione'))";
 const batch=[query('INSERT INTO vs_production_plans(tenant_id,job_id,project_id,revision,panels,approved_by) SELECT ?,?,?,?,?,? WHERE '+guard+' ON CONFLICT(tenant_id,job_id,revision) DO NOTHING',t,j.id,p.id,p.revision,JSON.stringify(panels),String(u.id||''),t,j.id,p.id,p.revision)];
 // One SQL statement per panel; bounded D1 batches and variable counts.
 if(panels.length>80)return error('Massimo 80 lastre per conferma tecnica; suddividi il progetto');
 for(const panel of panels){batch.push(query("INSERT INTO vs_job_operations(id,tenant_id,job_id,panel_id,panel_label,revision,operation) SELECT lower(hex(randomblob(16))),a.tenant_id,a.job_id,?,?,a.revision,v.value FROM vs_production_plans a JOIN json_each(?) v WHERE a.tenant_id=? AND a.job_id=? AND a.revision=? AND a.project_id=? AND "+guard+" ON CONFLICT(tenant_id,job_id,panel_id,revision,operation) DO NOTHING",panel.id,panel.label,JSON.stringify(panel.operations),t,j.id,p.revision,p.id,t,j.id,p.id,p.revision))}
 batch.push(query("UPDATE vs_jobs SET status='produzione',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=? AND "+guard,t,j.id,t,j.id,p.id,p.revision));
 const result=await db.batch(batch);if(!result[0].meta.changes)return error('Revisione già approvata o modificata: aggiorna',409);return response({ok:true});
 }
 if(path==='jobs'&&method==='GET'){await financeReady(db);return response({items:await rows("SELECT j.*,c.name client_name,COALESCE((SELECT SUM(k.amount_cents) FROM vs_job_costs k WHERE k.tenant_id=j.tenant_id AND k.job_id=j.id),0) cost_cents,COALESCE((SELECT SUM(CASE WHEN v.kind='nota_credito' THEN -v.amount_cents ELSE v.amount_cents END) FROM vs_job_cash v WHERE v.tenant_id=j.tenant_id AND v.job_id=j.id),0) paid_cents FROM vs_jobs j JOIN clients c ON c.id=j.client_id AND c.tenant_id=j.tenant_id WHERE j.tenant_id=? ORDER BY j.created_at DESC",t)});}
 if(path==='jobs'&&method==='POST'){
  const p=await project(txt(x.quote_id));if(!p||!decode(p.model)||!p.client_id)return error('Preventivo valido con cliente obbligatorio');
  if(!projectAllowed(u.capabilities,p.model))return error('Progettazione non inclusa nel piano attivo',403);
  const customer=await query('SELECT id FROM clients WHERE tenant_id=? AND id=?',t,p.client_id).first();if(!customer)return error('Cliente non trovato');
  const q=decode(p.quote),net=cents(q?.net),gross=cents(q?.total);if(net===null||gross===null||gross<net)return error('Importi preventivo non validi');
  await offersReady(db);
  const existingOffer=await query("SELECT id FROM vs_offers WHERE tenant_id=? AND quote_id=? AND revision=? AND status='inviata' AND expires_on>=?",t,p.id,p.revision,new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'})).first();
  if(existingOffer)return error('Esiste un’offerta digitale attiva: attendi il cliente o revoca il link prima della conferma manuale',409);
  const key=id();
  await db.batch([query("INSERT INTO vs_jobs(id,tenant_id,client_id,quote_id,project_id,title,quote_revision,quote_snapshot,net_cents,gross_cents,status) SELECT ?,tenant_id,client_id,id,CASE WHEN json_extract(model,'$.type')='glass_quote' THEN NULL ELSE id END,title,revision,?,?,?,'produzione' FROM projects WHERE tenant_id=? AND id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM vs_offers o WHERE o.tenant_id=projects.tenant_id AND o.quote_id=projects.id AND o.revision=projects.revision AND o.status='inviata' AND o.expires_on>=?) ON CONFLICT(tenant_id,quote_id) DO NOTHING",key,JSON.stringify({model:decode(p.model),quote:q}),net,gross,t,p.id,p.revision,new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'})),query("UPDATE projects SET status='accettato' WHERE tenant_id=? AND id=? AND EXISTS(SELECT 1 FROM vs_jobs WHERE tenant_id=? AND quote_id=?)",t,p.id,t,p.id)]);
  const saved=await query('SELECT id,status FROM vs_jobs WHERE tenant_id=? AND quote_id=?',t,p.id).first();if(saved&&saved.status!=='annullata'){await crmReady(db);await query("UPDATE vs_crm_deals SET stage='vinta',probability=100,estimated_cents=?,loss_reason='',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND quote_id=?",net,t,p.id).run()}return saved?response({ok:true,id:saved.id}):error('Preventivo modificato: riprova',409);
 }
 const jm=path.match(/^jobs\/([\w-]+)$/);
 if(jm){const j=await job(jm[1]);if(!j)return error('Commessa non trovata',404);
  if(method==='GET'){await offersReady(db);const offer=await query("SELECT id,deposit_cents,responded_name,responded_at,revision FROM vs_offers WHERE tenant_id=? AND job_id=? AND status='accettata'",t,j.id).first();return response({item:j,offer,operations:await rows('SELECT * FROM vs_job_operations WHERE tenant_id=? AND job_id=? ORDER BY panel_label,operation',t,j.id),costs:await rows('SELECT * FROM vs_job_costs WHERE tenant_id=? AND job_id=? ORDER BY incurred_on DESC',t,j.id)});}
  if(method==='PATCH'){
   const status=x.status??j.status,allowed=['confermata','progettazione','produzione','pronta','montaggio','completata','annullata'];if(!allowed.includes(status))return error('Stato non valido');
   const due=x.due_date===undefined?j.due_date:x.due_date||null;if(due&&!day(due))return error('Data non valida');
   const pid=x.project_id===undefined?j.project_id:x.project_id||null; if(x.project_id!==undefined&&u.capabilities?.version===2&&!u.capabilities.designer&&pid!==j.project_id)return error('Progettazione non inclusa nel piano attivo',403); if(pid){const p=await project(pid);if(!p||p.client_id!==j.client_id||decode(p.model)?.type==='glass_quote'&&(p.id!==j.quote_id||p.revision!==j.quote_revision))return error('Seleziona un progetto tecnico dello stesso cliente')}
   if(['pronta','montaggio','completata'].includes(status)&&(u.capabilities?.production??u.capabilities?.enterprise)!==false&&pid){
    const p=pid&&await project(pid);if(!p)return error('Progetto tecnico obbligatorio');
    const panels=productionPanels(decode(p.model));
    const plan=await query('SELECT revision FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,p.revision).first();if(!plan)return error('Approva prima la revisione tecnica nel centro produzione',409);
    const ops=await rows('SELECT panel_id,status,operation FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=?',t,j.id,p.revision);
    if(!panels.length||ops.some(o=>o.status!=='completata')||panels.some(panel=>!ops.some(o=>o.panel_id===panel.id&&o.operation==='controllo'&&o.status==='completata')))return error('Completa le lavorazioni correnti e il controllo di ogni lastra prima di avanzare');
   }
   if(['annullata','completata'].includes(status)){
    const stockTable=await query("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_stock_moves'").first();
    if(stockTable){const pending=await rows("SELECT stock_id,SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END) qty FROM vs_stock_moves WHERE tenant_id=? AND job_id=? GROUP BY stock_id HAVING qty>0",t,j.id);if(pending.length)return error('Consuma o rilascia tutti i materiali riservati prima di chiudere la commessa',409)}
   }
   if(pid!==j.project_id&&(await query('SELECT COUNT(*) n FROM vs_job_operations WHERE tenant_id=? AND job_id=?',t,j.id).first()).n)return error('Non puoi sostituire un progetto con lavorazioni già registrate');
   const changes=[query('UPDATE vs_jobs SET status=?,due_date=?,project_id=?,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=?',status,due,pid,t,j.id)];
   // A closed job must not leave active appointments in the operational calendar.
   if(status==='annullata')changes.push(query("UPDATE vs_agenda SET status='annullato' WHERE tenant_id=? AND job_id=? AND status='programmato'",t,j.id));
   if(status==='completata')changes.push(query("UPDATE vs_agenda SET status=CASE WHEN kind IN ('consegna','montaggio') THEN 'completato' ELSE 'annullato' END WHERE tenant_id=? AND job_id=? AND status='programmato'",t,j.id));
   await db.batch(changes);return response({ok:true});
  }
 }
 if(path==='operations'&&method==='GET')return response({items:await rows('SELECT o.*,j.title job_title,p.revision current_revision FROM vs_job_operations o JOIN vs_jobs j ON j.id=o.job_id AND j.tenant_id=o.tenant_id LEFT JOIN projects p ON p.id=j.project_id AND p.tenant_id=j.tenant_id WHERE o.tenant_id=? ORDER BY j.title,o.panel_label,o.operation',t)});
 if(path==='operations'&&method==='POST'){
  const j=await job(txt(x.job_id)),p=j?.project_id&&await project(j.project_id);if(!p)return error('Collega prima un progetto tecnico');
  if(['annullata','completata','pronta','montaggio'].includes(j.status))return error('Commessa non modificabile',409);
  const panels=decode(p.model)?.objects?.filter(o=>['glass','mirror'].includes(o.kind))||[];const panel=panels.find(o=>o.id===x.panel_id);if(!panel)return error('Lastra non trovata');
  const op=txt(x.operation,60);if(!['taglio','molatura','foratura','scassi','tempra','controllo','imballaggio'].includes(op))return error('Lavorazione non valida');
  await query('INSERT INTO vs_job_operations(id,tenant_id,job_id,panel_id,panel_label,revision,operation) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant_id,job_id,panel_id,revision,operation) DO NOTHING',id(),t,j.id,panel.id,txt(panel.name)||'Lastra',p.revision,op).run();return response({ok:true});
 }
 const bulk=path.match(/^production\/([\w-]+)\/operations$/);
 if(bulk&&method==='PATCH'){
 const j=await job(bulk[1]);if(!j)return error('Commessa non trovata',404);
 const p=j.project_id&&await project(j.project_id);
 if(!p||p.revision!==x.revision||!['confermata','progettazione','produzione'].includes(j.status))return error('Revisione o stato commessa cambiato',409);
 const plan=await query('SELECT 1 FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND project_id=? AND revision=?',t,j.id,p.id,p.revision).first();if(!plan)return error('Revisione non approvata',409);
 if(!Array.isArray(x.ids)||!x.ids.length||x.ids.length>560||new Set(x.ids).size!==x.ids.length||x.ids.some(k=>typeof k!=='string'||!/^[-\w]+$/.test(k))||!['da_fare','in_corso','completata'].includes(x.status))return error('Selezione o stato non valido');
 const selected=await rows('SELECT * FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?))',t,j.id,p.revision,JSON.stringify(x.ids));
 if(selected.length!==x.ids.length)return error('Lavorazioni non disponibili nella revisione corrente',409);
 if(selected.some(o=>o.status==='bloccata'))return error('Risolvi prima i blocchi dalla scheda dettagliata',409);
 if(selected.some(o=>o.operation==='controllo')&&x.status==='completata'&&(x.quality_confirmed!==true||selected.some(o=>o.operation!=='controllo')))return error('Conferma separatamente il controllo qualità',409);
 const ids=JSON.stringify(x.ids);
 const guard="EXISTS(SELECT 1 FROM vs_jobs j JOIN projects p ON p.tenant_id=j.tenant_id AND p.id=j.project_id JOIN vs_production_plans a ON a.tenant_id=j.tenant_id AND a.job_id=j.id AND a.project_id=p.id AND a.revision=p.revision WHERE j.tenant_id=? AND j.id=? AND p.revision=? AND j.status IN ('confermata','progettazione','produzione'))";
 const quality=x.status==='completata'&&selected.some(o=>o.operation==='controllo');
 const qualityGuard=quality?" AND NOT EXISTS(SELECT 1 FROM vs_job_operations q WHERE q.tenant_id=vs_job_operations.tenant_id AND q.job_id=vs_job_operations.job_id AND q.revision=vs_job_operations.revision AND q.panel_id IN (SELECT panel_id FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?))) AND q.operation NOT IN ('controllo','imballaggio') AND q.status!='completata')":"";
 const args=[x.status,t,j.id,p.revision,ids,t,j.id,p.revision,t,j.id,p.revision,ids,x.ids.length,...(quality?[t,j.id,p.revision,ids]:[])];
 const result=await query("UPDATE vs_job_operations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?)) AND "+guard+" AND (SELECT COUNT(*) FROM vs_job_operations WHERE tenant_id=? AND job_id=? AND revision=? AND id IN (SELECT value FROM json_each(?)) AND status!='bloccata')=?"+qualityGuard,...args).run();
 return result.meta.changes===x.ids.length?response({ok:true,updated:result.meta.changes}):error('Aggiornamento non effettuato: verifica revisione, blocchi e lavorazioni prima del controllo qualità',409);
 }
 const om=path.match(/^operations\/([\w-]+)$/);
 if(om&&method==='PATCH'){if(!['da_fare','in_corso','completata','bloccata'].includes(x.status))return error('Stato non valido');const operation=await query('SELECT o.*,j.status job_status,p.revision current_revision FROM vs_job_operations o JOIN vs_jobs j ON j.id=o.job_id AND j.tenant_id=o.tenant_id LEFT JOIN projects p ON p.id=j.project_id AND p.tenant_id=j.tenant_id WHERE o.tenant_id=? AND o.id=?',t,om[1]).first();if(!operation)return error('Lavorazione non trovata',404);if(['completata','annullata'].includes(operation.job_status)||operation.revision!==operation.current_revision)return error('Lavorazione di commessa chiusa o revisione superata',409);if(['pronta','montaggio'].includes(operation.job_status)&&x.status!=='completata')return error('Riporta prima la commessa in produzione',409);const approved=await query('SELECT 1 FROM vs_production_plans WHERE tenant_id=? AND job_id=? AND revision=?',t,operation.job_id,operation.revision).first();if(!approved)return error('Approva prima la revisione tecnica nel centro produzione',409);const result=await query('UPDATE vs_job_operations SET status=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=? AND EXISTS(SELECT 1 FROM vs_jobs j JOIN projects p ON p.id=j.project_id AND p.tenant_id=j.tenant_id WHERE j.id=vs_job_operations.job_id AND j.tenant_id=vs_job_operations.tenant_id AND p.revision=vs_job_operations.revision AND j.status NOT IN (\'completata\',\'annullata\'))',x.status,txt(x.notes,2000),t,om[1]).run();return result.meta.changes?response({ok:true}):error('Lavorazione non trovata',404)}
 if(path==='agenda'&&method==='GET')return response({items:await rows('SELECT a.*,j.title job_title FROM vs_agenda a LEFT JOIN vs_jobs j ON j.id=a.job_id AND j.tenant_id=a.tenant_id WHERE a.tenant_id=? ORDER BY a.starts_at',t)});
 if(path==='agenda'&&method==='POST'){const title=txt(x.title),kind=x.kind,start=Date.parse(x.starts_at),end=Date.parse(x.ends_at),jid=x.job_id||null;if(!title||!['sopralluogo','appuntamento','produzione','consegna','montaggio'].includes(kind)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return error('Titolo, tipo e orari validi obbligatori');if(jid){const linked=await job(jid);if(!linked)return error('Commessa non trovata');if(['completata','annullata'].includes(linked.status))return error('Commessa chiusa: impossibile programmare nuovi eventi',409);}await query('INSERT INTO vs_agenda(id,tenant_id,job_id,title,kind,starts_at,ends_at,notes) VALUES(?,?,?,?,?,?,?,?)',id(),t,jid,title,kind,new Date(start).toISOString(),new Date(end).toISOString(),txt(x.notes,2000)).run();return response({ok:true})}
 const am=path.match(/^agenda\/([\w-]+)$/);
 if(am&&method==='PATCH'){if(!['programmato','completato','annullato'].includes(x.status))return error('Stato non valido');const r=await query('UPDATE vs_agenda SET status=? WHERE tenant_id=? AND id=?',x.status,t,am[1]).run();return r.meta.changes?response({ok:true}):error('Evento non trovato',404)}
 if(path==='costs'&&method==='POST'){const j=await job(txt(x.job_id)),amount=cents(x.amount),description=txt(x.description);if(!j||!amount||!description||!day(x.incurred_on)||!['materiali','manodopera','fornitore','trasporto','altro'].includes(x.kind))return error('Dati costo non validi');await query('INSERT INTO vs_job_costs(id,tenant_id,job_id,kind,description,amount_cents,incurred_on) VALUES(?,?,?,?,?,?,?)',id(),t,j.id,x.kind,description,amount,x.incurred_on).run();return response({ok:true})}
 return error('Operazione sconosciuta',404);
}
