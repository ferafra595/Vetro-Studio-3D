/* VetroStudio Geometry Core — millimetres, dependency-free, usable in Node and browser.
   Geometry checks are drafting checks, NOT structural/manufacturing certification. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.VSGeometry=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const EPS=1e-7;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const signedArea=points=>points.reduce((s,a,i)=>{const b=points[(i+1)%points.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2;
function onSegment(p,a,b){return Math.abs(cross(a,b,p))<EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS}
function segmentsIntersect(a,b,c,d){
 const x1=cross(a,b,c),x2=cross(a,b,d),x3=cross(c,d,a),x4=cross(c,d,b);
 if(((x1>EPS&&x2< -EPS)||(x1< -EPS&&x2>EPS))&&((x3>EPS&&x4< -EPS)||(x3< -EPS&&x4>EPS)))return true;
 return onSegment(c,a,b)||onSegment(d,a,b)||onSegment(a,c,d)||onSegment(b,c,d);
}
function pointInside(p,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const a=poly[i],b=poly[j];if(onSegment(p,a,b))return true;
 if(((a[1]>p[1])!==(b[1]>p[1]))&&(p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]))hit=!hit;
}return hit}
function distanceToSegment(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;if(l2<EPS)return dist(p,a);const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2));return dist(p,[a[0]+t*dx,a[1]+t*dy])}
function slotOutline(h,segments=32){
 const r=h.r,L=h.length,a=(h.angle||0)*Math.PI/180,sep=Math.max(0,L-2*r),ux=Math.cos(a),uy=Math.sin(a);
 const c1=[h.x-ux*sep/2,h.y-uy*sep/2],c2=[h.x+ux*sep/2,h.y+uy*sep/2],out=[];
 for(let i=0;i<=segments/2;i++){const t=a-Math.PI/2+Math.PI*i/(segments/2);out.push([c2[0]+r*Math.cos(t),c2[1]+r*Math.sin(t)])}
 for(let i=0;i<=segments/2;i++){const t=a+Math.PI/2+Math.PI*i/(segments/2);out.push([c1[0]+r*Math.cos(t),c1[1]+r*Math.sin(t)])}
 return out;
}
function validate(points,holes=[],voids=[]){
 if(!Array.isArray(points)||points.length<3)return {ok:false,error:'La sagoma richiede almeno tre vertici'};
 if(points.length>300)return {ok:false,error:'La sagoma supera il limite di 300 vertici'};
 if(points.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!finite(v))))return {ok:false,error:'Coordinate non numeriche o non valide'};
 const n=points.length;
 for(let i=0;i<n;i++)if(dist(points[i],points[(i+1)%n])<.1)return {ok:false,error:`Lato ${i+1} troppo corto o vertici duplicati`};
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
   if(j===i+1||(i===0&&j===n-1))continue;
   if(segmentsIntersect(points[i],points[(i+1)%n],points[j],points[(j+1)%n]))return {ok:false,error:`Contorno auto-intersecante tra lati ${i+1} e ${j+1}`};
 }
 const area=Math.abs(signedArea(points));if(area<1)return {ok:false,error:'Area della sagoma insufficiente'};
 // Exact capsule tests replace inscribed polygons (which can miss near-tangencies).
 // A cheap bounding-box rejection avoids segment/arc work on unrelated holes.
 if(!Array.isArray(holes)||!Array.isArray(voids))return {ok:false,error:'Lavorazioni non valide'};
 const shapes=[];
 const bounds=poly=>({minX:Math.min(...poly.map(p=>p[0])),maxX:Math.max(...poly.map(p=>p[0])),minY:Math.min(...poly.map(p=>p[1])),maxY:Math.max(...poly.map(p=>p[1]))});
 const overlaps=(a,b,tol=EPS)=>a.minX<=b.maxX+tol&&a.maxX+tol>=b.minX&&a.minY<=b.maxY+tol&&a.maxY+tol>=b.minY;
 const voidShapes=[];
 for(const poly of voids){
  if(!Array.isArray(poly)||poly.length<3||poly.length>1000||poly.some(p=>!Array.isArray(p)||p.length!==2||!p.every(finite)))return {ok:false,error:'Scasso interno non valido'};
  voidShapes.push({poly,box:bounds(poly)});
 }
 const touches=(cap,poly)=>{for(let j=0;j<poly.length;j++)if(segmentDistance(cap.a,cap.b,poly[j],poly[(j+1)%poly.length])<=cap.r+.01)return true;return false};
 for(let i=0;i<holes.length;i++){
  const h=holes[i];let cap;
  try{cap=capsule(h)}catch(e){return {ok:false,error:`Foro/asola ${i+1}: ${e.message}`}}
  const {a,b,r}=cap,box={minX:Math.min(a[0],b[0])-r,maxX:Math.max(a[0],b[0])+r,minY:Math.min(a[1],b[1])-r,maxY:Math.max(a[1],b[1])+r};
  if(!pointInside(a,points)||!pointInside(b,points))return {ok:false,error:`Foro/asola ${i+1} esterno alla lastra`};
  if(touches(cap,points))return {ok:false,error:`Foro/asola ${i+1} tocca il bordo o lo attraversa`};
  for(let j=0;j<voidShapes.length;j++){
   const v=voidShapes[j];if(!overlaps(box,v.box,.01))continue;
   if(pointInside(a,v.poly)||pointInside(b,v.poly)||touches(cap,v.poly))return {ok:false,error:`Foro/asola ${i+1} tocca o attraversa lo scasso interno ${j+1}`};
  }
  for(const previous of shapes){
   if(!overlaps(box,previous.box))continue;
   if(segmentDistance(a,b,previous.cap.a,previous.cap.b)<=r+previous.cap.r+EPS)return {ok:false,error:`Fori/asole ${i+1}: sovrapposizione o contatto`};
  }
  shapes.push({cap,box});
 }
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 return {ok:true,areaMm2:area-voids.reduce((sum,p)=>sum+Math.abs(signedArea(p)),0)-holes.reduce((a,h)=>a+Math.PI*h.r*h.r+(h.type==='slot'?2*h.r*(h.length-2*h.r):0),0),outlineMm2:area,bounds:{minX,minY,maxX,maxY,width:maxX-minX,height:maxY-minY},winding:signedArea(points)>0?'ccw':'cw'};
}
function normalize(points,holes=[]){const v=validate(points,holes);if(!v.ok)return v;const {minX,minY,width,height}=v.bounds;
 return {...v,points:points.map(p=>[+(p[0]-minX).toFixed(3),+(p[1]-minY).toFixed(3)]),holes:holes.map(h=>({...h,x:+(h.x-minX).toFixed(3),y:+(h.y-minY).toFixed(3)})),width,height};
}
// Pure 2D snap candidates: vertices, midpoints and orthogonal axis alignments.
function snapPoint(point,otherPolygons,tolerance=12){let best={point:[...point],type:null,distance:Infinity};const tryIt=(q,type)=>{const d=dist(point,q);if(d<=tolerance&&d<best.distance)best={point:[...q],type,distance:d}};
 for(const polygon of otherPolygons){for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length];tryIt(a,'vertice');tryIt([(a[0]+b[0])/2,(a[1]+b[1])/2],'punto medio');
  const dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
  if(len2>EPS){const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/len2));tryIt([a[0]+t*dx,a[1]+t*dy],'bordo')}
 }}return best;
}
// Intersections are geometric guide points; parallel/collinear infinite lines are ignored.
function segmentIntersectionPoint(a,b,c,d){
 const ux=b[0]-a[0],uy=b[1]-a[1],vx=d[0]-c[0],vy=d[1]-c[1];
 const det=ux*vy-uy*vx;if(Math.abs(det)<EPS)return null;
 const t=((c[0]-a[0])*vy-(c[1]-a[1])*vx)/det;
 const u=((c[0]-a[0])*uy-(c[1]-a[1])*ux)/det;
 if(t< -EPS||t>1+EPS||u< -EPS||u>1+EPS)return null;
 return [a[0]+t*ux,a[1]+t*uy];
}
function projection(p,a,b){const vx=b[0]-a[0],vy=b[1]-a[1],d=vx*vx+vy*vy;if(d<EPS)return [...a];const t=Math.max(0,Math.min(1,((p[0]-a[0])*vx+(p[1]-a[1])*vy)/d));return [a[0]+t*vx,a[1]+t*vy]}
function snapCandidates(p,poly,holes=[]){
 const c=[];const add=(point,type)=>c.push({point,type,distance:dist(p,point)});
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];add(a,'vertice');add([(a[0]+b[0])/2,(a[1]+b[1])/2],'punto medio');add(projection(p,a,b),'perpendicolare/bordo')}
 for(let i=0;i<poly.length;i++)for(let j=i+2;j<poly.length;j++){if(i===0&&j===poly.length-1)continue;const q=segmentIntersectionPoint(poly[i],poly[(i+1)%poly.length],poly[j],poly[(j+1)%poly.length]);if(q)add(q,'intersezione')}
 for(const h of holes)add([h.x,h.y],'centro foro');
 return c.sort((a,b)=>a.distance-b.distance);
}
function alignEdge(points,index,axis){const out=points.map(p=>[...p]),j=(index+1)%out.length;if(axis==='horizontal')out[j][1]=out[index][1];else if(axis==='vertical')out[j][0]=out[index][0];else throw Error('Vincolo sconosciuto');return out}
function chamfer(points,index,cut){if(!(cut>0))throw Error('Smusso non valido');const n=points.length;if(n<3)throw Error('Sagoma non valida');const c=points[index],a=points[(index+n-1)%n],b=points[(index+1)%n];let da=dist(a,c),db=dist(c,b);if(cut>=Math.min(da,db))throw Error('Smusso più grande del lato');let p=[c[0]+(a[0]-c[0])*cut/da,c[1]+(a[1]-c[1])*cut/da],q=[c[0]+(b[0]-c[0])*cut/db,c[1]+(b[1]-c[1])*cut/db];return [...points.slice(0,index),p,q,...points.slice(index+1)]}

// Circular arcs are stored as DXF-style dimensionless bulges on an edge.
// bulge = tan(signed central angle / 4); zero means straight line.
function arcGeometry(a,b,bulge){
 if(!finite(bulge)||Math.abs(bulge)<1e-9)return null;
 const chord=dist(a,b);if(chord<.1)throw Error('Arco: estremi coincidenti');
 if(Math.abs(bulge)>2.4)throw Error('Arco oltre il limite di 269°');
 const angle=4*Math.atan(bulge),radius=chord*(1+bulge*bulge)/(4*Math.abs(bulge));
 const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
 const nx=-(b[1]-a[1])/chord,ny=(b[0]-a[0])/chord;
 const offset=chord*(1-bulge*bulge)/(4*bulge);
 const center=[mx+nx*offset,my+ny*offset];
 return {center,radius,angle,start:Math.atan2(a[1]-center[1],a[0]-center[0]),bulge};
}
function sampleArc(a,b,bulge,tolerance=.2){
 const arc=arcGeometry(a,b,bulge);if(!arc)return [a,b];
 const step=2*Math.acos(Math.max(-1,Math.min(1,1-Math.max(.001,tolerance)/arc.radius)));
 const count=Math.min(120,Math.max(2,Math.ceil(Math.abs(arc.angle)/Math.max(.025,step))));
 const pts=[];for(let i=0;i<=count;i++){
  if(i===0){pts.push([...a]);continue}if(i===count){pts.push([...b]);continue}
  const t=arc.start+arc.angle*i/count;
  pts.push([arc.center[0]+arc.radius*Math.cos(t),arc.center[1]+arc.radius*Math.sin(t)]);
 }return pts;
}
function tessellateProfile(points,bulges=[],tolerance=.2){
 if(!Array.isArray(points)||points.length<3)throw Error('Contorno non valido');
 const out=[];for(let i=0;i<points.length;i++){
  const pts=sampleArc(points[i],points[(i+1)%points.length],Number(bulges[i]||0),tolerance);
  for(const p of pts.slice(0,-1)){
   // Elimina soltanto microsegmenti dovuti alla tassellazione di archi.
   // I vertici originali non vengono modificati: restano parametrici.
   if(out.length&&dist(out[out.length-1],p)<0.11)continue;
   out.push(p);
  }
 }if(out.length>3&&dist(out[0],out[out.length-1])<0.11)out.pop();return out;
}
// Saved outlines are samples of the exact profile, normalized to 0.001 mm.
function profileConsistency(outline,profile){
 const error='Profilo CAD non coerente con la sagoma 2D/3D: riapri e conferma la sagoma nel CAD 2D';
 try{
  const valid=p=>Array.isArray(p)&&p.length>=3&&p.length<=300&&p.every(v=>Array.isArray(v)&&v.length===2&&v.every(finite));
  if(!valid(outline)||!valid(profile?.points))return {ok:false,error};
  const bulges=profile.bulges??[];
  if(!Array.isArray(bulges)||bulges.length>profile.points.length||Array.from(bulges).some(b=>!finite(b)))return {ok:false,error};
  // Accept known CAD and template tessellations, including cyclic starts and reversed rings.
  for(const tol of [.35,.18,.2,.025]){
   const sample=tessellateProfile(profile.points,bulges,tol);
   if(sample.length!==outline.length)continue;
   const n=sample.length;
   for(let i=0;i<n;i++)if(dist(sample[0],outline[i])<=.002){
    for(const direction of [1,-1])if(sample.every((p,j)=>dist(p,outline[(i+direction*j+n)%n])<=.002))return {ok:true};
   }
  }
 }catch(e){return {ok:false,error:error+' · '+e.message}}
 return {ok:false,error};
}
function bulgeFromRadius(a,b,radius,side=1){
 const chord=dist(a,b);if(!finite(radius)||radius<chord/2)throw Error('Raggio inferiore a metà della corda');
 const theta=2*Math.asin(chord/(2*radius));return Math.tan(theta/4)*(side>=0?1:-1);
}

function restoreContourArcs(outline,arcs){
 const n=outline.length;
 if(n<3||!arcs.length)return {points:outline,bulges:[]};
 const replacements=new Map(),interior=new Set(),tolerance=.015;
 const tau=Math.PI*2;
 const angleFrom=(arc,point)=>((Math.atan2(point[1]-arc.center[1],point[0]-arc.center[0])-arc.start)*Math.sign(arc.angle)+tau)%tau;
 for(const {a,b,bulge} of arcs){
  for(const [start,end,curve] of [[a,b,bulge],[b,a,-bulge]]){
   const i=outline.findIndex(point=>dist(point,start)<=tolerance);
   const j=outline.findIndex(point=>dist(point,end)<=tolerance);
   const length=(j-i+n)%n;
   if(i<0||j<0||length<2||replacements.has(i)||interior.has(i)||interior.has(j))continue;
   let arc;
   try{arc=arcGeometry(start,end,curve);}catch{continue;}
   if(!arc)continue;
   const indices=Array.from({length:length-1},(_,step)=>(i+step+1)%n);
   let previous=0;
   const connected=indices.every(index=>{
    if(interior.has(index)||replacements.has(index))return false;
    const point=outline[index],angle=angleFrom(arc,point);
    if(Math.abs(dist(point,arc.center)-arc.radius)>tolerance||angle<=previous||angle>=Math.abs(arc.angle))return false;
    previous=angle;
    return true;
   });
   if(!connected)continue;
   replacements.set(i,curve);
   indices.forEach(index=>interior.add(index));
   break;
  }
 }
 return {points:outline.filter((_,i)=>!interior.has(i)),bulges:outline.flatMap((_,i)=>interior.has(i)?[]:[replacements.get(i)||0])};
}
// Inward offset lines from actual straight polygon edges; capsule support for slots.
function edgeFrame(points,bulges,index){
 if(!Number.isInteger(index)||index<0||index>=points.length||Math.abs(bulges?.[index]||0)>EPS)throw Error('Seleziona un lato rettilineo valido');
 const a=points[index],b=points[(index+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),area=signedArea(points);
 if(length<EPS||Math.abs(area)<EPS)throw Error('Sagoma o lato non valido');
 const sign=Math.sign(area),t=[dx/length,dy/length],n=[-t[1]*sign,t[0]*sign];return {a,b,t,n,length};
}
function edgeSupport(h,n){const r=Number(h.r)||0;if(h.type!=='slot')return r;const angle=(h.angle||0)*Math.PI/180;return r+Math.max(0,(h.length||0)-2*r)/2*Math.abs(n[0]*Math.cos(angle)+n[1]*Math.sin(angle))}
function edgeAxisFactor(f,axis){if(axis==null)return 1;if(!['x','y'].includes(axis))throw Error('Direzione non valida');const factor=Math.abs(f.n[axis==='x'?0:1]);if(factor<1e-6)throw Error('Il lato è parallelo alla direzione della quota');return factor}
function edgeDistance(points,bulges,index,h,ref='center',axis=null){const f=edgeFrame(points,bulges,index);return ((h.x-f.a[0])*f.n[0]+(h.y-f.a[1])*f.n[1]-(ref==='outer'?edgeSupport(h,f.n):0))/edgeAxisFactor(f,axis)}
function edgeDimension(points,bulges,index,h,axis=null,ref='center'){
 const f=edgeFrame(points,bulges,index),distance=edgeDistance(points,bulges,index,h,'center',axis);
 const direction=axis==='x'?[Math.sign(f.n[0]),0]:axis==='y'?[0,Math.sign(f.n[1])]:f.n;
 const start=[h.x-direction[0]*distance,h.y-direction[1]*distance];
 const offset=ref==='outer'?edgeSupport(h,f.n)/edgeAxisFactor(f,axis):0;
 return {start,end:[h.x-direction[0]*offset,h.y-direction[1]*offset]};
}
function locateFromEdges(points,bulges,h,placement){
 const {first,second,d1,d2,ref,axis1=null,axis2=null}=placement;
 if((axis1!==null||axis2!==null)&&(!['x','y'].includes(axis1)||!['x','y'].includes(axis2)||axis1===axis2))throw Error('Servono una quota orizzontale e una verticale');
 if(!Number.isFinite(d1)||!Number.isFinite(d2)||d1<0||d2<0)throw Error('Inserisci due distanze positive o nulle');
 const a=edgeFrame(points,bulges,first),b=edgeFrame(points,bulges,second),det=a.n[0]*b.n[1]-a.n[1]*b.n[0];
 if(Math.abs(det)<1e-6)throw Error('Scegli due lati non paralleli');
 const v=a.n[0]*a.a[0]+a.n[1]*a.a[1]+d1*edgeAxisFactor(a,axis1)+(ref==='outer'?edgeSupport(h,a.n):0),w=b.n[0]*b.a[0]+b.n[1]*b.a[1]+d2*edgeAxisFactor(b,axis2)+(ref==='outer'?edgeSupport(h,b.n):0);
 const x=(v*b.n[1]-a.n[1]*w)/det,y=(a.n[0]*w-v*b.n[0])/det;
 for(const [f,index,axis] of [[a,first,axis1],[b,second,axis2]]){const start=edgeDimension(points,bulges,index,{...h,x,y},axis).start;const projection=(start[0]-f.a[0])*f.t[0]+(start[1]-f.a[1])*f.t[1];if(axis==null&&(projection<-1e-5||projection>f.length+1e-5))throw Error('La proiezione cade oltre il lato selezionato')}
 return {...h,x:+x.toFixed(3),y:+y.toFixed(3)};
}
// Generate independent copies; all quantities are centre-to-centre in millimetres.
function duplicateHoles(points,bulges,source,config){
 if(source.technicalInstanceId)throw Error('Duplica l’accessorio tecnico dal suo ambiente dedicato');
 const {mode='single',direction='right',metric='horizontal'}=config;
 const positive=(v,label)=>{if(!Number.isFinite(v)||v<=0)throw Error(label+' deve essere positivo');return v};
 const count=(v,label)=>{if(!Number.isInteger(v)||v<2||v>300)throw Error(label+': inserisci un intero da 2 a 300');return v};
 const copy=(x,y,angle=source.angle)=>{const h={...source,x:+x.toFixed(3),y:+y.toFixed(3)};delete h.edgePlacement;delete h.pattern;delete h.patternId;delete h.patternIndex;delete h.stairBoltId;delete h.stairLibraryItem;if(h.type==='slot')h.angle=angle||0;return h};
 const out=[];let dx=0,dy=0,n=2;
 if(mode==='offset'){dx=config.dx;dy=config.dy;if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<EPS)throw Error('Inserisci uno spostamento X/Y non nullo')}
 else if(mode==='mirror'){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);const axis=config.mirrorAxis||'vertical';if(!['vertical','horizontal'].includes(axis))throw Error('Asse non valido');return [copy(axis==='vertical'?Math.min(...xs)+Math.max(...xs)-source.x:source.x,axis==='horizontal'?Math.min(...ys)+Math.max(...ys)-source.y:source.y,axis==='vertical'?180-(source.angle||0):-(source.angle||0))]}
 else if(mode==='grid'){const cols=count(config.count,'Colonne'),rows=count(config.rows,'Righe'),sx=positive(config.step,'Interasse X'),sy=positive(config.vertical,'Interasse Y');if(cols*rows>300)throw Error('Massimo 300 elementi per serie');for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(x||y)out.push(copy(source.x+x*sx*(config.gridX==='left'?-1:1),source.y+y*sy*(config.gridY==='down'?-1:1)));return out}
 else if(['single','series','parallel'].includes(mode)){
  const step=positive(config.step,'Interasse');n=mode==='single'?2:count(config.count,'Numero totale');
  if(mode==='parallel'){const f=edgeFrame(points,bulges,config.edge);let t=f.t.slice();const sign=config.reverse?-1:1;if(t[0]<-EPS||(Math.abs(t[0])<EPS&&t[1]<0))t=t.map(v=>-v);const factor=metric==='edge'?1:metric==='vertical'?Math.abs(t[1]):Math.abs(t[0]);if(factor<EPS)throw Error('Scegli una direzione di interasse compatibile con il bordo');dx=t[0]*step*sign/factor;dy=t[1]*step*sign/factor}
  else {const dirs={right:[1,0],left:[-1,0],up:[0,1],down:[0,-1]};if(!dirs[direction])throw Error('Direzione non valida');[dx,dy]=dirs[direction].map(v=>v*step)}
 }else throw Error('Modalità non valida');
 for(let i=1;i<n;i++)out.push(copy(source.x+i*dx,source.y+i*dy));return out;
}
// Minimum distances between actual cutting envelopes. Circles and slots are
// capsules (axis segment + radius), not sampled outlines. Polygonal cuts use
// their boundary segments. The limits are workshop inputs, never standards.
const productionFields=Object.freeze({diameter:'Diametro foro / larghezza asola',edge:'Foro/asola – contorno (anche scassi aperti)',holes:'Tra fori/asole',void:'Foro/asola – scasso interno',cutEdge:'Scasso interno – contorno',cuts:'Tra scassi distinti',maxWidth:'Larghezza massima lastra (X)',maxHeight:'Altezza massima lastra (Y)',maxDiameter:'Diametro foro / larghezza asola massimi',maxSlotLength:'Lunghezza massima asola'});
const productionUpperLimit=k=>['maxWidth','maxHeight','maxDiameter','maxSlotLength'].includes(k);
const productionLimitMax=k=>['maxWidth','maxHeight'].includes(k)?30000:10000;
// Bilateral maximum deviations declared by the workshop, in mm.
// Position is a radial displacement; contour is a boundary displacement.
const productionToleranceFields=Object.freeze({
 contour:'Contorno / scassi (scostamento del bordo)',
 position:'Centro foro / asola (scostamento radiale)',
 diameter:'Diametro foro / larghezza asola',
 slotLength:'Lunghezza totale asola'
});
const productionToleranceMax=100;
function productionTolerances(raw){
 if(raw==null)return null;
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('Tolleranze produzione non valide');
 const values={};
 for(const k of Object.keys(productionToleranceFields)){
  const v=raw[k];if(v==null){values[k]=null;continue}
  if(!finite(v)||v<0||v>productionToleranceMax)throw Error('Tolleranza non valida: '+productionToleranceFields[k]);
  values[k]=v;
 }
 return Object.values(values).some(v=>v!==null)?values:null;
}
function productionProfile(raw){
 if(raw==null)return null;
 if(raw.version!==1||typeof raw.reference!=='string'||!raw.reference.trim()||raw.reference.length>240)throw Error('Profilo produzione: indica il riferimento della vetreria');
 const limits={};
 for(const k of Object.keys(productionFields)){
  const v=raw.limits?.[k];
  if(v===null||v===undefined){limits[k]=null;continue}
  if(!finite(v)||v<0||productionUpperLimit(k)&&v===0||v>productionLimitMax(k))throw Error('Limite non valido: '+productionFields[k]);limits[k]=v;
 }
 const tolerances=productionTolerances(raw.tolerances);
 if(Object.values(limits).every(v=>v===null)&&!tolerances)throw Error('Imposta almeno un limite o una tolleranza di produzione');
 if(limits.diameter!=null&&limits.maxDiameter!=null&&limits.diameter>limits.maxDiameter)throw Error('Diametro minimo superiore al massimo');
 return {version:1,reference:raw.reference.trim(),limits,...(tolerances?{tolerances}:{})};
}
function segmentDistance(a,b,c,d){
 if(segmentsIntersect(a,b,c,d))return 0;
 return Math.min(distanceToSegment(a,c,d),distanceToSegment(b,c,d),distanceToSegment(c,a,b),distanceToSegment(d,a,b));
}
function capsule(h){
 if(!finite(h?.x)||!finite(h.y)||!finite(h.r)||h.r<=0)throw Error('Foro/asola non valido');
 const angle=finite(h.angle??0)?(h.angle??0)*Math.PI/180:NaN;
 if(h.type==='slot'&&(!finite(h.length)||h.length<=2*h.r||!finite(angle)))throw Error('Asola non valida');
 const l=h.type==='slot'?(h.length-2*h.r)/2:0,dx=l*Math.cos(h.type==='slot'?angle:0),dy=l*Math.sin(h.type==='slot'?angle:0);
 return {a:[h.x-dx,h.y-dy],b:[h.x+dx,h.y+dy],r:h.r};
}
// Exact oblong, two straight sides and two semicircles (DXF bulge +1).
function slotProfile(h){
 if(h?.type!=='slot')throw Error('Asola richiesta');
 const {a,b,r}=capsule(h),dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
 if(!finite(len)||len<.1||2*r<.1)throw Error('Asola: dimensioni troppo piccole per il CAD');
 const nx=-dy/len*r,ny=dx/len*r;
 return {points:[[a[0]-nx,a[1]-ny],[b[0]-nx,b[1]-ny],[b[0]+nx,b[1]+ny],[a[0]+nx,a[1]+ny]],bulges:[0,1,0,1]};
}
// Analytic primitives of the exported closed DXF profiles (lines and circular arcs).
const TAU=Math.PI*2;
function arcOffset(arc,theta){let t=((theta-arc.start)*Math.sign(arc.angle)%TAU+TAU)%TAU;return TAU-t<1e-10?0:t}
function arcHas(arc,theta){return arcOffset(arc,theta)<=Math.abs(arc.angle)+1e-10}
function arcPoint(arc,theta){return [arc.center[0]+arc.radius*Math.cos(theta),arc.center[1]+arc.radius*Math.sin(theta)]}
function pathEdges(points,bulges=[]){
 if(!Array.isArray(bulges)||bulges.length>points.length||bulges.some(b=>!finite(b)))throw Error('Archi del profilo non validi');
 return points.map((a,i)=>{const b=points[(i+1)%points.length];return {a,b,arc:arcGeometry(a,b,bulges[i]||0)}});
}
// Exact axis-aligned extents of the exported closed line/arc profile.
function profileBounds(profile){
 const points=profile?.points,bulges=profile?.bulges??[];
 if(!Array.isArray(points)||points.length<3||points.length>1000||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(finite)))throw Error('Profilo non valido per le quote');
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 const add=([x,y])=>{if(!finite(x)||!finite(y))throw Error('Estremi del profilo non validi');minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)};
 for(const e of pathEdges(points,bulges)){
  add(e.a);
  if(e.arc)for(const theta of [0,Math.PI/2,Math.PI,3*Math.PI/2])if(arcHas(e.arc,theta))add(arcPoint(e.arc,theta));
 }
 return {minX,minY,maxX,maxY,width:maxX-minX,height:maxY-minY};
}
function pointArcDistance(p,e){
 const a=e.arc,theta=Math.atan2(p[1]-a.center[1],p[0]-a.center[0]);
 return Math.min(dist(p,e.a),dist(p,e.b),arcHas(a,theta)?Math.abs(dist(p,a.center)-a.radius):Infinity);
}
function segmentArcDistance(a,b,e){
 const arc=e.arc,c=arc.center,r=arc.radius,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
 let best=Math.min(pointArcDistance(a,e),pointArcDistance(b,e),distanceToSegment(e.a,a,b),distanceToSegment(e.b,a,b));
 if(len<1e-10)return best;
 const ux=dx/len,uy=dy/len,nx=-uy,ny=ux,along=(c[0]-a[0])*ux+(c[1]-a[1])*uy,normal=(c[0]-a[0])*nx+(c[1]-a[1])*ny;
 // All interior extrema are line/circle intersections or the two normal radii.
 if(Math.abs(normal)<=r+1e-9){
  const half=Math.sqrt(Math.max(0,r*r-normal*normal));
  for(const t of [along-half,along+half])if(t>=-1e-9&&t<=len+1e-9){
   const p=[a[0]+t*ux,a[1]+t*uy];
   if(arcHas(arc,Math.atan2(p[1]-c[1],p[0]-c[0])))return 0;
  }
 }
 if(along>=0&&along<=len)for(const theta of [Math.atan2(ny,nx),Math.atan2(-ny,-nx)])if(arcHas(arc,theta))best=Math.min(best,distanceToSegment(arcPoint(arc,theta),a,b));
 return best;
}
function arcArcDistance(e,f){
 const a=e.arc,b=f.arc,d=dist(a.center,b.center);
 let best=Math.min(pointArcDistance(e.a,f),pointArcDistance(e.b,f),pointArcDistance(f.a,e),pointArcDistance(f.b,e));
 if(d<1e-10)return best; // Concentric arcs: overlapping angular spans include an endpoint.
 const theta=Math.atan2(b.center[1]-a.center[1],b.center[0]-a.center[0]);
 if(d<=a.radius+b.radius+1e-9&&d>=Math.abs(a.radius-b.radius)-1e-9){
  const cos=(a.radius*a.radius+d*d-b.radius*b.radius)/(2*a.radius*d),delta=Math.acos(Math.max(-1,Math.min(1,cos)));
  for(const t of [theta-delta,theta+delta]){
   const p=arcPoint(a,t);
   if(arcHas(a,t)&&arcHas(b,Math.atan2(p[1]-b.center[1],p[0]-b.center[0])))return 0;
  }
 }
 for(const t of [theta,theta+Math.PI])if(arcHas(a,t))for(const u of [theta,theta+Math.PI])if(arcHas(b,u))best=Math.min(best,dist(arcPoint(a,t),arcPoint(b,u)));
 return best;
}
function edgeDistanceExact(e,f){
 if(e.arc&&f.arc)return arcArcDistance(e,f);
 if(e.arc)return segmentArcDistance(f.a,f.b,e);
 if(f.arc)return segmentArcDistance(e.a,e.b,f);
 return segmentDistance(e.a,e.b,f.a,f.b);
}
function insideExact(p,edges){
 // Half-open horizontal-ray crossing. Split arcs at horizontal tangencies
 // into y-monotone pieces; count the unique crossing on each piece.
 let inside=false;
 const crossRay=(a,b,x)=>{if((a[1]>p[1])!==(b[1]>p[1])&&x()>p[0])inside=!inside};
 for(const e of edges){
  if(!e.arc){crossRay(e.a,e.b,()=>e.a[0]+(p[1]-e.a[1])*(e.b[0]-e.a[0])/(e.b[1]-e.a[1]));continue}
  const arc=e.arc,span=Math.abs(arc.angle),sign=Math.sign(arc.angle),stops=[0,span];
  for(const theta of [Math.PI/2,3*Math.PI/2]){const t=arcOffset(arc,theta);if(t>1e-10&&t<span-1e-10)stops.push(t)}
  stops.sort((a,b)=>a-b);
  for(let i=1;i<stops.length;i++){
   const t=arc.start+sign*stops[i-1],u=arc.start+sign*stops[i];
   const a=i===1?e.a:arcPoint(arc,t),b=i===stops.length-1?e.b:arcPoint(arc,u);
   crossRay(a,b,()=>arc.center[0]+Math.sign(Math.cos((t+u)/2))*Math.sqrt(Math.max(0,arc.radius**2-(p[1]-arc.center[1])**2)));
  }
 }
 return inside;
}
function productionCheck(shape,holes=[],cuts=[],raw=null,approximate=false,profiles={}){
 const profile=productionProfile(raw),minima={},maxima={},issues=[],failedKeys=new Set(),entries=Object.keys(productionFields);
 // Evaluate worst-case independent deviations; unspecified terms contribute
 // zero and are explicitly reported as unchecked. No geometry is modified.
 const tol=profile?.tolerances||null,contourTol=tol?.contour||0,positionTol=tol?.position||0,diameterTol=tol?.diameter||0,lengthTol=tol?.slotLength||0;
 const holeAllowance=i=>positionTol+(holes[i].type==='slot'?diameterTol+lengthTol/2:diameterTol/2);
 let work=0,issueCount=0;
 const affected={holes:new Set(),voids:new Set(),cuts:new Set(),contour:false};
 const budget=()=>{if(++work>2500000)throw Error('Controllo distanze: geometria troppo complessa per una verifica completa')};
 const polygon=poly=>{if(!Array.isArray(poly)||poly.length<3||poly.length>1000||poly.some(p=>!Array.isArray(p)||p.length!==2||!p.every(finite)))throw Error('Contorno/scasso non valido');return poly};
 if(!Array.isArray(holes)||!Array.isArray(cuts)||!Array.isArray(shape?.voids))throw Error('Lavorazioni non valide');
 const boundary=(poly,exact)=>{polygon(poly);return exact?pathEdges(polygon(exact.points),exact.bulges):pathEdges(poly)};
 const outline=boundary(shape.outline,profiles.outline),voids=shape.voids.map((p,i)=>boundary(p,profiles.voids?.[i])),cutPolys=cuts.map((p,i)=>boundary(p,profiles.cuts?.[i]));
 const record=(key,nominal,where,conflict=false,targets={},allowance=0,clearance=false)=>{
  const upper=productionUpperLimit(key),stats=upper?maxima:minima;
  const value=nominal+(upper?allowance:-allowance);
  if(!finite(value))throw Error('Misura di produzione non valida: '+productionFields[key]);
  const variation=allowance?{nominal,allowance}:{};
  if(!stats[key]||(upper?value>stats[key].value:value<stats[key].value))stats[key]={value,where,targets,...variation};
  const limit=profile?.limits[key],toleranceConflict=!conflict&&clearance&&allowance>0&&value<=1e-7;
  if(conflict||toleranceConflict||limit!=null&&(upper?value>limit+1e-7:value<limit-1e-7)){
   issueCount++;failedKeys.add(key);for(const type of ['holes','voids','cuts'])for(const i of targets[type]||[])affected[type].add(i);affected.contour||=!!targets.contour;
   if(issues.length<100)issues.push({key,value,limit:conflict||toleranceConflict?null:limit,where,conflict:conflict||toleranceConflict,targets,direction:upper?'max':'min',...variation,...(toleranceConflict?{toleranceConflict:true}:{})});
  }
 };
 const axisDistance=(h,poly)=>{
  let min=Infinity;
  for(let i=0;i<poly.length;i++){budget();min=Math.min(min,edgeDistanceExact({a:h.a,b:h.b},poly[i]))}
  return min-h.r;
 };
 const polyDistance=(a,b,filled=true)=>{
  if(filled&&(insideExact(a[0].a,b)||insideExact(b[0].a,a)))return 0;
  let min=Infinity;
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){budget();min=Math.min(min,edgeDistanceExact(a[i],b[j]));if(min===0)return 0}
  return min;
 };
 const bounds=profileBounds(profiles.outline||{points:shape.outline});
 record('maxWidth',bounds.width,'Ingombro X del contorno',false,{contour:true},2*contourTol);
 record('maxHeight',bounds.height,'Ingombro Y del contorno',false,{contour:true},2*contourTol);
 const hs=holes.map(capsule);
 for(let i=0;i<hs.length;i++){
  const h=hs[i],name='Foro/asola '+(i+1),edge=axisDistance(h,outline),inside=insideExact(h.a,outline)&&insideExact(h.b,outline);
  record('diameter',2*h.r,name,false,{holes:[i]},diameterTol,true);
  record('maxDiameter',2*h.r,name,false,{holes:[i]},diameterTol);
  if(holes[i].type==='slot')record('maxSlotLength',holes[i].length,name,false,{holes:[i]},lengthTol);
  record('edge',edge,name,!inside||edge<=1e-7,{holes:[i],contour:true},contourTol+holeAllowance(i),true);
  for(let j=0;j<voids.length;j++){
   const p=voids[j],d=axisDistance(h,p);
   record('void',d,name+' / scasso interno '+(j+1),d<=1e-7||insideExact(h.a,p)||insideExact(h.b,p),{holes:[i],voids:[j]},contourTol+holeAllowance(i),true);
  }
  for(let j=0;j<i;j++){
   budget();const other=hs[j],d=segmentDistance(h.a,h.b,other.a,other.b)-h.r-other.r;
   record('holes',d,'Foro/asola '+(j+1)+' / '+(i+1),d<=1e-7,{holes:[j,i]},holeAllowance(i)+holeAllowance(j),true);
  }
 }
 for(let i=0;i<voids.length;i++){
  const p=voids[i],d=polyDistance(p,outline,false);
  record('cutEdge',d,'Scasso interno '+(i+1),d<=1e-7||!insideExact(p[0].a,outline),{voids:[i],contour:true},2*contourTol,true);
  for(let j=0;j<i;j++){
   const distance=polyDistance(p,voids[j]);
   if(distance<=1e-7||contourTol>0&&distance<=2*contourTol+1e-7)record('cuts',distance,'Scassi interni '+(j+1)+' / '+(i+1),distance<=1e-7,{voids:[j,i]},2*contourTol,true);
  }
 }
 // Distinct original cut polygons: conservative if they extend outside glass.
 for(let i=0;i<cutPolys.length;i++)for(let j=0;j<i;j++)record('cuts',polyDistance(cutPolys[i],cutPolys[j]),'Scasso '+(j+1)+' / '+(i+1),false,{cuts:[j,i]},2*contourTol);
 return {profile,approximate:!!approximate,tolerances:tol,minima,maxima,issues,issueCount,affected:{holes:[...affected.holes],voids:[...affected.voids],cuts:[...affected.cuts],contour:affected.contour},failedKeys:[...failedKeys],checked:entries.filter(k=>profile?.limits[k]!=null&&(minima[k]||maxima[k])),unconfigured:entries.filter(k=>(minima[k]||maxima[k])&&profile?.limits[k]==null)};
}
return Object.freeze({productionFields,productionUpperLimit,productionLimitMax,productionToleranceFields,productionToleranceMax,productionTolerances,productionProfile,productionCheck,duplicateHoles,edgeFrame,edgeDistance,edgeDimension,locateFromEdges,restoreContourArcs,arcGeometry,sampleArc,tessellateProfile,profileConsistency,profileBounds,bulgeFromRadius,signedArea,segmentsIntersect,pointInside,distanceToSegment,validate,normalize,snapPoint,slotOutline,slotProfile,projection,snapCandidates,segmentIntersectionPoint,alignEdge,chamfer});
});
