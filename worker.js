import {stripeReady,sandboxTenant,stripeSandboxAPI,stripeWebhook} from './stripe-sandbox.js';
import {TRIAL_PLAN,accessReady,trialWindow,trialInfo} from './access-lifecycle.js';
import {productionProfilesAPI} from './production-profiles.js';
import {inventoryReady,technicalStockStatements} from './inventory.js';
import {publicOffer} from './offers.js';
import {ensure as ensureOfferBusiness} from './business.js';
import {crmReady as ensureOfferCrm} from './crm.js';
import {backupFiles,technicalKey,inspectBackup} from './backup.js';
import {commercialPlans,isCommercialPlan,planPolicy,planAllows,projectAllowed,subscriptionReadOnly} from './entitlements.js';
import {allowed,staffRole,staffAPI} from './staff.js';
import {business} from './business.js';
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store',...headers}});
const uid=()=>crypto.randomUUID();
const iso=()=>new Date().toISOString();
const bytes=s=>new TextEncoder().encode(s);
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function sha(s){return hex(await crypto.subtle.digest('SHA-256',bytes(s)))}
async function safeEqual(a,b){const ha=await sha(a),hb=await sha(b);let delta=0;for(let i=0;i<ha.length;i++)delta|=ha.charCodeAt(i)^hb.charCodeAt(i);return delta===0}
async function passhash(password,salt){let k=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:un64(salt),iterations:100000,hash:'SHA-256'},k,256))}
async function setPass(pass){let salt=b64(crypto.getRandomValues(new Uint8Array(16)));return [salt,await passhash(pass,salt)]}
function cookie(token){return `vs_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`}
const fail=(s,msg)=>json({error:msg},s);
async function auth(req,env){const token=req.headers.get('cookie')?.match(/(?:^|;\s*)vs_session=([^;]+)/)?.[1];if(!token)return null;const row=await env.DB.prepare('SELECT u.id,u.tenant_id,u.email,u.role,u.active,t.status tenant_status,t.name tenant_name,t.plan_id,t.ends_at FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN tenants t ON t.id=u.tenant_id WHERE s.token_hash=? AND s.expires_at>?').bind(await sha(token),iso()).first();if(!row||!row.active||(row.role==='tenant'&&(!row.tenant_id||!['active','paused'].includes(row.tenant_status))))return null;return row}
async function begin(req,env,user){const token=hex(crypto.getRandomValues(new Uint8Array(32)));const expires=new Date(Date.now()+7*86400000).toISOString();const result=await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) SELECT ?,u.id,? FROM users u LEFT JOIN tenants t ON t.id=u.tenant_id WHERE u.id=? AND u.active=1 AND (u.role='superadmin' OR t.status IN ('active','paused'))").bind(await sha(token),expires,user.id).run();if(!result.meta.changes)return fail(403,'Accesso non disponibile');return json({ok:true,role:user.role,tenantId:user.tenant_id},200,{'set-cookie':cookie(token)})}
const parse=async req=>{try{return await req.json()}catch{return {}}};
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const textv=(v,l=10000)=>String(v??'').slice(0,l);
async function audit(env,u,action,details=''){await env.DB.prepare('INSERT INTO audit(id,actor_id,tenant_id,action,details) VALUES(?,?,?,?,?)').bind(uid(),u.id,u.tenant_id,action,textv(details,2000)).run()}
async function ensureCommercialPlans(db){
 await db.batch(commercialPlans.map(p=>db.prepare('INSERT OR IGNORE INTO plans(id,name,monthly,yearly,max_projects,features) VALUES(?,?,?,?,0,?)').bind(p.id,p.name,p.monthly,p.yearly,JSON.stringify({commercialVersion:2,level:p.level}))));
}
async function handle(req,env){const url=new URL(req.url),p=url.pathname,method=req.method;if(!['GET','HEAD','OPTIONS'].includes(method)){const origin=req.headers.get('origin');if(origin&&new URL(origin).host!==url.host)return fail(403,'Origine non autorizzata')} if(method==='OPTIONS')return new Response(null,{status:204});
if(p==='/api/health')return json({ok:true,service:'VetroStudio 3D',time:iso()});
if(p==='/api/setup-status')return json({needsSetup:false,adminConfigured:!!(env.SUPER_ADMIN_EMAIL&&env.SUPER_ADMIN_PASSWORD)});
if(p==='/api/bootstrap')return fail(404,'Endpoint disattivato');
if(p==='/api/signup-request'&&method==='POST'){
 const x=await parse(req),mode=x.mode??'paid',planId=x.plan_id??'essential',email=String(x.email||'').trim().toLowerCase(),company=String(x.company||'').trim();
 if(!['trial','paid'].includes(mode)||!isCommercialPlan(planId))return fail(400,'Piano o modalità non validi');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||!company||company.length>160)return fail(400,'Ragione sociale ed email valide sono obbligatorie');
 await accessReady(env.DB);const id=uid();
 await env.DB.batch([
  env.DB.prepare('INSERT INTO signup_requests(id,company,email,vat,phone,note) VALUES(?,?,?,?,?,?)').bind(id,company,email,textv(x.vat,60),textv(x.phone,80),textv((mode==='trial'?'Prova Enterprise 14 giorni · ':'')+'Piano richiesto: '+commercialPlans.find(p=>p.id===planId).name+' · '+String(x.note||''),500)),
  env.DB.prepare('INSERT INTO vs_signup_intents(request_id,mode,requested_plan) VALUES(?,?,?)').bind(id,mode,planId)
 ]);return json({ok:true,message:'Richiesta inviata'})
}
if(p==='/api/login'&&method==='POST'){
 const x=await parse(req),email=String(x.email||'').trim().toLowerCase(),password=String(x.password||'');
 if(!email||!password)return fail(400,'Credenziali richieste');
 const adminEmail=String(env.SUPER_ADMIN_EMAIL||'').trim().toLowerCase();
 if(adminEmail&&email===adminEmail){
  if(!env.SUPER_ADMIN_PASSWORD||!(await safeEqual(password,String(env.SUPER_ADMIN_PASSWORD))))return fail(401,'Credenziali non valide');
  let row=await env.DB.prepare("SELECT * FROM users WHERE role='superadmin' LIMIT 1").first();
  if(row){
   if(row.email!==adminEmail){const occupied=await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(adminEmail).first();if(occupied)return fail(409,'Email già assegnata a un account vetreria');await env.DB.prepare('UPDATE users SET email=?,active=1 WHERE id=?').bind(adminEmail,row.id).run();row.email=adminEmail}
  }else{
   const occupied=await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(adminEmail).first();if(occupied)return fail(409,'Email già assegnata a un account vetreria');
   const id=uid(),[salt,hash]=await setPass(hex(crypto.getRandomValues(new Uint8Array(32))));
   await env.DB.prepare("INSERT INTO users(id,email,password_salt,password_hash,role,active) VALUES(?,?,?,?, 'superadmin',1)").bind(id,adminEmail,salt,hash).run();row={id,email:adminEmail,role:'superadmin',tenant_id:null};
  }
  return await begin(req,env,row);
 }
 const row=await env.DB.prepare("SELECT * FROM users WHERE email=? AND role='tenant'").bind(email).first();
 if(!row||!row.active)return fail(401,'Credenziali non valide');
 if(!(await safeEqual(await passhash(password,row.password_salt),row.password_hash)))return fail(401,'Credenziali non valide');
 const t=await env.DB.prepare('SELECT status FROM tenants WHERE id=?').bind(row.tenant_id).first();
 if(!t||!['active','paused'].includes(t.status))return fail(403,'Accesso non disponibile: contatta il supporto');
 return await begin(req,env,row);
}
if(p==='/api/billing/webhook')return stripeWebhook(req,env);
if(p==='/api/public/offer')return publicOffer(req,env,ensureOfferBusiness,ensureOfferCrm);
const u=await auth(req,env);if(!u)return fail(401,'Sessione non valida. Effettua l’accesso.');
if(p.startsWith('/api/billing/'))return stripeSandboxAPI(req,env,u,u.role==='tenant'?await staffRole(env.DB,u):null);
if(u.role==='tenant'&&subscriptionReadOnly(u.tenant_status,u.ends_at,new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}),u.plan_id)&&!['GET','HEAD'].includes(method)&&!['/api/logout','/api/account/password'].includes(p))return fail(403,u.plan_id===TRIAL_PLAN?'Prova scaduta o sospesa: account in sola lettura':'Account in sola lettura: abbonamento sospeso');
if(u.role==='tenant'){
 const plan=await env.DB.prepare('SELECT name,features,enabled FROM plans WHERE id=?').bind(u.plan_id||'professional').first();
 let features={};try{features=JSON.parse(plan?.features||'{}')}catch{}
 u.capabilities=planPolicy(u.plan_id,features);u.plan_name=u.plan_id===TRIAL_PLAN?'Prova Enterprise':plan?.name||null;
 if(!planAllows(u.capabilities,p,method))return fail(403,'Funzionalità non inclusa nel piano attivo');
 if(u.plan_id!==TRIAL_PLAN&&plan&& !plan.enabled && !['GET','HEAD'].includes(method)&&!['/api/logout','/api/account/password'].includes(p))return fail(403,'Piano disabilitato: accesso in sola lettura');
 u.staff_role=await staffRole(env.DB,u);
 if(!allowed(u.staff_role,p,method))return fail(403,'Permessi insufficienti per questa operazione');
 if(/^\/api\/business\/(staff|activity)(\/|$)/.test(p))return staffAPI(req,env,u,{json,fail,uid,setPass,audit,parse});
}
if(p==='/api/production-profiles'||p.startsWith('/api/production-profiles/'))return productionProfilesAPI(req,env,u,{json,fail,uid,audit,parse});
if(p==='/api/export-dwg'&&method==='POST'){
 if(u.role!=='tenant')return fail(403,'Accesso riservato alla vetreria');
 if(!env.CAD_CONVERTER_URL||!env.CAD_CONVERTER_TOKEN)return fail(503,'Servizio DWG non configurato');
 const endpoint=String(env.CAD_CONVERTER_URL).replace(/\/$/,'')+'/export-dwg';
 if(!endpoint.startsWith('https://'))return fail(503,'Servizio CAD: URL HTTPS obbligatorio');
 let form;try{form=await req.formData()}catch{return fail(400,'Caricamento DXF non valido')}
 const file=form.get('dxf');
 if(!file||typeof file.arrayBuffer!=='function'||!file.size||file.size>12*1024*1024)return fail(400,'DXF mancante o troppo grande');
 const forward=new FormData();forward.append('dxf',file,'source.dxf');
 try{
  const result=await fetch(endpoint,{method:'POST',headers:{'X-CAD-Token':env.CAD_CONVERTER_TOKEN},body:forward,signal:AbortSignal.timeout(60000)});
  if(!result.ok){const data=await result.json().catch(()=>({}));return fail(result.status===422?422:502,String(data.detail||'Conversione DWG non disponibile'))}
  const binary=await result.arrayBuffer();
  if(binary.byteLength>10*1024*1024||!/^AC10\d\d$/.test(new TextDecoder().decode(binary.slice(0,6))))return fail(502,'Risposta DWG non valida');
  return new Response(binary,{headers:{'content-type':'application/acad','cache-control':'no-store','content-disposition':'attachment; filename="vetri.dwg"'}});
 }catch{return fail(502,'Servizio DWG non raggiungibile')}
}
if(p.startsWith('/api/business/')){
 const result=await business(req,env,u);
 if(result.ok&&!['GET','HEAD'].includes(method))await audit(env,u,'business.'+method.toLowerCase(),p.slice(14)).catch(e=>console.error('Audit failed',e));
 return result;
}
// Libreria tecnica privata: dati su D1, file CAD su R2; nessuna condivisione tra vetrerie.
if(p.startsWith('/api/technical-accessories')){
 if(u.role!=='tenant')return fail(403,'Accesso riservato alla vetreria');
 // Direct CAD conversion through an independently hosted, authenticated conversion service.
 // Draft data only; existing approval flow remains mandatory.
 if(p==='/api/technical-accessories/convert'&&method==='POST'){
  if(!env.CAD_CONVERTER_URL||!env.CAD_CONVERTER_TOKEN)return fail(503,'Servizio CAD non configurato: imposta CAD_CONVERTER_URL e CAD_CONVERTER_TOKEN');
  const url=String(env.CAD_CONVERTER_URL).replace(/\/$/,'')+'/convert';
  if(!url.startsWith('https://'))return fail(503,'Servizio CAD: URL HTTPS obbligatorio');
  let form;try{form=await req.formData()}catch{return fail(400,'Caricamento multipart non valido')}
  let forward=new FormData();let fileCount=0;
  for(const ext of ['dwg','step']){
   const file=form.get(ext);
   if(file&&typeof file.arrayBuffer==='function'){
    if(!file.size||file.size>12*1024*1024)return fail(413,'File CAD vuoto o maggiore di 12 MB');
    const head=new Uint8Array(await file.slice(0,2048).arrayBuffer());
    const sig=new TextDecoder().decode(head);
    if(ext==='dwg'&&!sig.startsWith('AC10'))return fail(422,'DWG non riconosciuto');
    if(ext==='step'&&!sig.includes('ISO-10303-21'))return fail(422,'STEP non riconosciuto');
    forward.append(ext,file,ext+'.'+(ext==='dwg'?'dwg':'step'));fileCount++;
   }
  }
  if(!fileCount)return fail(400,'Carica un DWG o STEP');
  const layers=String(form.get('cutting_layers')||'').slice(0,400);forward.append('cutting_layers',layers);
  try{
   const converted=await fetch(url,{method:'POST',headers:{'X-CAD-Token':env.CAD_CONVERTER_TOKEN},body:forward,signal:AbortSignal.timeout(95000)});
   const data=await converted.json().catch(()=>({detail:'Servizio CAD: risposta non leggibile'}));
   if(!converted.ok)return json({error:String(data.detail||data.error||'Conversione fallita')},converted.status>=500?502:422);
   if(data.format!=='vetrostudio-technical-import'||data.status!=='draft'||data.version!==1)return fail(502,'Risposta CAD non conforme');
   return json(data);
  }catch(e){return fail(502,'Servizio CAD non raggiungibile: '+String(e.message||e).slice(0,150))}
 }

 const match=p.match(/^\/api\/technical-accessories(?:\/([\w-]+))?(?:\/files\/(dwg|step|dxf|glb))?$/);
 if(!match)return fail(404,'Percorso non valido');
 const id=match[1],fileType=match[2],tenant=u.tenant_id;
 if(!id&&method==='GET')return json({items:(await env.DB.prepare('SELECT id,code,name,category,manufacturer,glass_min,glass_max,price,status,cut_spec,model_meta,created_at,updated_at FROM technical_accessories WHERE tenant_id=? ORDER BY name').bind(tenant).all()).results});
 if(!id&&method==='POST'){
  const x=await parse(req),code=textv(x.code,80).trim(),name=textv(x.name,160).trim();
  if(!code||!name)return fail(400,'Codice e nome sono obbligatori');
  const newId=uid();
  try{await inventoryReady(env.DB);const conflict=await env.DB.prepare("SELECT s.id FROM vs_stock s WHERE s.tenant_id=? AND lower(s.sku)=lower(?) AND (s.kind<>'ferramenta' OR EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=s.tenant_id AND l.stock_id=s.id) OR (SELECT COUNT(*) FROM vs_stock b WHERE b.tenant_id=s.tenant_id AND lower(b.sku)=lower(s.sku))>1)").bind(tenant,code).first();if(conflict)return fail(409,'Codice già associato a un articolo incompatibile');await env.DB.batch([env.DB.prepare('INSERT INTO technical_accessories(id,tenant_id,code,name,category,manufacturer,glass_min,glass_max,price,status,cut_spec,model_meta) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(newId,tenant,code,name,textv(x.category||'cerniera',60),textv(x.manufacturer,160),num(x.glass_min||4),num(x.glass_max||25),num(x.price||0),'draft',JSON.stringify({holes:[],cutouts:[],origin:[0,0]}),JSON.stringify({})),...technicalStockStatements(env.DB,tenant,newId)]);}
  catch(e){return fail(409,'Codice già utilizzato o sincronizzazione magazzino non riuscita')}
  await audit(env,u,'technical.create',newId);return json({ok:true,id:newId});
 }
 if(!id)return fail(405,'Metodo non previsto');
 const item=await env.DB.prepare('SELECT * FROM technical_accessories WHERE id=? AND tenant_id=?').bind(id,tenant).first();
 if(!item)return fail(404,'Accessorio non trovato');
 if(fileType){
  if(!env.TECH_FILES)return fail(503,'Archivio R2 non collegato: configura il binding TECH_FILES');
  const key=`technical/${tenant}/${id}/${fileType}`;
  if(method==='GET'){
   const stored=await env.TECH_FILES.get(key);if(!stored)return fail(404,'File non caricato');
   return new Response(stored.body,{headers:{'Content-Type':fileType==='glb'?'model/gltf-binary':'application/octet-stream','Content-Disposition':'attachment; filename="'+id+'.'+fileType+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(method==='PUT'){
   const size=Number(req.headers.get('content-length')||0);
   if(size>12*1024*1024)return fail(413,'Il file supera il limite di 12 MB');
   const bytes=await req.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>12*1024*1024)return fail(400,'File vuoto o troppo grande');
   const magic=new Uint8Array(bytes.slice(0,16));
   const begin=String.fromCharCode(...magic);
   if(fileType==='dwg'&&!begin.startsWith('AC10'))return fail(400,'DWG non riconosciuto');
   if(fileType==='step'&&!new TextDecoder().decode(bytes.slice(0,2048)).includes('ISO-10303-21'))return fail(400,'STEP non riconosciuto');
   if(fileType==='glb'&&!(magic[0]===103&&magic[1]===108&&magic[2]===84&&magic[3]===70))return fail(400,'GLB non riconosciuto');
   if(fileType==='dxf'&&!new TextDecoder().decode(bytes.slice(0,256)).includes('SECTION'))return fail(400,'DXF non riconosciuto');
   await env.TECH_FILES.put(key,bytes,{httpMetadata:{contentType:fileType==='glb'?'model/gltf-binary':'application/octet-stream'}});
   const meta=JSON.parse(item.model_meta||'{}');meta[fileType]={size:bytes.byteLength,uploadedAt:iso()};
   // A display-only GLB does not redefine the approved machining. Other source changes still require review.
   const displayOnly=fileType==='glb';
   await env.DB.prepare(displayOnly?"UPDATE technical_accessories SET model_meta=? WHERE id=? AND tenant_id=?":"UPDATE technical_accessories SET model_meta=?,status='draft',updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(JSON.stringify(meta),id,tenant).run();
   await audit(env,u,'technical.file',id);return json({ok:true,bytes:bytes.byteLength});
  }
  return fail(405,'Metodo non supportato');
 }
 if(method==='GET')return json({item});
 if(method==='PATCH'){
  const x=await parse(req);
  const code=textv(x.code??item.code,80).trim(),name=textv(x.name??item.name,160).trim();
  if(!code||!name)return fail(400,'Codice e nome obbligatori');
  const min=num(x.glass_min??item.glass_min),max=num(x.glass_max??item.glass_max);
  if(min<=0||max<min||max>100)return fail(400,'Spessori non validi');
  let cuts=x.cut_spec??JSON.parse(item.cut_spec||'{}');
  if(!cuts||!Array.isArray(cuts.holes)||!Array.isArray(cuts.cutouts)||cuts.holes.length>80||cuts.cutouts.length>40)return fail(400,'Lavorazioni non valide');
  for(const h of cuts.holes)if(!Number.isFinite(+h.x)||!Number.isFinite(+h.y)||!Number.isFinite(+h.r)||+h.r<=0||+h.r>300)return fail(400,'Foratura non valida');
  for(const poly of cuts.cutouts)if(!Array.isArray(poly)||poly.length<3||poly.length>300||poly.some(q=>!Array.isArray(q)||q.length!==2||!q.every(v=>Number.isFinite(+v))))return fail(400,'Contorno non valido');
  const status=x.status==='approved'?'approved':'draft';
  if(status==='approved'&&!(cuts.holes.length||cuts.cutouts.length||x.no_cutting===true))return fail(400,'Definisci le lavorazioni o conferma che non sono necessarie');
  try{await inventoryReady(env.DB);const conflict=await env.DB.prepare("SELECT s.id FROM vs_stock s WHERE s.tenant_id=? AND lower(s.sku)=lower(?) AND NOT EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=s.tenant_id AND l.stock_id=s.id AND l.technical_id=?) AND (s.kind<>'ferramenta' OR EXISTS(SELECT 1 FROM vs_technical_stock_links l WHERE l.tenant_id=s.tenant_id AND (l.stock_id=s.id OR l.technical_id=?)))").bind(tenant,code,id,id).first();if(conflict)return fail(409,'Codice già associato a un altro articolo di magazzino');await env.DB.batch([env.DB.prepare('UPDATE technical_accessories SET code=?,name=?,category=?,manufacturer=?,glass_min=?,glass_max=?,price=?,status=?,cut_spec=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?').bind(code,name,textv(x.category??item.category,60),textv(x.manufacturer??item.manufacturer,160),min,max,num(x.price??item.price),status,JSON.stringify(cuts),id,tenant),...technicalStockStatements(env.DB,tenant,id)])}catch(e){return fail(409,'Codice duplicato o sincronizzazione magazzino non riuscita')}
  await audit(env,u,'technical.update',id);return json({ok:true});
 }
 if(method==='DELETE'){
  await inventoryReady(env.DB);await env.DB.batch([env.DB.prepare('DELETE FROM vs_technical_stock_links WHERE tenant_id=? AND technical_id=?').bind(tenant,id),env.DB.prepare('DELETE FROM technical_accessories WHERE id=? AND tenant_id=?').bind(id,tenant)]);
  if(env.TECH_FILES)await Promise.all(['dwg','dxf','step','glb'].map(ext=>env.TECH_FILES.delete(`technical/${tenant}/${id}/${ext}`)));
  await audit(env,u,'technical.delete',id);return json({ok:true});
 }
 return fail(405,'Metodo non supportato');
}
if(p==='/api/me')return json({billingSandbox:u.role==='tenant'&&!!(await sandboxTenant(env.DB,u.tenant_id)),id:u.id,email:u.email,role:u.role,staffRole:u.staff_role||null,capabilities:u.capabilities||null,tenantId:u.tenant_id,tenantName:u.tenant_name,planId:u.plan_id,planName:u.plan_name||null,tenantStatus:u.tenant_status,endsAt:u.ends_at,trial:u.plan_id===TRIAL_PLAN?trialInfo(u.ends_at):null,readOnly:u.role==='tenant'&&subscriptionReadOnly(u.tenant_status,u.ends_at,new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}),u.plan_id)});
if(p==='/api/logout'&&method==='POST'){const token=req.headers.get('cookie')?.match(/vs_session=([^;]+)/)?.[1];if(token)await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(token)).run();return json({ok:true},200,{'set-cookie':'vs_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'})}
if(p==='/api/account/password'&&method==='POST'){if(u.role==='superadmin')return fail(403,'Modifica le credenziali SUPER ADMIN dai segreti Cloudflare');const x=await parse(req);if(typeof x.current!=='string'||typeof x.next!=='string'||x.next.length<12||x.next.length>128)return fail(400,'Password nuova di 12–128 caratteri obbligatoria');const row=await env.DB.prepare('SELECT password_salt,password_hash FROM users WHERE id=?').bind(u.id).first();if(!await safeEqual(await passhash(x.current,row.password_salt),row.password_hash))return fail(403,'Password attuale errata');const [salt,hash]=await setPass(x.next);await env.DB.batch([env.DB.prepare('UPDATE users SET password_salt=?,password_hash=? WHERE id=?').bind(salt,hash,u.id),env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').bind(u.id,await sha(req.headers.get('cookie')?.match(/(?:^|;\s*)vs_session=([^;]+)/)?.[1]||''))]);await audit(env,u,'password.changed');return json({ok:true})}
if(p==='/api/signup-requests'&&u.role==='superadmin'&&method==='GET'){await accessReady(env.DB);return json({items:(await env.DB.prepare('SELECT r.*,i.mode,i.requested_plan,i.activated_tenant FROM signup_requests r LEFT JOIN vs_signup_intents i ON i.request_id=r.id ORDER BY r.created_at DESC LIMIT 300').all()).results})}
const signMatch=p.match(/^\/api\/signup-requests\/([\w-]+)$/);if(signMatch&&u.role==='superadmin'&&method==='PATCH'){const x=await parse(req);if(!['pending','reviewed','rejected'].includes(x.status))return fail(400,'Stato non valido');const result=await env.DB.prepare('UPDATE signup_requests SET status=? WHERE id=? AND status<>\'activated\'').bind(x.status,signMatch[1]).run();return result.meta.changes?json({ok:true}):fail(409,'Richiesta non modificabile')}
if(p==='/api/plans'&&method==='GET'){if(u.role!=='superadmin')return fail(403,'Non autorizzato');await ensureCommercialPlans(env.DB);const items=(await env.DB.prepare('SELECT * FROM plans ORDER BY monthly,created_at').all()).results;return json({items:items.map(p=>({...p,commercial:isCommercialPlan(p.id)}))})}
if(p==='/api/plans'&&method==='POST'){if(u.role!=='superadmin')return fail(403,'Non autorizzato');const x=await parse(req),id=x.id||uid();if(!x.name||id===TRIAL_PLAN)return fail(400,'Piano non valido');await env.DB.prepare('INSERT INTO plans(id,name,monthly,yearly,max_projects,enabled,features) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,monthly=excluded.monthly,yearly=excluded.yearly,max_projects=excluded.max_projects,enabled=excluded.enabled,features=excluded.features').bind(id,textv(x.name,120),num(x.monthly),num(x.yearly),isCommercialPlan(id)?0:num(x.max_projects),x.enabled===false?0:1,JSON.stringify(isCommercialPlan(id)?{commercialVersion:2,level:commercialPlans.find(p=>p.id===id).level}:x.features||{})).run();await audit(env,u,'plan.upsert',id);return json({ok:true,id})}
if(p==='/api/tenants'&&method==='GET'){
 if(u.role!=='superadmin')return fail(403,'Non autorizzato');await staffRole(env.DB,{id:'',tenant_id:''});await accessReady(env.DB);await stripeReady(env.DB);
 const {results}=await env.DB.prepare("SELECT t.*,u.email login_email,CASE WHEN bs.tenant_id IS NULL THEN 0 ELSE 1 END billing_sandbox, tr.started_at trial_started_at,tr.ends_at trial_ends_at,tr.converted_at trial_converted_at,tr.requested_plan trial_requested_plan,(SELECT COUNT(*) FROM users a WHERE a.tenant_id=t.id AND a.role='tenant' AND a.active=1) active_users,(SELECT MAX(created_at) FROM audit a WHERE a.tenant_id=t.id AND a.action='tenant.access_revoked') revoked_at FROM tenants t LEFT JOIN users u ON u.tenant_id=t.id AND u.role='tenant' AND NOT EXISTS(SELECT 1 FROM vs_staff s WHERE s.user_id=u.id) LEFT JOIN vs_access_trials tr ON tr.tenant_id=t.id LEFT JOIN vs_stripe_sandbox bs ON bs.tenant_id=t.id ORDER BY t.created_at DESC").all();
 return json({items:results.map(t=>({...t,trial:t.plan_id===TRIAL_PLAN?trialInfo(t.ends_at):null}))})
}
if(p==='/api/tenants'&&method==='POST'){
 if(u.role!=='superadmin')return fail(403,'Non autorizzato');const x=await parse(req);await ensureCommercialPlans(env.DB);await accessReady(env.DB);
 const sandbox=x.sandbox===true;
 if(sandbox&&(x.mode!=='trial'||x.request_id))return fail(400,'La sandbox richiede una nuova vetreria di prova senza richiesta cliente');
 if(sandbox)await stripeReady(env.DB);
 const trial=x.mode==='trial',planId=trial?TRIAL_PLAN:x.plan_id||'essential',requestedPlan=x.plan_id||'essential',email=String(x.email||'').trim().toLowerCase(),name=String(x.name||'').trim(),password=typeof x.password==='string'?x.password:'',requestId=x.request_id||null;
 if(x.mode!==undefined&&!['trial','paid'].includes(x.mode))return fail(400,'Modalità non valida');
 if(!isCommercialPlan(requestedPlan)||!trial&&!(await env.DB.prepare('SELECT enabled FROM plans WHERE id=?').bind(planId).first())?.enabled)return fail(400,'Seleziona un piano commerciale attivo');
 if(!name||name.length>160||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||password.length<12||password.length>128)return fail(400,'Ragione sociale, email valida e password di 12–128 caratteri obbligatorie');
 const day=x.ends_at||null;if(!trial&&day&&!/^\d{4}-\d{2}-\d{2}$/.test(day))return fail(400,'Scadenza non valida');
 if(requestId){const r=await env.DB.prepare("SELECT r.email,r.status,i.mode,i.requested_plan,i.activated_tenant FROM signup_requests r JOIN vs_signup_intents i ON i.request_id=r.id WHERE r.id=?").bind(requestId).first();if(!trial||!r||!['pending','reviewed'].includes(r.status)||r.mode!=='trial'||r.activated_tenant||r.email.toLowerCase()!==email||r.requested_plan!==requestedPlan)return fail(409,'Richiesta di prova non attivabile');}
 // Email remains reserved even after permanent revocation, preserving identity and preventing a second trial.
 if(await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first())return fail(409,'Email già associata a una vetreria, anche archiviata');
 const id=uid(),userId=uid(),[salt,hash]=await setPass(password),window=trial?trialWindow():null,endsAt=trial?window.endsAt:day;
 const statements=[
  env.DB.prepare('INSERT INTO tenants(id,name,email,phone,address,vat,plan_id,status,ends_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,sandbox?'[SANDBOX] '+name:name,email,textv(x.phone,70),textv(x.address,250),textv(x.vat,40),planId,'active',endsAt),
  env.DB.prepare("INSERT INTO users(id,tenant_id,email,password_salt,password_hash,role) VALUES(?,?,?,?,?,'tenant')").bind(userId,id,email,salt,hash)
 ];
 if(sandbox)statements.push(env.DB.prepare('INSERT INTO vs_stripe_sandbox(tenant_id) VALUES(?)').bind(id));
 if(trial){
  statements.push(env.DB.prepare('INSERT INTO vs_access_trials(tenant_id,request_id,requested_plan,started_at,ends_at) VALUES(?,?,?,?,?)').bind(id,requestId,requestedPlan,window.startedAt,window.endsAt));
  if(requestId){statements.push(env.DB.prepare('UPDATE vs_signup_intents SET activated_tenant=? WHERE request_id=? AND activated_tenant IS NULL').bind(id,requestId),env.DB.prepare("UPDATE signup_requests SET status='activated' WHERE id=?").bind(requestId))}
 }
 statements.push(env.DB.prepare('INSERT INTO audit(id,actor_id,tenant_id,action,details) VALUES(?,?,?,?,?)').bind(uid(),u.id,id,trial?'tenant.trial_started':'tenant.create',trial?JSON.stringify(window):''));
 try{await env.DB.batch(statements);return json({ok:true,id,trial:trial?trialInfo(endsAt):null})}catch(e){return fail(409,'Creazione non riuscita: email o richiesta già utilizzata, oppure dati non validi')}
}
const revokeMatch=p.match(/^\/api\/tenants\/([\w-]+)\/revoke-access$/);
if(revokeMatch&&method==='POST'){
 if(u.role!=='superadmin')return fail(403,'Non autorizzato');const id=revokeMatch[1],x=await parse(req);
 if(x.confirm!==id)return fail(400,'Conferma esplicita obbligatoria');await accessReady(env.DB);
 const t=await env.DB.prepare('SELECT id,status FROM tenants WHERE id=?').bind(id).first();if(!t)return fail(404,'Vetreria non trovata');if(t.status==='revoked')return json({ok:true,alreadyRevoked:true});
 // Keep users as historical actors; destroy login credentials and all sessions atomically.
 const result=await env.DB.batch([
  env.DB.prepare("UPDATE tenants SET status='revoked' WHERE id=? AND status<>'revoked'").bind(id),
  env.DB.prepare("INSERT INTO audit(id,actor_id,tenant_id,action,details) SELECT ?,?,?,'tenant.access_revoked','Credenziali e sessioni revocate; storico conservato' WHERE changes()>0").bind(uid(),u.id,id),
  env.DB.prepare("UPDATE users SET active=0,password_salt='',password_hash='' WHERE tenant_id=? AND role='tenant'").bind(id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id=? AND role='tenant')").bind(id)
 ]);return json({ok:true,revokedUsers:result[2].meta.changes,revokedSessions:result[3].meta.changes})
}
const historyMatch=p.match(/^\/api\/tenants\/([\w-]+)\/history$/);
if(historyMatch&&method==='GET'){
 if(u.role!=='superadmin')return fail(403,'Non autorizzato');const id=historyMatch[1];await accessReady(env.DB);
 const company=await env.DB.prepare('SELECT id,name,status,plan_id,ends_at,created_at FROM tenants WHERE id=?').bind(id).first();if(!company)return fail(404,'Vetreria non trovata');
 const available=new Set((await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(t=>t.name)),counts={};
 for(const [key,table] of Object.entries({clients:'clients',projects:'projects',jobs:'vs_jobs',documents:'vs_documents',users:'users',tickets:'tickets',activity:'audit'}))counts[key]=available.has(table)?(await env.DB.prepare('SELECT COUNT(*) n FROM '+table+' WHERE tenant_id=?').bind(id).first()).n:0;
 const trial=await env.DB.prepare('SELECT * FROM vs_access_trials WHERE tenant_id=?').bind(id).first();
 const events=(await env.DB.prepare("SELECT action,created_at,details FROM audit WHERE tenant_id=? AND action LIKE 'tenant.%' ORDER BY created_at DESC LIMIT 100").bind(id).all()).results;
 return json({company,counts,trial,events})
}
const tmatch=p.match(/^\/api\/tenants\/([^/]+)$/);
if(tmatch&&method==='PATCH'){
 if(u.role!=='superadmin')return fail(403,'Non autorizzato');const x=await parse(req),id=tmatch[1],t=await env.DB.prepare('SELECT * FROM tenants WHERE id=?').bind(id).first();if(!t)return fail(404,'Vetreria non trovata');
 if(t.status==='revoked')return fail(409,'Accessi revocati definitivamente: lo storico rimane archiviato');
 const status=x.status??t.status,planId=x.plan_id??t.plan_id,converting=t.plan_id===TRIAL_PLAN&&planId!==TRIAL_PLAN;
 if(!['active','paused','blocked'].includes(status))return fail(400,'Stato non valido');
 if(planId!==t.plan_id){await ensureCommercialPlans(env.DB);if(!isCommercialPlan(planId)||!(await env.DB.prepare('SELECT enabled FROM plans WHERE id=?').bind(planId).first())?.enabled)return fail(400,'Seleziona un piano commerciale attivo')}
 let endsAt=planId===TRIAL_PLAN?t.ends_at:x.ends_at===undefined?(converting?null:t.ends_at):x.ends_at||null;
 if(planId!==TRIAL_PLAN&&x.ends_at!==undefined&&endsAt&&!/^\d{4}-\d{2}-\d{2}$/.test(endsAt))return fail(400,'Scadenza non valida');
 const update=env.DB.prepare("UPDATE tenants SET name=?,status=?,plan_id=?,ends_at=?,phone=?,address=?,vat=? WHERE id=? AND status<>'revoked' AND plan_id IS ?").bind(textv(x.name??t.name,160),status,planId,endsAt,textv(x.phone??t.phone,70),textv(x.address??t.address,250),textv(x.vat??t.vat,40),id,t.plan_id);
 const statements=[update];
 if(converting){await accessReady(env.DB);statements.push(env.DB.prepare('UPDATE vs_access_trials SET converted_at=?,converted_plan=? WHERE tenant_id=? AND converted_at IS NULL AND changes()>0').bind(iso(),planId,id));}
 const result=await env.DB.batch(statements);if(!result[0].meta.changes)return fail(409,'Vetreria modificata nel frattempo');
 await env.DB.prepare('INSERT INTO audit(id,actor_id,tenant_id,action,details) VALUES(?,?,?,?,?)').bind(uid(),u.id,id,converting?'tenant.trial_converted':'tenant.update',converting?planId:'').run();return json({ok:true})
}
if(p==='/api/tenant/profile'&&method==='PATCH'){if(u.role!=='tenant')return fail(403,'Non autorizzato');const x=await parse(req);await env.DB.prepare('UPDATE tenants SET name=?,vat=?,phone=?,address=? WHERE id=?').bind(textv(x.name,160),textv(x.vat,40),textv(x.phone,70),textv(x.address,250),u.tenant_id).run();return json({ok:true})}
// Preferenze e identità aziendale; ogni operazione è vincolata al tenant autenticato.
if(p==='/api/tenant/preferences'&&u.role==='tenant'){
 if(method==='GET'){
  const x=await env.DB.prepare('SELECT data FROM tenant_preferences WHERE tenant_id=?').bind(u.tenant_id).first();
  return json({data:x?JSON.parse(x.data):{}});
 }
 if(method==='PATCH'){
  const x=await parse(req); const accepted=['name','vat','phone','address','email','website','instagram','facebook','linkedin','city','zip','province','pec','sdi','logo','color','logoPanel','logoQuote','buttonColor','sidebarColor'];
  const old=await env.DB.prepare('SELECT data FROM tenant_preferences WHERE tenant_id=?').bind(u.tenant_id).first();
  let data=old?JSON.parse(old.data):{};
  for(const k of accepted)if(Object.hasOwn(x,k)){
   if(['logo','logoPanel','logoQuote'].includes(k)){
    const v=String(x[k]||'');
    if(v.length>180000||v&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v))return fail(400,'Logo non valido. Usa PNG, JPEG o WebP inferiori a circa 130 KB.');
    data[k]=v;
   }else if(['color','buttonColor','sidebarColor'].includes(k)){
    if(!/^#[0-9a-fA-F]{6}$/.test(String(x[k])))return fail(400,'Colore non valido');
    data[k]=x[k];
   }else data[k]=textv(x[k],k==='address'?400:180);
  }
  await env.DB.prepare(`INSERT INTO tenant_preferences(tenant_id,data) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET data=excluded.data,updated_at=CURRENT_TIMESTAMP`).bind(u.tenant_id,JSON.stringify(data)).run();
  if(Object.hasOwn(x,'name'))await env.DB.prepare('UPDATE tenants SET name=? WHERE id=?').bind(textv(x.name,160),u.tenant_id).run();
  await audit(env,u,'tenant.preferences');return json({ok:true,data});
 }
}
// Ricerca o creazione cliente: il nome libero viene sempre trasformato in un cliente reale.
if(p==='/api/clients/resolve'&&method==='POST'&&u.role==='tenant'){
 const x=await parse(req);const name=String(x.name||'').trim(),email=String(x.email||'').trim().toLowerCase(),phone=String(x.phone||'').replace(/[^0-9+]/g,'');
 if(x.id){const item=await env.DB.prepare('SELECT * FROM clients WHERE id=? AND tenant_id=?').bind(String(x.id),u.tenant_id).first();return item?json({ok:true,item}):fail(404,'Cliente non trovato')}
 if(name.length<2||name.length>160)return fail(400,'Inserisci un nome cliente valido (2–160 caratteri)');
 const rows=(await env.DB.prepare('SELECT * FROM clients WHERE tenant_id=? AND lower(trim(name))=lower(?) LIMIT 30').bind(u.tenant_id,name).all()).results;
 const normalizePhone=v=>String(v||'').replace(/[^0-9+]/g,'');
 let found=email?rows.find(c=>String(c.email||'').trim().toLowerCase()===email):null;
 if(!found&&phone)found=rows.find(c=>normalizePhone(c.phone)===phone);
 if(!found&&rows.length===1&&!email&&!phone)found=rows[0];
 if(found)return json({ok:true,item:found});
 if(rows.length&&!email&&!phone)return fail(409,'Esistono clienti con questo nome: seleziona quello corretto oppure inserisci telefono o email per distinguere un nuovo cliente.');
 if(rows.length&&(email||phone)&&rows.some(c=>(email&&String(c.email||'').toLowerCase()===email)||(phone&&normalizePhone(c.phone)===phone)))return fail(409,'Contatto già registrato: seleziona la scheda cliente.');
 const id=uid();await env.DB.prepare('INSERT INTO clients(id,tenant_id,name,email,phone,address,notes) VALUES(?,?,?,?,?,?,?)').bind(id,u.tenant_id,name,textv(email,200),textv(phone,80),textv(x.address,400),'').run();await audit(env,u,'client.create',id);
 const item=await env.DB.prepare('SELECT * FROM clients WHERE id=? AND tenant_id=?').bind(id,u.tenant_id).first();return json({ok:true,item});
}
// Vista client-centric: preventivi e progetti associati allo stesso cliente.
const cdetail=p.match(/^\/api\/clients\/([\w-]+)\/records$/);
if(cdetail&&method==='GET'&&u.role==='tenant'){
 const id=cdetail[1]; const c=await env.DB.prepare('SELECT * FROM clients WHERE id=? AND tenant_id=?').bind(id,u.tenant_id).first();
 if(!c)return fail(404,'Cliente non trovato');
 const projects=(await env.DB.prepare('SELECT id,title,status,model,quote,revision,created_at,updated_at FROM projects WHERE tenant_id=? AND client_id=? ORDER BY updated_at DESC').bind(u.tenant_id,id).all()).results;
 return json({client:c,projects:projects.filter(p=>projectAllowed(u.capabilities,p.model))});
}
if(p==='/api/admin/stats'){if(u.role!=='superadmin')return fail(403,'Non autorizzato');await stripeReady(env.DB);const [a,b,c]=await Promise.all([env.DB.prepare('SELECT COUNT(*) n FROM tenants t WHERE NOT EXISTS(SELECT 1 FROM vs_stripe_sandbox b WHERE b.tenant_id=t.id)').first(),env.DB.prepare("SELECT COUNT(*) n FROM tenants t WHERE status='active' AND NOT EXISTS(SELECT 1 FROM vs_stripe_sandbox b WHERE b.tenant_id=t.id)").first(),env.DB.prepare("SELECT COUNT(*) n FROM tickets t WHERE status!='risolto' AND NOT EXISTS(SELECT 1 FROM vs_stripe_sandbox b WHERE b.tenant_id=t.tenant_id)").first()]);return json({companies:a.n,active:b.n,openTickets:c.n})}
const specs={clients:{fields:['name','email','phone','address','notes'],required:'name'},projects:{fields:['title','client_id','status','model','quote'],required:'title'},catalogue:{fields:['kind','name','unit','cost','price','metadata'],required:'name'},tickets:{fields:['subject','body','priority','status','project_id'],required:'subject'}};
const m=p.match(/^\/api\/(clients|projects|catalogue|tickets)(?:\/([\w-]+))?$/);if(m){const table=m[1],id=m[2],spec=specs[table];if(table!=='tickets'&&u.role!=='tenant'&&table!=='catalogue')return fail(403,'Non autorizzato');if(u.role==='superadmin'&&table==='catalogue'&&!id){if(method==='GET')return json({items:(await env.DB.prepare('SELECT * FROM catalogue WHERE tenant_id IS NULL ORDER BY kind,name').all()).results});}
if(u.role==='superadmin'&&table==='tickets'){if(method==='GET')return json({items:(await env.DB.prepare('SELECT k.*,t.name tenant_name FROM tickets k JOIN tenants t ON k.tenant_id=t.id ORDER BY k.created_at DESC').all()).results})}
if(method==='GET'){if(u.role!=='tenant')return fail(403,'Non autorizzato');if(id){const row=await env.DB.prepare(`SELECT * FROM ${table} WHERE id=? AND ${table==='catalogue'?'(tenant_id=? OR tenant_id IS NULL)':'tenant_id=?'}`).bind(id,u.tenant_id).first();if(table==='projects'&&row&&!projectAllowed(u.capabilities,row.model))return fail(403,'Progettazione non inclusa nel piano attivo');return row?json({item:row}):fail(404,'Non trovato')}const sql=table==='catalogue'?'SELECT * FROM catalogue WHERE tenant_id=? OR tenant_id IS NULL ORDER BY kind,name':`SELECT * FROM ${table} WHERE tenant_id=?${table==='projects'&&u.capabilities?.version===2&&!u.capabilities.designer?" AND CASE WHEN json_valid(model) THEN json_extract(model,'$.type') END='glass_quote'":''} ORDER BY created_at DESC LIMIT 500`;return json({items:(await env.DB.prepare(sql).bind(u.tenant_id).all()).results})}
if(method==='POST'){if(u.role!=='tenant'&&!(u.role==='superadmin'&&table==='catalogue'))return fail(403,'Non autorizzato');const x=await parse(req);if(table==='projects'&&!projectAllowed(u.capabilities,x.model))return fail(403,'Progettazione non inclusa nel piano attivo');if(table==='projects'&&x.model?.type==='glass_quote'&&!['bozza','preventivo'].includes(x.status||'bozza'))return fail(400,'L’accettazione avviene dall’archivio preventivi');if(!x[spec.required])return fail(400,'Campo obbligatorio mancante');if(table==='projects'&&x.client_id){const owner=await env.DB.prepare('SELECT id FROM clients WHERE id=? AND tenant_id=?').bind(x.client_id,u.tenant_id).first();if(!owner)return fail(400,'Cliente non appartenente alla vetreria')}const newId=uid();let keys=spec.fields,vals=keys.map(k=>x[k]===undefined?null:(k==='model'||k==='quote'||k==='metadata'?JSON.stringify(x[k]):k==='cost'||k==='price'?num(x[k]):textv(x[k])));let sql=`INSERT INTO ${table} (id,tenant_id,${keys.join(',')}) VALUES (?, ?,${keys.map(()=>'?').join(',')})`;await env.DB.prepare(sql).bind(newId,u.role==='superadmin'?null:u.tenant_id,...vals).run();await audit(env,u,table+'.create',newId);return json({ok:true,id:newId,...(table==='projects'?{revision:1}:{})})}
if(method==='PATCH'&&id){if(u.role==='superadmin'&&table==='tickets'){const x=await parse(req);await env.DB.prepare('UPDATE tickets SET status=?,priority=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(x.status||'aperto',x.priority||'normale',id).run();return json({ok:true})}if(u.role!=='tenant')return fail(403,'Non autorizzato');const old=await env.DB.prepare(`SELECT * FROM ${table} WHERE id=? AND tenant_id=?`).bind(id,u.tenant_id).first();if(!old)return fail(404,'Non trovato');const x=await parse(req);if(table==='projects'&&(!projectAllowed(u.capabilities,old.model)||x.model!==undefined&&!projectAllowed(u.capabilities,x.model)))return fail(403,'Progettazione non inclusa nel piano attivo');if(table==='projects'&&x.client_id){const owner=await env.DB.prepare('SELECT id FROM clients WHERE id=? AND tenant_id=?').bind(x.client_id,u.tenant_id).first();if(!owner)return fail(400,'Cliente non appartenente alla vetreria')}let projectGuard='';if(table==='projects'){
 await ensureOfferBusiness(env.DB);
 if(x.expected_revision!==undefined&&(!Number.isInteger(x.expected_revision)||x.expected_revision!==old.revision))return fail(409,'Revisione non aggiornata: riapri il preventivo prima di salvare');
 let priorType;try{priorType=JSON.parse(old.model||'{}').type}catch{}
 if(x.model!==undefined&&((priorType==='glass_quote')!==(x.model?.type==='glass_quote')))return fail(400,'Tipo di documento non modificabile');
 if(priorType==='glass_quote'&&x.status!==undefined&&!['bozza','preventivo'].includes(x.status))return fail(400,'L’accettazione avviene dall’archivio preventivi');
 const exists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_jobs'").first();
 if(exists){projectGuard=" AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=projects.tenant_id AND (j.quote_id=projects.id OR (j.project_id=projects.id AND j.status IN ('pronta','montaggio','completata','annullata'))))";if(x.client_id!==undefined&&x.client_id!==old.client_id)projectGuard+=" AND NOT EXISTS(SELECT 1 FROM vs_jobs j WHERE j.tenant_id=projects.tenant_id AND j.project_id=projects.id)";const linked=(await env.DB.prepare('SELECT quote_id,project_id,status,client_id FROM vs_jobs WHERE tenant_id=? AND (quote_id=? OR project_id=?)').bind(u.tenant_id,id,id).all()).results;
 if(linked.some(j=>j.quote_id===id))return fail(409,'Preventivo già accettato: crea un nuovo preventivo per le variazioni');
 if(linked.some(j=>x.client_id!==undefined&&x.client_id!==j.client_id))return fail(409,'Non puoi cambiare cliente a un progetto collegato a una commessa');
 if(linked.some(j=>['pronta','montaggio','completata','annullata'].includes(j.status)))return fail(409,'Progetto in stato protetto: riporta prima la commessa in progettazione');
 }
 }
 const fields=spec.fields;let values=fields.map(k=>x[k]===undefined?old[k]:(k==='model'||k==='quote'||k==='metadata'?JSON.stringify(x[k]):k==='cost'||k==='price'?num(x[k]):textv(x[k])));let suffix=table==='projects'?', revision=revision+1,updated_at=CURRENT_TIMESTAMP':table==='tickets'?',updated_at=CURRENT_TIMESTAMP':'';const condition=table==='projects'?' AND revision=?'+projectGuard:'';const keys=[id,u.tenant_id,...(table==='projects'?[old.revision]:[])];const update=env.DB.prepare(`UPDATE ${table} SET ${fields.map(k=>k+'=?').join(',')}${suffix} WHERE id=? AND tenant_id=?${condition}${table==='projects'?' RETURNING revision':''}`).bind(...values,...keys);let revision;
if(table==='projects'){
 const snapshot=env.DB.prepare('INSERT INTO project_revisions(id,project_id,tenant_id,revision,model,quote) SELECT ?,id,tenant_id,revision,model,quote FROM projects WHERE id=? AND tenant_id=?'+condition).bind(uid(),...keys);
 const [,saved]=await env.DB.batch([snapshot,update]);
 revision=saved.results[0]?.revision;
 if(!revision)return fail(409,'Progetto modificato o protetto nel frattempo: ricarica prima di salvare');
}else await update.run();
await audit(env,u,table+'.update',id);return json({ok:true,...(table==='projects'?{revision}:{})})}
if(method==='DELETE'&&id){if(u.role!=='tenant')return fail(403,'Non autorizzato');if(table==='projects'&&u.capabilities?.version===2&&!u.capabilities.designer){const row=await env.DB.prepare('SELECT model FROM projects WHERE tenant_id=? AND id=?').bind(u.tenant_id,id).first();if(!row||!projectAllowed(u.capabilities,row.model))return fail(403,'Progettazione non inclusa nel piano attivo')}if(table==='clients'){const linked=await env.DB.prepare('SELECT COUNT(*) AS n FROM projects WHERE tenant_id=? AND client_id=?').bind(u.tenant_id,id).first();if(linked.n)return fail(409,'Questo cliente ha progetti o preventivi: non può essere eliminato.');}if(['clients','projects'].includes(table)){
 const groupExists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_offer_groups'").first();if(groupExists){const sql=table==='clients'?'SELECT COUNT(*) n FROM vs_offer_groups WHERE tenant_id=? AND client_id=?':'SELECT COUNT(*) n FROM vs_offer_group_items WHERE tenant_id=? AND project_id=?';if((await env.DB.prepare(sql).bind(u.tenant_id,id).first()).n)return fail(409,'Record collegato a preventivo cumulativo');}
 const offersExist=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_offers'").first();if(offersExist){const linked=await env.DB.prepare('SELECT COUNT(*) n FROM vs_offers WHERE tenant_id=? AND '+(table==='clients'?'client_id':'quote_id')+'=?').bind(u.tenant_id,id).first();if(linked.n)return fail(409,'Record collegato a offerte digitali: conserva lo storico');}
 const crmExists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_crm_deals'").first();
 if(crmExists){const sql=table==='clients'?"SELECT (SELECT COUNT(*) FROM vs_crm_deals WHERE tenant_id=? AND client_id=?)+(SELECT COUNT(*) FROM vs_crm_tasks WHERE tenant_id=? AND client_id=?)+(SELECT COUNT(*) FROM vs_crm_contacts WHERE tenant_id=? AND client_id=?)+(SELECT COUNT(*) FROM vs_crm_profiles WHERE tenant_id=? AND client_id=?) n":"SELECT COUNT(*) n FROM vs_crm_deals WHERE tenant_id=? AND quote_id=?";const args=table==='clients'?[u.tenant_id,id,u.tenant_id,id,u.tenant_id,id,u.tenant_id,id]:[u.tenant_id,id];if((await env.DB.prepare(sql).bind(...args).first()).n)return fail(409,'Record collegato al CRM: archivia invece di eliminare');}
 
 const exists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vs_jobs'").first();
 if(exists){const linked=await env.DB.prepare(table==='clients'?'SELECT COUNT(*) n FROM vs_jobs WHERE tenant_id=? AND client_id=?':'SELECT COUNT(*) n FROM vs_jobs WHERE tenant_id=? AND (quote_id=? OR project_id=?)').bind(...(table==='clients'?[u.tenant_id,id]:[u.tenant_id,id,id])).first();if(linked.n)return fail(409,'Record collegato a una commessa: non può essere eliminato');}
 }
 await env.DB.prepare(`DELETE FROM ${table} WHERE id=? AND tenant_id=?`).bind(id,u.tenant_id).run();await audit(env,u,table+'.delete',id);return json({ok:true})}
}
const msg=p.match(/^\/api\/tickets\/([\w-]+)\/messages$/);if(msg){const ticket=await env.DB.prepare('SELECT * FROM tickets WHERE id=?').bind(msg[1]).first();if(!ticket||u.role==='tenant'&&ticket.tenant_id!==u.tenant_id)return fail(404,'Ticket non trovato');if(method==='GET')return json({items:(await env.DB.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY created_at').bind(ticket.id).all()).results});if(method==='POST'){const x=await parse(req);if(!x.message)return fail(400,'Scrivi un messaggio');await env.DB.prepare('INSERT INTO ticket_messages(id,ticket_id,tenant_id,sender,message) VALUES(?,?,?,?,?)').bind(uid(),ticket.id,ticket.tenant_id,u.role,textv(x.message,10000)).run();return json({ok:true})}}
if(p.startsWith('/api/backup/')&&u.role==='tenant'){
 if(u.staff_role!=='titolare')return fail(403,'Solo il titolare può gestire i backup');
 if(p==='/api/backup/files'&&method==='GET')return json(await backupFiles(env.DB,env.TECH_FILES,u.tenant_id));
 if(p==='/api/backup/inspect'&&method==='POST'){try{return json(inspectBackup(await parse(req),u.tenant_id))}catch(e){return fail(400,e.message)}}
 const match=p.match(/^\/api\/backup\/files\/([\w-]+)\/(dwg|dxf|step|glb)$/);
 if(match&&method==='GET'){
  if(!env.TECH_FILES)return fail(503,'Archivio R2 non collegato');
  const item=await env.DB.prepare('SELECT id FROM technical_accessories WHERE tenant_id=? AND id=?').bind(u.tenant_id,match[1]).first();if(!item)return fail(404,'File non trovato');
  const obj=await env.TECH_FILES.get(technicalKey(u.tenant_id,item.id,match[2]));if(!obj)return fail(404,'File non trovato');
  return new Response(obj.body,{headers:{'content-type':'application/octet-stream','cache-control':'no-store','content-disposition':'attachment; filename="'+item.id+'.'+match[2]+'"'}});
 }
 return fail(404,'Operazione sconosciuta');
}
if(p==='/api/export'&&u.role==='tenant'){
 if(u.staff_role!=='titolare')return fail(403,'Solo il titolare può esportare i dati');
 const tables=['clients','projects','project_revisions','catalogue','tickets','ticket_messages','tenant_preferences','vs_production_profiles','technical_accessories','vs_jobs','vs_job_operations','vs_production_plans','vs_production_exports','vs_production_assignments','vs_agenda','vs_job_costs','vs_suppliers','vs_stock','vs_stock_sale_prices','vs_stock_suppliers','vs_technical_stock_links','vs_stock_moves','vs_stock_cuts','vs_purchase_orders','vs_purchase_lines','vs_purchase_receipts','vs_material_requests','vs_documents','vs_receipts','vs_job_payments','vs_payment_allocations','vs_supplier_bills','vs_supplier_payments','vs_client_tax','vs_fiscal_profiles','vs_fiscal_xml','vs_fiscal_events','vs_crm_profiles','vs_crm_contacts','vs_crm_deals','vs_crm_tasks','vs_offers','vs_offer_groups','vs_offer_group_items','vs_document_jobs','audit'];
 const available=new Set((await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(r=>r.name));
 const selected=tables.filter(t=>available.has(t));
 const results=await env.DB.batch(selected.map(t=>env.DB.prepare(t==='vs_offer_groups'?"SELECT id,tenant_id,client_id,title,snapshot,expires_on,status,created_at,responded_name,responded_at FROM vs_offer_groups WHERE tenant_id=?":t==='vs_offers'?"SELECT id,tenant_id,quote_id,client_id,revision,public_snapshot,expires_on,deposit_cents,terms,status,created_by,created_at,responded_at,responded_name,job_id,decline_reason FROM vs_offers WHERE tenant_id=?":'SELECT * FROM '+t+' WHERE tenant_id=?').bind(u.tenant_id)));
 const data=Object.fromEntries(selected.map((t,i)=>[t,results[i].results]));
 const company=await env.DB.prepare('SELECT * FROM tenants WHERE id=?').bind(u.tenant_id).first();
 const staff=available.has('vs_staff')?(await env.DB.prepare('SELECT s.user_id,s.name,s.role,u.email,u.active FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=?').bind(u.tenant_id).all()).results:[];
 await audit(env,u,'backup.export');
 return json({format:'vetrostudio-data',version:2,exportedAt:iso(),tenantId:u.tenant_id,company,staff,data,missingTables:tables.filter(t=>!available.has(t)),limitations:['R2 binary files excluded','Passwords and sessions excluded','Not an automatic restore package']});
}
return fail(404,'Endpoint sconosciuto')}
export default {async fetch(req,env){try{if(new URL(req.url).pathname.startsWith('/api/'))return await handle(req,env);return env.ASSETS.fetch(req)}catch(err){console.error(err);return fail(500,'Errore server. Controlla i log di Cloudflare.')}}};
