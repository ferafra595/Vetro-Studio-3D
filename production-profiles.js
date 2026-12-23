// Workshop limits are declarations from each tenant, not regulatory defaults.
// Entries are immutable; archive instead of modifying entries referenced by projects.
export const productionProfileSchema=`CREATE TABLE IF NOT EXISTS vs_production_profiles (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL,
 material TEXT NOT NULL, thickness REAL NOT NULL, profile TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
)`;
const materials=new Set(['clear','extra','frosted','smoked','bronze','mirror']);
const keys=['diameter','edge','holes','void','cutEdge','cuts','maxWidth','maxHeight','maxDiameter','maxSlotLength'];
const upper=new Set(['maxWidth','maxHeight','maxDiameter','maxSlotLength']);
export function validateProductionTemplate(raw){
 const text=(v,max,label)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error(label);return v.trim()};
 const name=text(raw?.name,120,'Indica un nome valido per il profilo');
 const material=raw?.material,thickness=raw?.thickness;
 if(!materials.has(material)||!Number.isFinite(thickness)||thickness<=0||thickness>30000)throw Error('Materiale o spessore non valido');
 const p=raw.profile;
 if(p?.version!==1||!p.limits||typeof p.limits!=='object'||Array.isArray(p.limits))throw Error('Profilo produzione non valido');
 const reference=text(p.reference,240,'Indica il riferimento tecnico');
 const limits={};
 for(const k of keys){const v=p.limits[k];if(v==null){limits[k]=null;continue}if(!Number.isFinite(v)||v<0||upper.has(k)&&v===0||v>(['maxWidth','maxHeight'].includes(k)?30000:10000))throw Error('Limite non valido: '+k);limits[k]=v}
 const tolerances={};
 const rawTol=p.tolerances;
 if(rawTol!=null&&(typeof rawTol!=='object'||Array.isArray(rawTol)))throw Error('Tolleranze produzione non valide');
 for(const k of ['contour','position','diameter','slotLength']){
  const v=rawTol?.[k];if(v==null){tolerances[k]=null;continue}
  if(!Number.isFinite(v)||v<0||v>100)throw Error('Tolleranza non valida: '+k);tolerances[k]=v;
 }
 const hasTolerance=Object.values(tolerances).some(v=>v!==null);
 if(Object.values(limits).every(v=>v===null)&&!hasTolerance)throw Error('Imposta almeno un limite o una tolleranza di produzione');
 if(limits.diameter!=null&&limits.maxDiameter!=null&&limits.diameter>limits.maxDiameter)throw Error('Diametro minimo superiore al massimo');
 return {name,material,thickness,profile:{version:1,reference,limits,...(hasTolerance?{tolerances}:{})}};
}
export async function productionProfilesAPI(req,env,u,{json,fail,uid,audit,parse}){
 if(u.role!=='tenant'||!u.tenant_id)return fail(403,'Accesso riservato alla vetreria');
 const path=new URL(req.url).pathname,method=req.method,base='/api/production-profiles',match=path.match(/^\/api\/production-profiles\/([a-zA-Z0-9_-]{1,128})$/);
 const owner=u.staff_role==='titolare';
 if(!owner&&!(u.staff_role==='tecnico'&&method==='GET'&&path===base))return fail(403,'Permessi insufficienti');
 if(!(path===base&&['GET','POST'].includes(method)||match&&method==='DELETE'))return fail(404,'Endpoint sconosciuto');
 const db=env.DB,t=u.tenant_id,q=(sql,...args)=>db.prepare(sql).bind(...args);
 await db.prepare(productionProfileSchema).run();
 await db.prepare('CREATE INDEX IF NOT EXISTS vs_production_profiles_tenant ON vs_production_profiles(tenant_id,archived_at,material,thickness)').run();
 if(method==='GET'){
  const rows=(await q('SELECT id,name,material,thickness,profile,created_at FROM vs_production_profiles WHERE tenant_id=? AND archived_at IS NULL ORDER BY name,id',t).all()).results;
  return json({items:rows.map(r=>({...r,profile:JSON.parse(r.profile)}))});
 }
 if(method==='POST'){
  let data;try{data=validateProductionTemplate(await parse(req))}catch(e){return fail(400,e.message)}
  const id=uid();
  // Single statement enforces limit even for simultaneous writes.
  const result=await q('INSERT INTO vs_production_profiles(id,tenant_id,name,material,thickness,profile) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM vs_production_profiles WHERE tenant_id=? AND archived_at IS NULL)<200',id,t,data.name,data.material,data.thickness,JSON.stringify(data.profile),t).run();
  if(!result.meta?.changes)return fail(409,'Massimo 200 profili attivi: archivia quelli inutilizzati');
  await audit(env,u,'production.profile.create',id).catch(e=>console.error('Audit failed',e));
  return json({ok:true,id});
 }
 const id=match[1],result=await q('UPDATE vs_production_profiles SET archived_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=? AND archived_at IS NULL',id,t).run();
 if(!result.meta?.changes)return fail(404,'Profilo non disponibile');
 await audit(env,u,'production.profile.archive',id).catch(e=>console.error('Audit failed',e));
 return json({ok:true});
}
