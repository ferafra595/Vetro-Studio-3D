// Public commercial intake. No access creation, payment, or email is triggered here.
import {accessReady} from './access-lifecycle.js';
import {commercialPlans,isCommercialPlan} from './entitlements.js';

const schema=[
 "CREATE TABLE IF NOT EXISTS vs_signup_details(request_id TEXT PRIMARY KEY,intent TEXT NOT NULL CHECK(intent IN ('trial','paid','demo')),source TEXT NOT NULL CHECK(source IN ('web','app')),billing_interval TEXT CHECK(billing_interval IN ('month','year')),FOREIGN KEY(request_id) REFERENCES signup_requests(id))",
 "CREATE TABLE IF NOT EXISTS vs_signup_rate(bucket TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires_at INTEGER NOT NULL)",
 "CREATE INDEX IF NOT EXISTS vs_signup_rate_expiry ON vs_signup_rate(expires_at)",
 "CREATE INDEX IF NOT EXISTS vs_signup_email_status ON signup_requests(lower(email),status)"
];
const ready=new WeakMap();
const DEMO_PREFIX='[SITO WEB] DEMO COMMERCIALE (solo contatto, non attivare)';
const WEB_PREFIX='[SITO WEB] ';
const effectiveIntent="COALESCE(d.intent,CASE WHEN i.mode='paid' AND instr(r.note,'[SITO WEB] DEMO COMMERCIALE (solo contatto, non attivare)')>0 THEN 'demo' ELSE i.mode END)";
export async function commercialReady(db){
 if(!ready.has(db))ready.set(db,(async()=>{await accessReady(db);await db.batch(schema.map(s=>db.prepare(s)))})().catch(e=>{ready.delete(db);throw e}));
 await ready.get(db);
}
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});
const fail=(status,error)=>json({error},status);
const accepted=()=>json({ok:true,message:'Richiesta ricevuta; se necessario il gestore ti contatterà.'});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const MAX_BYTES=6000;

