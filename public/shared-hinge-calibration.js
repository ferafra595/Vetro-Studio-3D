/* Explicit calibration for original, rigid shared glass-hinge GLB assemblies. */
(()=>{
'use strict';
const roles=new Set(['A','B','pin']),edges=new Set(['left','right']);
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000000);
const degrees=v=>vector(v)&&v.every(n=>Math.abs(n)<=360);
const metricKeys=["x","y","z","datumDistance","axisLength"];
const wrap=n=>((n+180)%360+360)%360-180;
function validate(c){
 if(c?.version!==1||!['a','b','axisStart','axisEnd'].every(k=>vector(c[k]))||!degrees(c.rotation))throw Error('Datum A/B, asse e rotazioni GLB non validi');
 if(!Number.isFinite(c.scale)||c.scale<.001||c.scale>1000)throw Error('Scala GLB (mm per unità) non valida');
 if(!edges.has(c.edgeA)||!edges.has(c.edgeB)||!Number.isFinite(c.yaw)||Math.abs(c.yaw)>180)throw Error('Bordi o rotazione relativa non validi');
 if(![c.thicknessA,c.thicknessB].every(n=>Number.isFinite(n)&&n>=1&&n<=100))throw Error('Spessori A/B non validi');
 if(Math.hypot(...c.axisStart.map((n,i)=>(n-c.axisEnd[i])*c.scale))<1)throw Error('Indica due punti distinti dell’asse (almeno 1 mm)');
 if(!Array.isArray(c.parts)||c.parts.length<2||c.parts.length>500||c.parts.some(p=>typeof p?.name!=='string'||p.name.length>512||!Number.isInteger(p.vertices)||p.vertices<=0||!roles.has(p.role))||!['A','B'].every(role=>c.parts.some(p=>p.role===role)))throw Error('Assegna ogni mesh al lato A, B o perno fisso; entrambi i lati sono obbligatori');
 const reviewed=c.collisionReviewed===true,contacts=[];
 if(c.collisionReviewed!==undefined&&typeof c.collisionReviewed!=='boolean'||c.contacts!==undefined&&!Array.isArray(c.contacts))throw Error('Profilo contatti non valido');
 if(c.contacts?.length>2500)throw Error('Troppi contatti dichiarati');
 for(const pair of c.contacts||[]){
  if(!Array.isArray(pair)||pair.length!==2||!pair.every(i=>Number.isInteger(i)&&i>=0&&i<c.parts.length)||pair[0]===pair[1]||c.parts[pair[0]].role===c.parts[pair[1]].role)throw Error('Contatto: scegli due componenti di ruoli diversi');
  const sorted=[...pair].sort((a,b)=>a-b);
  if(contacts.some(p=>p[0]===sorted[0]&&p[1]===sorted[1]))throw Error('Contatto duplicato');
  contacts.push(sorted);
 }
 const clean={collisionReviewed:reviewed,contacts:reviewed?contacts:[],version:1,a:[...c.a],b:[...c.b],axisStart:[...c.axisStart],axisEnd:[...c.axisEnd],rotation:[...c.rotation],scale:c.scale,edgeA:c.edgeA,edgeB:c.edgeB,yaw:c.yaw,thicknessA:c.thicknessA,thicknessB:c.thicknessB,parts:c.parts.map(p=>({name:p.name,vertices:p.vertices,role:p.role}))};
 if(c.verification!==undefined){try{clean.verification=verificationRecord(c.verification)}catch{/* Invalid evidence is not a valid review. */}}
 return clean;
}
function meshes(source){
 const result=[];source.traverse(n=>{if(n.isMesh)result.push(n)});return result;
}
function identity(mesh){
 return {name:String(mesh.name||''),vertices:mesh.geometry?.attributes?.position?.count||0};
}
function match(source,raw){
 const c=validate(raw),nodes=meshes(source);
 if(nodes.length!==c.parts.length||nodes.some((m,i)=>{
  const id=identity(m),p=c.parts[i];return m.isSkinnedMesh||m.isInstancedMesh||m.morphTargetInfluences?.some(v=>v!==0)||id.name!==p.name||id.vertices!==p.vertices;
 }))throw Error('Le mesh del GLB non corrispondono alla calibrazione salvata');
 return {c,nodes};
}
// A consistency fingerprint detects changed geometry and setup; it is not a digital signature.
function verificationRecord(v){
 const str=(key,max)=>{const a=v?.[key];if(typeof a!=='string'||!a.trim()||a.trim().length>max)throw Error('Indica '+key+' per la verifica');return a.trim()};
 if(v?.version!==1||!['scheda','fisica'].includes(v.source))throw Error('Indica la fonte delle misure');
 const date=str('date',10),d=new Date(date+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw Error('Data di verifica non valida');
 if(!Number.isFinite(v.tolerance)||v.tolerance<.01||v.tolerance>5)throw Error('Tolleranza di confronto: da 0,01 a 5 mm');
 const reference={};
 for(const k of metricKeys){const n=v.reference?.[k];if(!Number.isFinite(n)||n<0||n>1000000||k!=='datumDistance'&&n===0)throw Error('Indica tutte le quote indipendenti in mm');reference[k]=n}
 if(typeof v.fingerprint!=='string'||!/^v1:[0-9a-f]{16}$/.test(v.fingerprint))throw Error('Impronta geometrica non valida');
 return {version:1,source:v.source,product:str('product',160),document:str('document',240),reviewer:str('reviewer',120),date,tolerance:v.tolerance,reference,fingerprint:v.fingerprint};
}
function measure(Three,source,raw){
 const {c,nodes}=match(source,raw);delete c.verification;
 const q=new Three.Quaternion().setFromEuler(new Three.Euler(...c.rotation.map(Three.MathUtils.degToRad),'XYZ'));
 source.updateWorldMatrix(true,true);
 const box=new Three.Box3(),point=new Three.Vector3(),buffer=new DataView(new ArrayBuffer(8));
 let h=2166136261,j=0x9e3779b9,total=0,totalIndices=0;
 const mix=n=>{h=Math.imul(h^n,16777619);j=Math.imul(j^n,0x85ebca6b);j^=j>>>13};
 const num=n=>{if(!Number.isFinite(n))throw Error('Geometria non finita');buffer.setFloat64(0,n,true);mix(buffer.getUint32(0,true));mix(buffer.getUint32(4,true))};
 const json=JSON.stringify(c);for(let i=0;i<json.length;i++)mix(json.charCodeAt(i));
 for(const node of nodes){
  const pos=node.geometry.attributes.position,index=node.geometry.index;
  total+=pos.count;totalIndices+=index?.count||0;
  if(total>500000||totalIndices>3000000)throw Error('GLB troppo complesso per una verifica metrica completa');
  num(pos.count);for(const n of node.matrixWorld.elements)num(n);
  for(let i=0;i<pos.count;i++){
   point.set(pos.getX(i),pos.getY(i),pos.getZ(i));num(point.x);num(point.y);num(point.z);
   point.applyMatrix4(node.matrixWorld).applyQuaternion(q).multiplyScalar(c.scale);
   if(![point.x,point.y,point.z].every(Number.isFinite))throw Error('Geometria non finita');
   box.expandByPoint(point);
  }
  num(index?.count??-1);if(index)for(let i=0;i<index.count;i++)num(index.getX(i));
 }
 const size=box.getSize(new Three.Vector3());
 const distance=(a,b)=>Math.hypot(...a.map((n,i)=>(n-b[i])*c.scale));
 return {dimensions:{x:size.x,y:size.y,z:size.z,datumDistance:distance(c.a,c.b),axisLength:distance(c.axisStart,c.axisEnd)},fingerprint:'v1:'+ [h,j].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('')};
}
function deviations(dimensions,record){
 return Object.fromEntries(metricKeys.map(k=>[k,Math.abs(dimensions[k]-record.reference[k])]));
}
function recordVerification(Three,source,raw,reference){
 const measured=measure(Three,source,raw),record=verificationRecord({...reference,version:1,fingerprint:measured.fingerprint});
 const delta=deviations(measured.dimensions,record),failed=metricKeys.filter(k=>delta[k]>record.tolerance+1e-9);
 if(failed.length)throw Error('Quote fuori tolleranza: '+failed.map(k=>k+' ('+delta[k].toFixed(3)+' mm)').join(', '));
 return record;
}
function verify(Three,source,raw){
 if(!raw?.verification)return {status:'unverified'};
 try{
  const record=verificationRecord(raw.verification),measured=measure(Three,source,raw);
  if(record.fingerprint!==measured.fingerprint)return {status:'stale'};
  const delta=deviations(measured.dimensions,record);
  if(metricKeys.some(k=>delta[k]>record.tolerance+1e-9))return {status:'mismatch'};
  return {status:'documented',source:record.source,date:record.date,maxDeviation:Math.max(...Object.values(delta))};
 }catch{return {status:'stale'}}
}
function fit(Three,raw,installation){
 const c=validate(raw),{a,b,pivot}=installation;
 const tol=.5;
 if(!a||!b||!vector(a.datum)||!vector(b.datum)||![a.yaw,b.yaw,a.thickness,b.thickness].every(Number.isFinite))throw Error('Datum di progetto non validi');
 if(a.edge!==c.edgeA||b.edge!==c.edgeB||Math.abs(a.thickness-c.thicknessA)>.05||Math.abs(b.thickness-c.thicknessB)>.05||Math.abs(wrap(b.yaw-a.yaw-c.yaw))>.05)throw Error('Bordi, spessori o angolo chiuso diversi dalla calibrazione GLB');
 const q=new Three.Quaternion().setFromAxisAngle(new Three.Vector3(0,1,0),Three.MathUtils.degToRad(a.yaw));
 q.multiply(new Three.Quaternion().setFromEuler(new Three.Euler(...c.rotation.map(Three.MathUtils.degToRad),'XYZ')));
 const scale=new Three.Vector3(c.scale,c.scale,c.scale),offset=new Three.Vector3(...a.datum).sub(new Three.Vector3(...c.a).multiplyScalar(c.scale).applyQuaternion(q));
 const matrix=new Three.Matrix4().compose(offset,q,scale),point=v=>new Three.Vector3(...v).applyMatrix4(matrix);
 if(point(c.b).distanceTo(new Three.Vector3(...b.datum))>tol)throw Error('Il datum B del GLB non coincide con il fissaggio (tolleranza 0,5 mm)');
 const start=point(c.axisStart),end=point(c.axisEnd),delta=end.clone().sub(start);
 if(Math.hypot(delta.x,delta.z)>delta.length()*.001)throw Error('L’asse calibrato non è verticale nel progetto');
 if(pivot&&(!Number.isFinite(pivot.x)||!Number.isFinite(pivot.z)||Math.hypot(start.x-pivot.x,start.z-pivot.z)>tol||Math.hypot(end.x-pivot.x,end.z-pivot.z)>tol))throw Error('Asse GLB diverso dall’asse di apertura configurato');
 return {matrix,axis:[start.toArray(),end.toArray()]};
}
function build(Three,source,raw,installation,origin){
 const {c,nodes}=match(source,raw),{matrix,axis}=fit(Three,c,installation);
 if(!vector(origin))throw Error('Origine modello non valida');
 source.updateWorldMatrix(true,true);
 const local=new Three.Matrix4().makeTranslation(-origin[0],-origin[1],-origin[2]).multiply(matrix);
 const group=new Three.Group(),groups=new Map();
 for(const role of roles){
  const child=new Three.Group();child.name=role;groups.set(role,child);group.add(child);
  if(role!=='pin'){child.userData.sharedPanel=role==='A'?installation.a.id:installation.b.id;child.userData.closedPosition=child.position.clone();child.userData.closedYaw=0}
 }
 for(const [i,node] of nodes.entries()){
  const mesh=node.clone(false);mesh.geometry=node.geometry.clone();mesh.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone();
  mesh.matrix.copy(local).multiply(node.matrixWorld);mesh.matrixAutoUpdate=false;
  mesh.userData.sharedPartIndex=i;mesh.userData.sharedPartRole=c.parts[i].role;mesh.userData.sharedStudioMaps=true;mesh.userData.studioId=installation.id;mesh.castShadow=true;mesh.receiveShadow=true;
  groups.get(c.parts[i].role).add(mesh);
 }
 return {group,axis,collisionReviewed:c.collisionReviewed,contacts:c.contacts,verification:verify(Three,source,raw)};
}
window.VSSharedHinge={validate,identity,match,fit,build,measure,recordVerification,verify};
})();
