// Deny-by-default employee API permissions. Existing tenant accounts remain owners.
export const roles=['commerciale','tecnico','produzione','magazzino','amministrazione'];
const read=m=>m==='GET'||m==='HEAD';
export function allowed(role,path,method){
 if(role==='titolare')return true;
 if(!roles.includes(role))return false;
 if(['/api/me','/api/logout','/api/account/password'].includes(path))return true;
 if(path==='/api/tenant/preferences'&&read(method))return true;
 if(path==='/api/production-profiles'&&role==='tecnico'&&method==='GET')return true;
 const p=path.replace(/^\/api\//,'');
 if(['commerciale','tecnico','produzione'].includes(role)&&(p==='business/production'||/^business\/production\/[\w-]+\/technical$/.test(p))&&read(method))return true;
 if(['commerciale','tecnico','produzione'].includes(role)&&(/^business\/production\/[\w-]+\/archive(?:\/[\w-]+)?$/.test(p)&&read(method)||/^business\/production\/[\w-]+\/archive$/.test(p)&&method==='POST'))return true;
 if(['commerciale','tecnico','produzione'].includes(role)&&/^business\/production\/[\w-]+\/package$/.test(p)&&method==='POST')return true;
 if(['commerciale','tecnico'].includes(role)&&/^business\/production\/[\w-]+\/approve$/.test(p)&&method==='POST')return true;
 if(['commerciale','produzione'].includes(role)&&/^business\/production\/[\w-]+\/operations$/.test(p)&&method==='PATCH')return true;
 if(role==='commerciale'&&/^business\/production\/[\w-]+\/assign$/.test(p)&&method==='PATCH')return true;
 if(['commerciale','produzione'].includes(role)&&/^business\/production\/[\w-]+\/dispatch$/.test(p)&&method==='POST')return true;
 if(role==='commerciale'&&(/^business\/stock\/materials\/[\w-]+(?:\/consume)?$/.test(p)&&['GET','POST'].includes(method)||p==='business/purchases/requests'&&read(method)))return true;
 if(['commerciale','tecnico'].includes(role)&&p==='business/stock/quote-catalogue'&&read(method))return true;
 if(role==='commerciale')return /^business\/offers(?:\/|$)/.test(p)&&['GET','POST'].includes(method)||/^business\/crm\//.test(p)&&['GET','POST','PATCH'].includes(method)||/^(clients|projects|catalogue)(\/|$)/.test(p)&&method!=='DELETE'&&(!p.startsWith('catalogue')||read(method))||/^business\/(jobs|agenda)(\/|$)/.test(p)||/^business\/operations(?:\/[\w-]+)?$/.test(p)&&['GET','POST','PATCH'].includes(method)||p==='business/costs'&&method==='POST';
 if(role==='tecnico')return /^(projects|technical-accessories|catalogue)(\/|$)/.test(p)&&method!=='DELETE'&&(!p.startsWith('catalogue')||read(method))||p==='clients'&&read(method)||/^business\/(operations|agenda)(\/|$)/.test(p)&&read(method);
 if(role==='produzione')return /^business\/operations(?:\/[\w-]+)?$/.test(p)&&['GET','PATCH'].includes(method)||p==='business/agenda'&&read(method);
 if(role==='magazzino')return /^business\/(stock|suppliers|purchases)(\/|$)/.test(p)||p==='business/jobs'&&read(method)||p==='projects'&&read(method);
 if(role==='amministrazione')return /^business\/(documents|receipts|job-payments|supplier-bills|supplier-payments|client-tax|fiscal-profile|analytics)(\/|$)/.test(p)||/^business\/(jobs|suppliers|purchases)(\/|$)/.test(p)&&read(method)||p==='clients'&&read(method)||p==='projects'&&read(method);
 return false;
}
const schema=["CREATE TABLE IF NOT EXISTS vs_staff(user_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('commerciale','tecnico','produzione','magazzino','amministrazione')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)","CREATE INDEX IF NOT EXISTS vs_staff_tenant ON vs_staff(tenant_id)"];
const ready=new WeakMap();
export async function staffReady(db){if(!ready.has(db))ready.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
export async function staffRole(db,u){await staffReady(db);const r=await db.prepare('SELECT role FROM vs_staff WHERE user_id=? AND tenant_id=?').bind(u.id,u.tenant_id).first();return r?.role||'titolare'}
export async function staffAPI(req,env,u,helpers){
 const {json,fail,uid,setPass,audit,parse}=helpers,db=env.DB,t=u.tenant_id,p=new URL(req.url).pathname,m=req.method;
 if(u.staff_role!=='titolare')return fail(403,'Solo il titolare può gestire gli utenti');
 const q=(s,...a)=>db.prepare(s).bind(...a);
 if(p==='/api/business/staff'&&m==='GET')return json({items:(await q('SELECT s.user_id id,s.name,s.role,u.email,u.active,s.created_at FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=? ORDER BY s.name',t).all()).results});
 if(p==='/api/business/activity'&&m==='GET')return json({items:(await q('SELECT a.id,a.action,a.details,a.created_at,u.email FROM audit a LEFT JOIN users u ON u.id=a.actor_id WHERE a.tenant_id=? ORDER BY a.created_at DESC LIMIT 300',t).all()).results});
 const x=await parse(req);
 if(p==='/api/business/staff'&&m==='POST'){
 const email=String(x.email||'').trim().toLowerCase(),name=String(x.name||'').trim().slice(0,160),password=String(x.password||'');
 if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||password.length<12||password.length>128||!roles.includes(x.role))return fail(400,'Nome, email, ruolo e password di almeno 12 caratteri obbligatori');
 const key=uid(),[salt,hash]=await setPass(password);try{await db.batch([q("INSERT INTO users(id,tenant_id,email,password_salt,password_hash,role,active) VALUES(?,?,?,?,?,'tenant',1)",key,t,email,salt,hash),q('INSERT INTO vs_staff(user_id,tenant_id,name,role) VALUES(?,?,?,?)',key,t,name,x.role)])}catch(e){if(/UNIQUE/.test(e.message))return fail(409,'Email già utilizzata');throw e}await audit(env,u,'staff.create',key);return json({ok:true,id:key});
 }
 const match=p.match(/^\/api\/business\/staff\/([\w-]+)$/);
 if(match&&m==='PATCH'){const key=match[1],s=await q('SELECT s.*,u.active FROM vs_staff s JOIN users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=? AND s.user_id=?',t,key).first();if(!s)return fail(404,'Dipendente non trovato');const role=x.role??s.role,name=String(x.name??s.name).trim().slice(0,160),active=x.active===undefined?s.active:x.active===true?1:0;if(!roles.includes(role)||!name)return fail(400,'Dati non validi');const statements=[q('UPDATE vs_staff SET name=?,role=? WHERE tenant_id=? AND user_id=?',name,role,t,key),q('UPDATE users SET active=? WHERE tenant_id=? AND id=?',active,t,key),q('DELETE FROM sessions WHERE user_id=?',key)];if(x.password){if(typeof x.password!=='string'||x.password.length<12||x.password.length>128)return fail(400,'Password di 12–128 caratteri richiesta');const [salt,hash]=await setPass(x.password);statements.push(q('UPDATE users SET password_salt=?,password_hash=? WHERE tenant_id=? AND id=?',salt,hash,t,key))}await db.batch(statements);await audit(env,u,'staff.update',key);return json({ok:true})}
 return fail(404,'Operazione sconosciuta');
}