// Limit memory even if Content-Length is absent or misleading.
async function readBody(req){
 const declared=req.headers.get('content-length');
 if(declared&&Number(declared)>MAX_BYTES)return {tooLarge:true};
 if(!req.body)return {};
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,raw='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();return {tooLarge:true}}raw+=decoder.decode(value,{stream:true})}
  raw+=decoder.decode();return {value:JSON.parse(raw)}
 }catch{return {}}
 finally{reader.releaseLock()}
}
function intakeFields(x){
 if(!x||typeof x!=='object'||Array.isArray(x))return null;
 const fields=['company','email','phone','vat','note','mode','plan_id','website','source','billing_interval'];
 if(fields.some(k=>x[k]!=null&&typeof x[k]!=='string'))return null;
 const company=(x.company||'').trim(),email=(x.email||'').trim().toLowerCase(),note=(x.note||'').trim();
 const requested=x.mode??'paid',planId=x.plan_id??'essential';
 if(!company||company.length>160||email.length>200||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['trial','paid','demo'].includes(requested)||!isCommercialPlan(planId)||(x.website||'').trim())return null;
 // Compatibility with the already deployed marketing proxy: it encodes demo as
 // paid with a reserved prefix. Explicit mode=demo is supported going forward.
 const intent=requested==='paid'&&note.startsWith(DEMO_PREFIX)?'demo':requested;
 const source=x.source==='web'||note.startsWith(WEB_PREFIX)?'web':'app';
 const billing=x.billing_interval??(source==='web'?(note.includes('Periodicità indicativa: annuale ·')?'year':note.includes('Periodicità indicativa: mensile ·')?'month':null):null);
 if(billing!==null&&!['month','year'].includes(billing))return null;
 const description=intent==='demo'?'Richiesta dimostrazione':intent==='trial'?'Prova Enterprise 14 giorni':'Richiesta abbonamento';
 return {company,email,phone:(x.phone||'').trim().slice(0,80),vat:(x.vat||'').trim().slice(0,60),intent,source,billing,planId,note:`${description} · Piano richiesto: ${commercialPlans.find(p=>p.id===planId).name} · ${note}`.slice(0,500)};
}
async function allowRate(db,req,email,now=Date.now()){
 const unix=Math.floor(now/1000),ip=req.headers.get('cf-connecting-ip')||'';
 // Email and IP are hashed; never store raw IPs. The site proxy can share an
 // egress IP, so its limit is deliberately less restrictive than the email limit.
 const scopes=[{key:'global',window:600,limit:300},{key:'email:'+await hash('signup-email:'+email),window:3600,limit:8}];
 if(ip&&ip.length<=64&&/^[0-9a-fA-F:.]+$/.test(ip))scopes.push({key:'ip:'+await hash('signup-ip:'+ip),window:600,limit:60});
 const commands=scopes.map(({key,window,limit})=>{
  const slot=Math.floor(unix/window),bucket=key+':'+slot;
  return db.prepare("INSERT INTO vs_signup_rate(bucket,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?").bind(bucket,(slot+1)*window,limit);
 });
 commands.push(db.prepare('DELETE FROM vs_signup_rate WHERE expires_at<=?').bind(unix));
 const outcome=await db.batch(commands);
 return outcome.slice(0,scopes.length).every(x=>x.meta.changes>0);
}
export async function receiveSignup(req,env){
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return fail(403,'Origine non autorizzata');
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return fail(415,'Formato richiesta non valido');
 const input=await readBody(req);
 if(input.tooLarge)return fail(413,'Richiesta troppo grande');
 const x=intakeFields(input.value);if(!x)return fail(400,'Controlla ragione sociale, email, piano e tipologia della richiesta');
 const db=env.DB;await commercialReady(db);
 if(!await allowRate(db,req,x.email))return json({error:'Troppe richieste. Riprova più tardi.'},429,{'retry-after':'3600'});
 const id=crypto.randomUUID();
 // One open request per normalized email and intent. Atomic guarded INSERT,
 // followed by dependent rows in the same D1 transaction. Duplicate replies are
 // deliberately indistinguishable and never overwrite data from another sender.
 await db.batch([
  db.prepare("INSERT INTO signup_requests(id,company,email,vat,phone,note) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM signup_requests r LEFT JOIN vs_signup_intents i ON i.request_id=r.id LEFT JOIN vs_signup_details d ON d.request_id=r.id WHERE lower(r.email)=? AND r.status IN ('pending','reviewed') AND "+effectiveIntent+"=?) AND (?<>'trial' OR NOT EXISTS(SELECT 1 FROM users WHERE lower(email)=?))").bind(id,x.company,x.email,x.vat,x.phone,x.note,x.email,x.intent,x.intent,x.email),
  db.prepare('INSERT INTO vs_signup_intents(request_id,mode,requested_plan) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM signup_requests WHERE id=?)').bind(id,x.intent==='demo'?'paid':x.intent,x.planId,id),
  db.prepare('INSERT INTO vs_signup_details(request_id,intent,source,billing_interval) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM signup_requests WHERE id=?)').bind(id,x.intent,x.source,x.billing,id)
 ]);
 return accepted();
}
export async function listSignup(db){
 await commercialReady(db);
 return (await db.prepare("SELECT r.*,"+effectiveIntent+" mode,i.requested_plan,i.activated_tenant,COALESCE(d.source,CASE WHEN instr(r.note,'[SITO WEB] ')>0 THEN 'web' ELSE 'app' END) source,COALESCE(d.billing_interval,CASE WHEN instr(r.note,'Periodicità indicativa: annuale ·')>0 THEN 'year' WHEN instr(r.note,'Periodicità indicativa: mensile ·')>0 THEN 'month' END) billing_interval FROM signup_requests r LEFT JOIN vs_signup_intents i ON i.request_id=r.id LEFT JOIN vs_signup_details d ON d.request_id=r.id ORDER BY r.created_at DESC,r.rowid DESC LIMIT 300").all()).results;
}
export async function changeSignupState(db,id,status,actor){
 if(!['pending','reviewed','rejected','closed'].includes(status))return fail(400,'Stato non valido');
 await commercialReady(db);
 const result=await db.batch([
  db.prepare("UPDATE signup_requests SET status=? WHERE id=? AND status IN ('pending','reviewed') AND status<>?").bind(status,id,status),
  db.prepare("INSERT INTO audit(id,actor_id,tenant_id,action,details) SELECT ?,?,NULL,'signup.status_changed',? WHERE changes()>0").bind(crypto.randomUUID(),actor,JSON.stringify({requestId:id,status}))
 ]);
 return result[0].meta.changes?json({ok:true}):fail(409,'Richiesta già chiusa, attivata o non modificabile');
}
