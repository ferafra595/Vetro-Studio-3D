/* Explicit calibration for original, rigid shared glass-hinge GLB assemblies. */
(()=>{
'use strict';
const roles=new Set(['A','B','pin']),edges=new Set(['left','right']);
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000000);
const degrees=v=>vector(v)&&v.every(n=>Math.abs(n)<=360);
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
 return {collisionReviewed:reviewed,contacts:reviewed?contacts:[],version:1,a:[...c.a],b:[...c.b],axisStart:[...c.axisStart],axisEnd:[...c.axisEnd],rotation:[...c.rotation],scale:c.scale,edgeA:c.edgeA,edgeB:c.edgeB,yaw:c.yaw,thicknessA:c.thicknessA,thicknessB:c.thicknessB,parts:c.parts.map(p=>({name:p.name,vertices:p.vertices,role:p.role}))};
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
 return {group,axis,collisionReviewed:c.collisionReviewed,contacts:c.contacts};
}
window.VSSharedHinge={validate,identity,match,fit,build};
})();
