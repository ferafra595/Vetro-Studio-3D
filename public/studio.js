/* VetroStudio 3D — editor unificato. Nessuna dipendenza dai vecchi designer-v*.js */
(()=>{'use strict';
const T=()=>window.THREE, $id=id=>document.getElementById(id), mm=n=>Math.round(n*10)/10, uid=()=>crypto.randomUUID?.()||(`vs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`), N=(v,d=0)=>Number.isFinite(+v)?+v:d;
const catalog={
 scala:[['S01','Scala dritta · borchie','straight','borchie'],['S02','Scala dritta · profilo','straight','profilo'],['S03','Scala a L · borchie','L','borchie'],['S04','Scala a L · montanti','L','montanti'],['S05','Scala a U · borchie','U','borchie'],['S06','Scala a U · profilo','U','profilo'],['S07','Scala dritta · montanti tondi','straight','montanti','round'],['S08','Scala a U · montanti quadri','U','montanti','square'],['S09','Scala dritta · morsetti laterali','straight','morsetti']],
 parapetto:[['P01','Parapetto a borchie','linear','borchie'],['P02','Parapetto con profilo','linear','profilo'],['P03','Ringhiera con montanti','linear','montanti'],['P04','Parapetto ad angolo','corner','morsetti'],['P05','Vetro a filo · borchie frontali','fascia','borchie']],
 doccia:[
  ['D01','Walk-in fisso','walkin','profilo'],['D02','Nicchia · scorrevole singola','nicchia','scorrevole'],
  ['D03','Angolare battente','angolo','battente'],['D04','Angolare scorrevole','angolo','scorrevole'],
  ['D05','Angolare · doppia battente','doppia','battente'],
  ['D06','Box quadrato','corner','sliding',900,900,0],['D07','Box rettangolare','corner','sliding',1200,900,0],
  ['D08','Box quadrato + parete fissa','corner','sliding',900,900,1],['D09','Box rettangolare + parete fissa','corner','sliding',1200,900,1],
  ['D10','Box semicircolare','curved','sliding',900,900,0],
  ['D11','Scorrevole + 1 parete fissa','front','sliding',1200,900,1],['D12','Scorrevole + 2 pareti fisse','front','sliding',1200,900,2],
  ['D13','Nicchia · doppia scorrevole','front','doubleSlide',1600,900,0],
  ['D14','Doppia scorrevole + 1 parete fissa','front','doubleSlide',1600,900,1],['D15','Doppia scorrevole + 2 pareti fisse','front','doubleSlide',1600,900,2],
  ['D16','Nicchia · pieghevole','front','fold',900,900,0],['D17','Pieghevole + 1 parete fissa','front','fold',900,900,1],
  ['D18','Pieghevole + 2 pareti fisse','front','fold',900,900,2],['D19','Nicchia · battente','front','swing',900,900,0],
  ['D20','Battente + 1 parete fissa','front','swing',900,900,1],['D21','Battente + 2 pareti fisse','front','swing',900,900,2]
 ],
 porta:[['O01','Battente singola','battente','singola'],['O02','Battente doppia','battente','doppia'],['O03','Scorrevole singola','scorrevole','singola'],['O04','Scorrevole doppia','scorrevole','doppia'],['O05','Porta a libro','libro','doppia']],
 vetrina:[['V01','Vetrina modulare','modulare',3],['V02','Vetrina con ingresso','ingresso',3],['V03','Vetrina angolare','angolo',2]],
 specchio:[['M01','Specchio rettangolare','rettangolo',1],['M02','Specchio circolare','circolare',1],['M03','Specchio ad arco','arco',1]]};
const labels={scala:'Scale',parapetto:'Parapetti e ringhiere',doccia:'Box doccia',porta:'Porte',vetrina:'Vetrine',specchio:'Specchi'};
let U={tab:'objects',right:true,drawer:true,selected:null,mode:'orbit',snap:true,theme:'modern',cameraTarget:null,mouse:null,shape:null,undo:[],redo:[],timer:null,autosave:null,loading:false};
const object=(kind,name,x,y,z,w,h,d,ext={})=>({id:uid(),kind,name,x:mm(x),y:mm(y),z:mm(z),w:mm(w),h:mm(h),d:mm(d),ry:0,rx:0,rz:0,...ext});
function model(){let m=S.current.model;m.objects??=[];m.studio??={category:'doccia',template:'D01',settings:{}};return m}
function historySnapshot(){const m=model();return JSON.stringify({objects:m.objects,studio:m.studio,type:m.type})}
function remember(){if(!S.current)return;U.undo.push(historySnapshot());if(U.undo.length>80)U.undo.shift();U.redo=[]}
function restore(json){doorPreviews.clear();const state=JSON.parse(json),m=model(),selected=U.selected;m.objects=state.objects;m.studio=state.studio;if(Object.hasOwn(state,'type'))m.type=state.type;else delete m.type;U.cat=m.studio.category in catalog?m.studio.category:'doccia';U.selected=state.objects.some(o=>o.id===selected)?selected:null;refresh(true);if(S.view==='cad'&&!$id('cadRoot')&&$id('page'))$id('page').innerHTML=cadPage()}
function undo(){if(!S.current||!U.undo.length||$id('cadRoot'))return false;U.redo.push(historySnapshot());restore(U.undo.pop());return true}
function redo(){if(!S.current||!U.redo.length||$id('cadRoot'))return false;U.undo.push(historySnapshot());restore(U.redo.pop());return true}
// Parent-first traversal. Reject cycles before recording history or changing any object.
function attachmentTree(objects,id){
 const children=new Map(),seen=new Set([id]),queue=[id],descendants=[];
 for(const o of objects){if(!o.attachTo)continue;if(!children.has(o.attachTo))children.set(o.attachTo,[]);children.get(o.attachTo).push(o)}
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])||[]){
  if(seen.has(child.id))return {error:'Collegamento ciclico o identificativo duplicato nell’assemblaggio'};
  seen.add(child.id);queue.push(child.id);descendants.push(child)
 }
 return {descendants,ids:seen}
}
// Deleting an attachment branch also removes every fitting whose secondary
// mount would otherwise point to a deleted pane, plus its own descendants.
function assemblyDeletionIds(objects,id){
 const tree=attachmentTree(objects,id);if(tree.error)return tree;
 const ids=new Set(tree.ids);
 let changed=true;
 while(changed){
  changed=false;
  for(const o of objects){
   if(ids.has(o.id)||!o.sharedMount||!ids.has(o.sharedMount.panelId))continue;
   const branch=attachmentTree(objects,o.id);if(branch.error)return branch;
   for(const member of branch.ids)if(!ids.has(member)){ids.add(member);changed=true}
  }
 }
 return {ids};
}

function push(a,kind,name,x,y,z,w,h,d,ext={}){a.push(object(kind,name,x,y,z,w,h,d,ext));return a[a.length-1]}
const VEC=(x,z)=>({x,z}),shift=(p,d,a)=>VEC(p.x+d.x*a,p.z+d.z*a);
function runStairs(c,describe=null){
 const a=[],steps=Math.max(4,Math.round(N(c.steps,12))),rise=Math.max(110,N(c.rise,175)),tread=Math.max(200,N(c.tread,285));
 const width=Math.max(650,N(c.width,1050)),railH=Math.max(900,N(c.railHeight,1050)),glassT=Math.max(6,N(c.thickness,12));
 const finish=c.finish||'wood',layout=c.layout||'straight',fix=c.fix||'borchie',half=width/2,well=220,slab=285;
 const wallSide=c.placement==='wall'?(layout==='straight'?-1:1):0;
 const requested=c.side==='left'?[-1]:c.side==='right'?[1]:[1,-1];
 const sides=requested.filter(side=>side!==wallSide);
 if(!sides.length&&wallSide)sides.push(-wallSide);
 const flights=[],railEnds=[],wallRuns=[];
 const recessed=fix==='profilo',slotWidth=Math.max(52,glassT+28),curbWidth=slotWidth+54;
 const rightCurb=recessed&&sides.includes(1)?curbWidth:0,leftCurb=recessed&&sides.includes(-1)?curbWidth:0;
 const walkingWidth=width-rightCurb-leftCurb;
 const walkOffset=(leftCurb-rightCurb)/2;
 const first=layout==='straight'?steps:Math.ceil(steps/2);
 function flight(name,start,dir,count,baseSteps){
  const normal=VEC(-dir.z,dir.x),length=count*tread,y0=baseSteps*rise,y1=(baseSteps+count)*rise;
  const middle=shift(shift(start,dir,length/2),normal,walkOffset),horizontal=dir.x!==0;
  const core=[],bottom=t=>Math.max(0,y0+t/tread*rise-slab);
  const landingCut=(slab-y0)*tread/rise;
  core.push([0,bottom(0)]);
  if(landingCut>0&&landingCut<length)core.push([landingCut,0]);
  core.push([length,bottom(length)],[length,y1-42]);
  for(let i=count-1;i>=0;i--){
   const top=(baseSteps+i+1)*rise;
   core.push([i*tread,top-42]);
   if(i)core.push([i*tread,top-rise-42]);
   const center=shift(shift(start,dir,(i+.5)*tread-3),normal,walkOffset);
   push(a,'stair',name+' · gradino '+(i+1),center.x,top-21,center.z,horizontal?tread+5:walkingWidth,42,horizontal?walkingWidth:tread+5,
    {finish,group:name,beveled:true,treadDirection:[dir.x,dir.z]});
  }
  push(a,'wall',name+' · struttura in calcestruzzo',middle.x,y1/2,middle.z,horizontal?length:walkingWidth,y1,horizontal?walkingWidth:length,
   {finish:'limestone',group:name,stairSection:{polygon:core,span:length,width:walkingWidth,angle:-Math.atan2(dir.z,dir.x)}});
  const end=shift(start,dir,length);
  const stepTop=t=>y0+Math.max(1,Math.min(count,Math.floor(t/tread)+1))*rise;
  flights.push({name,start,end,dir,normal,y0,y1,bottom,stepTop});
  return end;
 }
 const xStart=-first*tread/2,riseLevel=first*rise;
 const joint=flight('Rampa 1',VEC(xStart,0),VEC(1,0),first,0);
 const x0=joint.x,x1=x0+width,z1=half;
 let end=joint,upperDir=VEC(1,0);
 function deck(name,x,z,w,d,y,arrival=false){
  push(a,'wall',name+' · fascia',x,y-156,z,w,228,d,{finish:'limestone',group:name});
  push(a,'floor',name,x,y-21,z,w,42,d,{finish,group:name,beveled:true,stairArrival:arrival?[upperDir.x,upperDir.z]:undefined,stairWalls:arrival?wallRuns:undefined});
 }
 if(layout==='L'){
  deck('Pianerottolo',x0+half,0,width,width,riseLevel);
  upperDir=VEC(0,-1);
  end=flight('Rampa 2',VEC(x0+half,-half),upperDir,steps-first,first);
 }
 if(layout==='U'){
  deck('Pianerottolo',x0+half,-half-well/2,width,2*width+well,riseLevel);
  upperDir=VEC(-1,0);
  end=flight('Rampa 2',VEC(x0,-width-well),upperDir,steps-first,first);
 }
 const upperY=steps*rise,arrivalLength=1250,arrivalEnd=shift(end,upperDir,arrivalLength);
 const arrivalMiddle=shift(end,upperDir,arrivalLength/2);
 deck('Piano di arrivo',arrivalMiddle.x,arrivalMiddle.z,upperDir.x?arrivalLength:width,upperDir.x?width:arrivalLength,upperY,true);
 const fascia=fix==='borchie'||fix==='morsetti',offset=recessed?-curbWidth/2:fascia?glassT/2+22:-38;
 let guardIndex=0;
 function guard(name,p0,p1,y0,y1,lowest=()=>y0-270,extendStart=0,extendEnd=0,support=null,seat=null){
  const L=Math.hypot(p1.x-p0.x,p1.z-p0.z);
  if(L<35)return;
  // With the edge oriented along the perimeter its positive local Z points outside.
  const dir=VEC((p1.x-p0.x)/L,(p1.z-p0.z)/L),normal=VEC(-dir.z,dir.x);
  const start=shift(p0,normal,offset),slope=(y1-y0)/L,top=t=>y0+slope*t+railH;
  const lower=t=>recessed?y0+slope*t+34-16*Math.hypot(1,slope):fascia?Math.max(8,y0+slope*t-220):y0+slope*t+(support?rise+18:42);
  const angle=-Math.atan2(dir.z,dir.x)*180/Math.PI,tilt=Math.atan(slope)*180/Math.PI;
  const begin=-extendStart,finish=L+extendEnd,key='guard-'+guardIndex++,custom=c.cadGuards?.[key],gap=custom?.gap??10;
  const defaultCount=Math.max(1,Math.ceil((finish-begin)/Math.max(350,N(c.maxPanel,1100))));
  if(describe)describe({key,name,span:finish-begin,slope,angle,defaultCount});
  const count=custom?.panels?.length||defaultCount;
  const customWidths=custom?.panels?.map(p=>p.width);
  if(custom&&custom.panels.some(p=>!Number.isFinite(p.height)||p.height<=0))throw Error(name+': altezza non valida');
  if(custom&&(fix==='montanti'||count>50||count<1||!Number.isFinite(gap)||gap<0||customWidths.some(w=>!Number.isFinite(w)||w<=0)||Math.abs(customWidths.reduce((a,b)=>a+b,0)+gap*(count-1)-(finish-begin-gap))>.11))throw Error(name+': larghezze e giunti non corrispondono allo sviluppo disponibile');
  let cursor=begin+gap/2;
  if(recessed){
   const middle=(begin+finish)/2,span=finish-begin,datum=y0+slope*middle;
   const mid=shift(start,dir,middle),leftY=y0+slope*begin,rightY=y0+slope*finish;
   const strip=(part,z,w,bottomLeft,bottomRight,cap)=>{
    const center=shift(mid,normal,z),topLeft=leftY+cap,topRight=rightY+cap;
    const low=Math.min(bottomLeft,bottomRight),high=Math.max(topLeft,topRight),h=high-low;
    const origin=low+h/2,local=y=>y-origin+h/2;
    const shape=[[0,local(bottomLeft)],[span,local(bottomRight)],[span,local(topRight)],[0,local(topLeft)]];
    if(slope&&Math.min(leftY,rightY)<slab&&Math.max(leftY,rightY)>slab&&cap===3){
     shape.splice(1,0,[(slab-leftY)/slope,local(0)]);
    }
    push(a,'wall',part+' · '+name,center.x,origin,center.z,dir.x?span:w,h,dir.x?w:span,
     {stairCurb:true,stairSection:{polygon:shape,span,width:w,angle:angle*Math.PI/180},group:name,finish:'limestone'});
   };
   const baseLeft=support?Math.max(0,leftY-slab):leftY;
   const baseRight=support?Math.max(0,rightY-slab):rightY;
   strip('Cosciale · fondo della gola',0,curbWidth,baseLeft,baseRight,3);
   for(const side of [-1,1])strip('Cosciale · bordo della gola',side*(curbWidth+slotWidth)/4,(curbWidth-slotWidth)/2,leftY+3,rightY+3,66);
   const faceHeight=50,length=span*Math.hypot(1,slope);
   push(a,'profile','Profilo incassato · '+name,mid.x,datum+34,mid.z,length,faceHeight,slotWidth-4,
    {profileRole:'stairRecess',ry:angle,rz:tilt,group:name,glassThickness:glassT});
  }
  const posts=fix==='montanti'?Array.from({length:count+1},(_,i)=>{
   const t=Math.max(34,Math.min(L-34,begin+(finish-begin)*i/count));
   return seat?seat(t):t;
  }):null;
  if(c.handrail){
   const mid=shift(start,dir,(begin+finish)/2);
   push(a,'profile','Corrimano · '+name,mid.x,top((begin+finish)/2)+14,mid.z,(finish-begin)*Math.hypot(1,slope),32,32,
    {profileRole:'stairRail',ry:angle,rz:tilt,group:name,metalFinish:'satin'});
   for(const t of [begin,finish]){
    const p=shift(start,dir,t);
    const joint=railEnds.find(q=>Math.hypot(p.x-q.x,top(t)+14-q.y,p.z-q.z)<.2);
    if(joint&&!joint.connected){
     push(a,'profile','Raccordo corrimano',joint.x,joint.y,joint.z,32,32,32,{profileRole:'stairRailJoint',metalFinish:'satin',group:name});
     joint.connected=true;
    }else if(!joint)railEnds.push({...p,y:top(t)+14});
   }
  }
  for(let i=0;i<count;i++){
   const cornerInset=recessed?16*slope/Math.hypot(1,slope):0;
   const firstGap=i===0?Math.max(gap/2,cornerInset+2):gap/2;
   const lastGap=i===count-1?Math.max(gap/2,-cornerInset+2):gap/2;
   const spec=custom?.panels[i];
   const t0=spec?cursor:posts?posts[i]+23:begin+(finish-begin)*i/count+firstGap;
   const t1=spec?t0+spec.width:posts?posts[i+1]-23:begin+(finish-begin)*(i+1)/count-lastGap;
   if(spec)cursor=t1+gap;
   if(t1<=t0){if(spec)throw Error(name+': lastra con larghezza non valida');continue;}
   const pw=t1-t0,mid=shift(start,dir,(t0+t1)/2);
   const upper=t=>spec?y0+slope*t+spec.height:top(t);
   const base=Math.min(lower(t0),lower(t1)),height=Math.max(upper(t0),upper(t1))-base;
   const shape=[[0,lower(t0)-base]];
   const minimum=8,cut=slope?(220+minimum-y0)/slope:Infinity;
   if(fascia&&cut>t0&&cut<t1)shape.push([cut-t0,minimum-base]);
   shape.push([pw,lower(t1)-base],[pw,upper(t1)-base],[0,upper(t0)-base]);
   if(spec){const valid=window.VSGeometry.validate(shape);if(!valid.ok||upper(t0)<=lower(t0)||upper(t1)<=lower(t1))throw Error(name+' · lastra '+(i+1)+': sagoma non valida');}
   const glass=push(a,'glass',name+' · pannello '+(i+1),mid.x,base+height/2,mid.z,pw,height,glassT,
    {ry:angle,shape,group:name,finish:'clear',...(spec?{stairBinding:{key,index:i,t0,t1,slope,referenceHeight:spec.height},holes:[]}: {}),...(c.cadGuards?{stairAuto:true}: {})});
   if(spec&&fix==='borchie'){
    const qty=spec.bolts,item=spec.boltItem,diam=item?2*Number(item.cut_spec?.holes?.[0]?.r):spec.diameter,drop=spec.drop,edge=spec.inset;
    if(item&&(item.status!=='approved'||item.cut_spec?.holes?.length!==1||item.cut_spec.cutouts?.length||Math.abs(Number(item.cut_spec.holes[0].x))>.001||Math.abs(Number(item.cut_spec.holes[0].y))>.001||glassT<Number(item.glass_min)||glassT>Number(item.glass_max)))throw Error(name+': scheda borchia incompatibile con lo spessore o con il fissaggio centrato');
    if(!Number.isInteger(qty)||qty<0||qty>40||![diam,drop,edge].every(Number.isFinite)||diam<=0||drop<0||edge<0)throw Error(name+' · lastra '+(i+1)+': dati borchie non validi');
    if(qty&&pw<2*edge)throw Error(name+' · lastra '+(i+1)+': margine borchie superiore alla larghezza');
    const proposed=[];
    for(let j=0;j<qty;j++){
     const localX=qty===1?pw/2:edge+(pw-2*edge)*j/(qty-1),t=t0+localX,cy=y0+slope*t-drop,q=shift(start,dir,t);
     if(cy-lowest(t)<27||cy-lower(t)<26)throw Error(name+' · lastra '+(i+1)+': borchia '+(j+1)+' fuori dalla fascia di fissaggio; modifica quota o margine');
     const bolt=push(a,'accessory',item?item.name:'Borchia indicativa · '+name,q.x,cy,q.z,46,46,28,{accessoryType:'borchia',attachTo:glass.id,ry:angle,group:name,metalFinish:'satin',standOff:offset+glassT/2+.8,stairGenerated:true,stairBolt:true,...(item?{stairLibraryItem:item.id,technicalUnitPrice:Math.max(0,N(item.price)),standardAccessory:!!item.standard,technicalCode:item.code,technicalUpdatedAt:item.updated_at}: {})});
     proposed.push({x:localX,y:cy-base,r:diam/2,stairBoltId:bolt.id,...(item?{stairLibraryItem:item.id}: {})});
    }
    const check=window.VSGeometry.validate(shape,proposed);if(!check.ok)throw Error(name+' · lastra '+(i+1)+': '+check.error);
    glass.holes=proposed;glass.stairBaseline=JSON.stringify(proposed);
   }
   if(!spec&&(fix==='borchie'||fix==='morsetti'))for(const f of [.24,.76]){
    const t=t0+pw*f,q=shift(start,dir,t),surface=y0+slope*t;
    for(const drop of fix==='borchie'?[64,147]:[77]){
     const cy=surface-drop;
     if(cy-lowest(t)<27||cy-lower(t)<26)continue;
     push(a,'accessory',(fix==='borchie'?'Borchia':'Morsetto')+' · '+name,q.x,cy,q.z,46,46,28,{
      accessoryType:fix==='borchie'?'borchia':'morsetto',attachTo:glass.id,ry:angle,group:name,metalFinish:'satin',
      ...(fix==='borchie'?{standOff:offset+glassT/2+.8}:{}),
      ...(fix==='morsetti'?{stairClamp:true,standOff:offset-glassT/2}:{}),...(c.cadGuards?{stairGenerated:true}:{})
     });
    }
   }
  }
  if(posts)for(const [i,t] of posts.entries()){
   const q=shift(start,dir,t),floor=support?support(t):y0,head=top(t)+(c.handrail?0:9),height=head-floor;
   const jaws=[];
   for(const sign of [-1,1]){
    const adjacent=posts[i+sign];
    if(adjacent===undefined||Math.abs(adjacent-t)<48)continue;
    const along=t+sign*36;
    for(const y of [Math.max(lower(along)+69,floor+83),top(along)-119])jaws.push({sign,y:y-floor-height/2});
   }
   push(a,'profile','Montante · '+name,q.x,floor+height/2,q.z,38,height,38,
    {group:name,profileRole:'stairPost',ry:angle,postShape:c.postShape||'square',glassThickness:glassT,jaws});
  }
 }
 function flightEdge(f,side){
  const left=side<0,normal=VEC(f.normal.x*side,f.normal.z*side);
  const start=shift(left?f.end:f.start,normal,half),finish=shift(left?f.start:f.end,normal,half);
  const length=Math.hypot(f.end.x-f.start.x,f.end.z-f.start.z);
  const startTrim=left&&layout!=='straight'&&f===flights[0]?offset:0;
  const endTrim=left&&layout!=='straight'&&f===flights[1]?offset:0;
  const from=shift(start,f.dir,-startTrim),to=shift(finish,f.dir,endTrim);
  guard(f.name,from,to,left?f.y1:f.y0,left?f.y0:f.y1,
   t=>f.bottom(left?length-t-startTrim:t),0,0,t=>f.stepTop(left?length-t-startTrim:t),t=>{
    const real=left?length-t-startTrim:t,step=Math.max(0,Math.min(length/tread-1,Math.floor(real/tread)));
    const position=step*tread+Math.max(34,Math.min(tread-34,real-step*tread));
    return left?length-position-startTrim:position;
   });
 }
 function wallRun(start,end){
  wallRuns.push([start.x,start.z,end.x,end.z]);
 }
 if(wallSide){
  for(const f of flights){
   const distance=wallSide*half;
   if(wallSide>0)wallRun(shift(f.start,f.normal,distance),shift(f.end,f.normal,distance));
   else wallRun(shift(f.end,f.normal,distance),shift(f.start,f.normal,distance));
  }
  if(layout==='L'||layout==='U'){
   const outerZ=layout==='L'?-half:-width*1.5-well;
   wallRun(VEC(x0,z1),VEC(x1,z1));wallRun(VEC(x1,z1),VEC(x1,outerZ));
   if(layout==='U')wallRun(VEC(x1,outerZ),VEC(x0,outerZ));
  }
 }
 for(const f of flights)for(const side of sides)flightEdge(f,side);
 const levelEdge=(name,p0,p1,y,e0=0,e1=0)=>guard(name,p0,p1,y,y,()=>y-270,e0,e1);
 if(layout!=='straight'&&sides.includes(1)){
  const outerZ=layout==='L'?-half:-width*1.5-well;
  levelEdge('Pianerottolo · bordo esterno',VEC(x0,z1),VEC(x1,z1),riseLevel,0,offset);
  levelEdge('Pianerottolo · bordo di svolta',VEC(x1,z1),VEC(x1,outerZ),riseLevel,offset,layout==='U'?offset:0);
  if(layout==='U')levelEdge('Pianerottolo · secondo bordo',VEC(x1,outerZ),VEC(x0,outerZ),riseLevel,offset);
 }
 if(layout==='U'&&sides.includes(-1)){
  levelEdge('Pianerottolo · affaccio sul vano',VEC(x0,-half-well),VEC(x0,-half),riseLevel,-offset,-offset);
 }
 const upperNormal=VEC(-upperDir.z,upperDir.x);
 if(wallSide){
  const start=shift(end,upperNormal,wallSide*half),finish=shift(arrivalEnd,upperNormal,wallSide*half);
  if(wallSide>0)wallRun(start,finish);else wallRun(finish,start);
 }
 for(const side of sides){
  const normal=VEC(upperNormal.x*side,upperNormal.z*side),start=shift(end,normal,half),finish=shift(arrivalEnd,normal,half);
  levelEdge('Piano di arrivo',side>0?start:finish,side>0?finish:start,upperY);
 }
 return a;
}
function buildShower(add,[code,,layout,mechanism,width=1200,depth=900,returns]){
 const h=2050,wallHeight=2440,glass=8,wall=95;
 const corner=layout==='corner',curved=layout==='curved';
 const sideGlass=returns??(['angolo','doppia'].includes(layout)?1:0);
 const niche=!corner&&!curved&&layout!=='walkin'&&layout!=='angolo'&&layout!=='doppia';
 const front=depth/2;
 const frontFrame={x:0,z:front,ry:0,length:width};
 const rightFrame={x:width/2,z:0,ry:90,length:depth};
 const addWall=(name,x,z,w,d)=>add('wall',name,x,wallHeight/2,z,w,wallHeight,d,{finish:'tileSlate'});
 add('floor','Piatto doccia',0,-35,0,width,70,depth,{finish:'ceramic',beveled:!curved,trayRadius:curved?width:null,drainDetail:true,
  sealedSides:['rear',...(sideGlass===2||(corner&&sideGlass)?[]:['left']),...(niche&&!sideGlass?['right']:[])]});
 const back=addWall('Parete posteriore',0,-front-wall/2,width+2*wall,wall);
 back.showerFixture=true;
 if(sideGlass===2||(corner&&sideGlass))add('glass','Parete fissa sinistra',-width/2,h/2,0,depth,h,glass,{ry:90});
 else addWall('Parete sinistra',-width/2-wall/2,0,wall,depth);
 if(sideGlass>=1&&!corner)add('glass','Parete fissa destra',width/2,h/2,0,depth,h,glass,{ry:90});
 else if(niche)addWall('Parete destra',width/2+wall/2,0,wall,depth);

 function panel(frame,name,along,length,inset=0,options={}){
  const [x,,z]=panelVector(frame,along,0,inset);
  return add('glass',name,frame.x+x,h/2,frame.z+z,length,h,glass,{ry:frame.ry,...options});
 }
 function handle(leaf,along){
  const [x,,z]=panelVector(leaf,along,0,0);
  add('accessory','Maniglia',leaf.x+x,1050,leaf.z+z,28,190,38,{ry:leaf.ry,accessoryType:'maniglia',attachTo:leaf.id});
 }
 function rail(frame){
  const [x,,z]=panelVector(frame,0,0,-7);
  add('profile','Binario superiore',frame.x+x,h+16,frame.z+z,frame.length,32,45,{ry:frame.ry});
  const [bx,,bz]=panelVector(frame,0,0,-5);
  add('profile','Guida inferiore',frame.x+bx,2,frame.z+bz,frame.length,4,28,{ry:frame.ry,profileRole:'shoe'});
 }
 function sliding(frame,direction,double=false){
  const segment=frame.length/(double?4:2);
  const travel=segment-14;
  panel(frame,'Vetro fisso '+(direction<0?'sinistro':'destro'),direction*(frame.length/2-segment/2),segment-6);
  const leaf=panel(frame,'Anta scorrevole '+(direction<0?'sinistra':'destra'),direction*(frame.length/2-1.5*segment),segment+8,-14,
   {openingType:'slide',openingSide:direction,slideTravel:travel,interiorTrack:true});
  handle(leaf,-direction*(segment/2-65));
  for(const fraction of [-.3,.3]){
   const [x,,z]=panelVector(leaf,leaf.w*fraction,0,0);
   add('accessory','Carrello doccia',leaf.x+x,h-3,leaf.z+z,24,19,15,
    {ry:leaf.ry,accessoryType:'roller',attachTo:leaf.id,visualDetail:true});
  }
 }
 if(curved){
  const radius=width;
  const midpoint=radius/Math.sqrt(2);
  for(const [name,y,section] of [['Binario curvo',h+14,28],['Guida curva inferiore',2,4]]){
   add('profile',name,-width/2+midpoint,y,-front+midpoint,radius*Math.PI/2,section,32,
    {curve:{x:-width/2,z:-front,radius:radius-7,start:0,end:90},profileRole:'curvedRail'});
  }
  for(const [i,[start,end]] of [[0,22.5],[22.5,45],[45,67.5],[67.5,90]].entries()){
   const moving=i===1||i===2,arcRadius=radius-(moving?14:0),mid=(start+end)*Math.PI/360;
   const x=-width/2+arcRadius*Math.cos(mid),z=-front+arcRadius*Math.sin(mid);
   const curve={x:-width/2,z:-front,radius:arcRadius,start,end};
   const leaf=add('glass',moving?'Anta curva '+i:'Vetro curvo fisso '+(i+1),x,h/2,z,arcRadius*(end-start)*Math.PI/180,h,glass,
    {curve,openingType:moving?'curve':'fixed',openingSide:i===1?-1:1,ry:-mid*180/Math.PI+90});
   if(moving)handle(leaf,0);
  }
 }else if(corner){
  sliding(frontFrame,-1);
  sliding(rightFrame,1);
  rail(frontFrame);rail(rightFrame);
 }else if(mechanism==='doubleSlide'){
  sliding(frontFrame,-1,true);sliding(frontFrame,1,true);rail(frontFrame);
 }else if(mechanism==='scorrevole'||mechanism==='sliding'){
  sliding(frontFrame,-1);rail(frontFrame);
 }else if(mechanism==='fold'){
  const root=panel(frontFrame,'Anta pieghevole · lato muro',-width/4,width/2-4,0,{openingType:'fold',openingSide:-1,foldSpan:width/2});
  const leaf=panel(frontFrame,'Anta pieghevole · lato maniglia',width/4,width/2-4,0,{foldRoot:root.id});
  root.foldPartner=leaf.id;
  for(const y of [340,h-340])add('accessory','Cerniera centrale',0,y,front+7,34,54,14,{accessoryType:'foldJoint',attachTo:root.id,visualDetail:true});
  handle(leaf,width/4-70);
 }else if(layout==='walkin'){
  const pane=panel(frontFrame,'Vetro walk-in',-width/6,width*2/3);
  add('profile','Profilo base walk-in',pane.x,7,pane.z,pane.w,14,24,{profileRole:'shoe'});
  add('profile','Profilo a parete',-width/2+9,h/2,front,20,h,29,{profileRole:'jamb'});
  add('profile','Tirante a parete',pane.x+pane.w*.35,h-45,0,depth,17,17,{ry:90,profileRole:'brace'});
 }else{
  const paired=layout==='doppia';
  const length=paired||layout==='angolo'?width/2:width;
  if(layout==='angolo')panel(frontFrame,'Vetro fisso sinistro',-width/4,length-8);
  const sides=paired?[-1,1]:[layout==='angolo'?1:-1];
  for(const side of sides){
   const leaf=panel(frontFrame,paired?'Anta '+(side<0?'sinistra':'destra'):'Anta battente',paired||layout==='angolo'?side*width/4:0,length-(niche?18:8),0,{openingType:'swing',openingSide:side});
   handle(leaf,-side*(length/2-70));
  }
 }
}
function runDoorCad(cfg){
 const a=[],G=window.VSGeometry,{width,height,thickness,wallDepth,bottomGap,gap,panels,profile}=cfg;
 if(![width,height,thickness,wallDepth,bottomGap,gap].every(Number.isFinite)||width<300||width>6000||height<300||height>4000||thickness<1||thickness>100||wallDepth<40||wallDepth>1000||bottomGap<0||gap<0||!Array.isArray(panels)||!panels.length||panels.length>12)throw Error('Dimensioni porta non valide');
 if(panels.some(p=>!Number.isFinite(p.width)||p.width<=0||!Number.isFinite(p.height)||p.height<=0||p.height+bottomGap>height||!['fixed','swing','slide'].includes(p.role))||Math.abs(panels.reduce((s,p)=>s+p.width,0)+gap*panels.length-width)>.11)throw Error('Larghezze, altezze e giunti non corrispondono al vano');
 if(!panels.some(p=>p.role!=='fixed'))throw Error('Inserisci almeno un’anta apribile');
 if(profile&&gap<6)throw Error('Giunto insufficiente per i riferimenti del telaio');
 const add=(k,n,x,y,z,w,h,d,o={})=>push(a,k,n,x,y,z,w,h,d,o);
 const surround=Math.max(310,...panels.filter(p=>p.role==='slide').map(p=>p.width+100));
 for(const side of [-1,1]){
  add('wall',side<0?'Spalletta sinistra':'Spalletta destra',side*(width+surround)/2,(height+300)/2,0,surround,height+300,wallDepth,{finish:'concrete'});
  if(profile)add('profile',side<0?'Stipite sinistro':'Stipite destro',side*(width/2+14),height/2,0,28,height,wallDepth,{profileRole:'jamb'});
 }
 add('wall','Architrave',0,height+150,0,width,300,wallDepth,{finish:'concrete'});
 if(profile)add('profile','Traverso superiore',0,height+10,0,width,20,wallDepth,{profileRole:'header'});
 let cursor=-width/2+gap/2;
 for(const [i,p] of panels.entries()){
  const x=cursor+p.width/2,t0=cursor+width/2,t1=t0+p.width,shape=[[0,0],[p.width,0],[p.width,p.height],[0,p.height]];
  if(p.role!=='fixed'&&(p.width<250||![-1,1].includes(p.side)||gap<4))throw Error('Anta '+(i+1)+': larghezza, verso o giunto non valido');
  const sliding=p.role==='slide',z=sliding?-(wallDepth/2+thickness/2+25):0;
  if(sliding&&((p.side===-1&&i!==0)||(p.side===1&&i!==panels.length-1)))throw Error('Anta scorrevole '+(i+1)+': per lo scorrimento esterno deve trovarsi all’estremità del vano');
  const valid=G.validate(shape);if(!valid.ok)throw Error(valid.error);
  const pane=add('glass',(p.role==='fixed'?'Fisso laterale ':sliding?'Anta scorrevole ':'Anta battente ')+(i+1),x,bottomGap+p.height/2,z,p.width,p.height,thickness,{shape,holes:[],doorBinding:{key:'front',index:i,t0,t1,slope:0,referenceHeight:bottomGap+p.height},glassMaterial:p.material||'clear',openingType:p.role,openingSide:p.side,slideTravel:sliding?p.width-20:undefined,interiorTrack:sliding,stairBaseline:'[]'});
  if(p.role!=='fixed'&&p.handle)add('accessory','Maniglia indicativa',x-p.side*(p.width/2-65),bottomGap+Math.min(1050,p.height/2),z,26,180,35,{attachTo:pane.id,accessoryType:'maniglia',stairGenerated:true});
  if(sliding){
   const travel=pane.slideTravel;
   add('profile','Binario indicativo · '+pane.name,x+p.side*travel/2,bottomGap+p.height+22,z,p.width+travel+40,40,44,{profileRole:'header'});
   add('profile','Guida inferiore indicativa',x+p.side*(p.width/2-20),2,z,32,4,24,{profileRole:'shoe'});
   for(const f of [-.3,.3])add('accessory','Carrello indicativo',x+p.width*f,bottomGap+p.height+2,z,26,25,18,{attachTo:pane.id,accessoryType:'roller',stairGenerated:true});
  }else if(p.role==='fixed'&&profile)add('profile','Profilo base · '+pane.name,x,7,0,p.width,14,24,{profileRole:'shoe'});
  cursor+=p.width+gap;
 }
 return a;
}
function buildInteriorDoor(add,kind,fix){
 const sliding=kind==='scorrevole',folding=kind==='libro',paired=fix==='doppia';
 const width=paired&&!folding?1600:950,height=2150,count=paired?2:1;
 const panelWidth=width/count,railHeight=height+20,wallDepth=120;
 const frameZ=0,panelZ=sliding?-(wallDepth/2+55):frameZ;
 const surroundDepth=sliding?width/count+80:310;
 for(const side of [-1,1]){
  add('wall',side<0?'Spalletta sinistra':'Spalletta destra',side*(width+surroundDepth)/2,(height+300)/2,frameZ,surroundDepth,height+300,wallDepth,{finish:'concrete'});
  add('profile',side<0?'Stipite sinistro':'Stipite destro',side*(width/2+14),height/2,frameZ,30,height,72,{profileRole:'jamb'});
 }
 add('wall','Architrave',0,height+150,frameZ,width,300,wallDepth,{finish:'concrete'});
 add('profile','Traverso superiore',0,height+10,frameZ,width,22,72,{profileRole:'header'});
 if(sliding){
  const trackLength=width*2+32;
  const trackX=paired?0:-width/2;
  add('profile','Guida superiore',trackX,railHeight,panelZ,trackLength,40,44);
  const guideX=paired?[-width/2,width/2]:[-width/2];
  for(const x of guideX){
   add('profile','Base guida a pavimento',x,2,panelZ,32,4,24);
   for(const side of [-1,1])add('profile','Sponda guida a pavimento',x,8,panelZ+side*9,32,12,4);
  }
 }
 const leaves=[];
 for(let i=0;i<count;i++){
  const side=i===0?-1:1,x=-width/2+panelWidth*(i+.5);
  const opening=folding?(i===0?'fold':null):sliding?'slide':'swing';
  const leaf=add('glass',sliding?'Anta scorrevole '+(i+1):'Anta '+(i+1),x,height/2+3,panelZ,panelWidth-6,height-14,10,
   {openingType:opening,openingSide:side,slideTravel:sliding?panelWidth-72:undefined});
  leaves.push(leaf);
  if(sliding)for(const offset of [-.32,.32]){
   add('accessory','Carrello anta',x+panelWidth*offset,height+1,panelZ,26,25,18,{accessoryType:'roller',attachTo:leaf.id});
  }
  if(folding&&i===0)continue;
  const handleX=x+(folding?1:-side)*(panelWidth/2-70);
  add('accessory','Maniglia',handleX,1050,panelZ,26,205,38,{accessoryType:'maniglia',attachTo:leaf.id});
 }
 if(folding){
  const [root,leaf]=leaves;
  root.foldSpan=panelWidth;
  root.foldPartner=leaf.id;
  leaf.foldRoot=root.id;
  for(const y of [375,height-375])add('accessory','Cerniera centrale',0,y,panelZ+8,34,54,14,{accessoryType:'foldJoint',attachTo:root.id,visualDetail:true});
 }
}
function buildBalustrade(add,kind,fix){
 const width=3040,depth=980,height=1100,edge=depth/2,count=4;
 add('floor','Soletta in calcestruzzo',0,-137,-12,width+90,216,depth-24,{finish:'concrete'});
 add('floor','Fascia in pietra',0,-126,edge-14,width+90,230,28,{finish:'limestone',beveled:true});
 add('floor','Copertina in pietra',0,-24,0,width+108,27,depth+28,{finish:'limestone',beveled:true});
 for(let i=0;i<8;i++)add('floor','Listone '+(i+1),0,-7,-depth/2+25+(i+.5)*116,width+22,14,111,{finish:'deckWood',beveled:true});
 const buildRun=(frame,n,span)=>{
  const step=span/n;
  const place=(kind,name,along,y,normal,w,h,d,extra={})=>{
   const [dx,,dz]=panelVector(frame,along,0,normal);
   return add(kind,name,frame.x+dx,y,frame.z+dz,w,h,d,{ry:frame.ry,...extra});
  };
  const fascia=fix==='borchie',shoe=fix==='profilo',post=fix==='montanti'||fix==='morsetti';
  const glassBottom=fascia?-195:shoe?8:20;
  const glassTop=height-24;
  for(let i=0;i<n;i++){
   const x=step*(i+.5)-span/2;
   const pane=place('glass','Vetro '+frame.label+' '+(i+1),x,(glassTop+glassBottom)/2,fascia?28:0,step-(post?48:12),glassTop-glassBottom,12);
   if(fascia)for(const offset of [-.3,.3])for(const y of [-161,-60]){
    place('accessory','Borchia frontale',x+offset*step,y,35,48,48,36,{accessoryType:'borchia',attachTo:pane.id,standOff:38});
   }
   if(fix==='morsetti')for(const side of [-1,1])for(const y of [150,850]){
    place('accessory','Morsetto laterale',x+side*(pane.w/2-19),y,0,38,48,26,{accessoryType:'morsetto',attachTo:pane.id});
   }
  }
  if(shoe)place('profile','Profilo base continuo',0,31,0,span,62,56,{profileRole:'shoe',metalFinish:'satin'});
  if(post)for(let i=0;i<=n;i++){
   if(i===0&&frame.sharedCorner)continue;
   place('profile','Montante con piastra '+(i+1),step*i-span/2,glassTop/2,0,38,glassTop,46,{profileRole:'post',metalFinish:'satin'});
  }
  place('profile','Corrimano',0,height-8,fascia?28:0,span+16,32,42,{metalFinish:'satin'});
 };
 buildRun({x:0,z:edge,ry:0,label:'frontale'},count,width);
 if(kind==='corner')buildRun({x:width/2,z:edge-depth*.5,ry:90,label:'laterale',sharedCorner:true},2,depth);
}
// Parametric balcony uses its own mounting datum, not the prebuilt glass slots.
function runBalustradeCad(cfg){
 const a=[],G=window.VSGeometry,{width,depth,height,thickness,layout,fix}=cfg;
 if(![width,depth,height,thickness].every(Number.isFinite)||width<100||depth<100||height<100||thickness<1||thickness>100||!['linear','corner'].includes(layout)||!['borchie','profilo','montanti','morsetti'].includes(fix))throw Error('Dimensioni o configurazione parapetto non valide');
 const add=(k,n,x,y,z,w,h,d,o={})=>push(a,k,n,x,y,z,w,h,d,o);
 add('floor','Soletta in calcestruzzo',0,-137,-12,width+90,216,depth-24,{finish:'concrete'});
 add('floor','Fascia in pietra',0,-126,depth/2-14,width+90,230,28,{finish:'limestone',beveled:true});
 add('floor','Copertina in pietra',0,-24,0,width+108,27,depth+28,{finish:'limestone',beveled:true});
 const rows=Math.max(1,Math.ceil(depth/120));for(let i=0;i<rows;i++)add('floor','Listone '+(i+1),0,-7,-depth/2+(i+.5)*depth/rows,width+22,14,depth/rows-3,{finish:'deckWood',beveled:true});
 const fascia=fix==='borchie',shoe=fix==='profilo',post=fix==='montanti'||fix==='morsetti',bottom=fascia?-195:shoe?8:20;
 const frames=[{key:'front',name:'Frontale',span:width,x:0,z:depth/2,ry:0}];
 if(layout==='corner')frames.push({key:'side',name:'Laterale',span:depth,x:width/2,z:0,ry:90});
 for(const frame of frames){
  const detail=cfg.runs?.[frame.key],gap=detail?.gap,panels=detail?.panels;
  if(!Array.isArray(panels)||!panels.length||panels.length>50||!Number.isFinite(gap)||gap<0||(post&&gap<40)||panels.some(p=>!Number.isFinite(p.width)||p.width<=0||!Number.isFinite(p.height)||p.height<=bottom)||Math.abs(panels.reduce((s,p)=>s+p.width,0)+gap*panels.length-frame.span)>.11)throw Error(frame.name+': larghezze e giunti devono coprire lo sviluppo disponibile'+(post?' (giunto minimo indicativo 40 mm)':''));
  if(layout==='corner'&&gap<thickness+2)throw Error(frame.name+': lascia almeno spessore + 2 mm di giunto per la svolta; verifica comunque le interferenze');
  const place=(kind,name,along,y,normal,w,h,d,extra={})=>{const [dx,,dz]=panelVector(frame,along,0,normal);return add(kind,name,frame.x+dx,y,frame.z+dz,w,h,d,{ry:frame.ry,...extra})};
  let cursor=-frame.span/2+gap/2;
  for(const [i,p] of panels.entries()){
   const t0=cursor+frame.span/2,t1=t0+p.width,center=cursor+p.width/2,h=p.height-bottom,shape=[[0,0],[p.width,0],[p.width,h],[0,h]];
   const panel=place('glass',frame.name+' · lastra '+(i+1),center,bottom+h/2,fascia?28:0,p.width,h,thickness,{shape,holes:[],balustradeBinding:{key:frame.key,index:i,t0,t1,slope:0,referenceHeight:p.height},glassMaterial:p.material||'clear'});
   if(fascia){
    if(!Number.isInteger(p.bolts)||p.bolts<0||p.bolts>40||![p.diameter,p.inset,p.drop].every(Number.isFinite)||p.diameter<=0||p.inset<0||p.drop<0||(p.bolts>1&&p.width<2*p.inset))throw Error(panel.name+': dati borchie non validi');
    for(let j=0;j<p.bolts;j++){
     const x=p.bolts===1?p.width/2:p.inset+(p.width-2*p.inset)*j/(p.bolts-1),y=-p.drop;
     if(y<-190||y>-25)throw Error(panel.name+': borchia fuori dalla fascia indicativa di fissaggio');
     const bolt=place('accessory','Borchia indicativa · '+panel.name,cursor+x,y,28+thickness/2+.8,46,46,28,{attachTo:panel.id,accessoryType:'borchia',metalFinish:'satin',standOff:28+thickness/2+.8,stairGenerated:true,stairBolt:true});
     panel.holes.push({x,y:y-bottom,r:p.diameter/2,stairBoltId:bolt.id});
    }
   }
   if(fix==='morsetti')for(const sign of [-1,1])for(const y of [bottom+Math.min(130,h/4),p.height-Math.min(130,h/4)])place('accessory','Morsetto indicativo',center+sign*(p.width/2-19),y,0,38,48,26,{attachTo:panel.id,accessoryType:'morsetto',stairGenerated:true});
   const valid=G.validate(shape,panel.holes);if(!valid.ok)throw Error(panel.name+': '+valid.error);
   panel.stairBaseline=JSON.stringify(panel.holes);
   cursor+=p.width+gap;
  }
  if(shoe)place('profile','Profilo base continuo · '+frame.name,0,31,0,frame.span,62,56,{profileRole:'shoe',metalFinish:'satin'});
  if(post){let station=-frame.span/2;for(let i=0;i<=panels.length;i++){if(!(frame.key==='side'&&i===0))place('profile','Montante · '+frame.name,station,height/2,0,38,height,46,{profileRole:'post',metalFinish:'satin'});if(i<panels.length)station+=panels[i].width+gap}}
  if(cfg.handrail){if(panels.some(p=>Math.abs(p.height-height)>.01))throw Error(frame.name+': corrimano continuo richiede altezze uguali');place('profile','Corrimano · '+frame.name,0,height+16,fascia?28:0,frame.span,32,42,{metalFinish:'satin'})}
 }
 return a;
}
function buildFasciaBalustrade(add){
 const width=2460,depth=960,edge=depth/2,deck=270,glassThickness=12,paneDepth=edge+31,paneHeight=1330;
 add('floor','Soletta',0,114,-14,width,228,depth-28,{finish:'concrete'});
 add('floor','Rivestimento frontale',0,118,edge-14,width,236,28,{finish:'limestone',beveled:true});
 add('floor','Copertina perimetrale',0,247,0,width+20,30,depth+24,{finish:'limestone',beveled:true});
 const board=114;
 for(let i=0;i<8;i++)add('floor','Listone '+(i+1),0,deck-4,-depth/2+20+board*(i+.5),width-95,16,board-4,{finish:'deckWood',beveled:true});
 for(const direction of [-1,1]){
  const x=direction*width/4;
  const pane=add('glass',direction<0?'Vetro sinistro':'Vetro destro',x,30+paneHeight/2,paneDepth,width/2-12,paneHeight,glassThickness,{finish:'clear'});
  for(const offset of [-.32,.32])for(const y of [78,198]){
   add('accessory','Borchia frontale',x+offset*pane.w,y,paneDepth+glassThickness/2,48,48,36,
    {accessoryType:'borchia',attachTo:pane.id,standOff:40,metalFinish:'satin'});
  }
 }
}
function runStorefrontCad(cfg){
 const a=[],G=window.VSGeometry,{width,depth,height,thickness,layout}=cfg;
 if(![width,depth,height,thickness].every(Number.isFinite)||width<300||width>30000||depth<300||depth>30000||height<300||height>6000||thickness<1||thickness>100||!['linear','corner'].includes(layout))throw Error('Dimensioni vetrata non valide');
 const add=(k,n,x,y,z,w,h,d,o={})=>push(a,k,n,x,y,z,w,h,d,o);
 add('floor','Soglia in pietra',0,-32,layout==='corner'?-depth/2:0,width+180,64,(layout==='corner'?depth:180)+170,{finish:'limestone',beveled:true});
 const frames=[{key:'front',name:'Frontale',span:width,x:0,z:0,ry:0}];
 if(layout==='corner')frames.push({key:'side',name:'Laterale',span:depth,x:width/2,z:-depth/2,ry:90});
 for(const frame of frames){
  const detail=cfg.runs?.[frame.key],gap=detail?.gap,panels=detail?.panels,profile=cfg.profile===true;
  if(!Array.isArray(panels)||!panels.length||panels.length>50||!Number.isFinite(gap)||gap<0||(profile&&gap<30)||panels.some(p=>!Number.isFinite(p.width)||p.width<=0||!Number.isFinite(p.height)||p.height<=0||p.height>height-20||!['fixed','swing'].includes(p.role))||Math.abs(panels.reduce((s,p)=>s+p.width,0)+gap*panels.length-frame.span)>.11)throw Error(frame.name+': misure, giunti o tipologia lastra non validi');
  if(layout==='corner'&&gap<thickness+2)throw Error(frame.name+': giunto angolare insufficiente');
  const place=(kind,name,along,y,normal,w,h,d,extra={})=>{const [dx,,dz]=panelVector(frame,along,0,normal);return add(kind,name,frame.x+dx,y,frame.z+dz,w,h,d,{ry:frame.ry,...extra})};
  let cursor=-frame.span/2+gap/2;
  for(const [i,p] of panels.entries()){
   const t0=cursor+frame.span/2,t1=t0+p.width,center=cursor+p.width/2,bottom=20,shape=[[0,0],[p.width,0],[p.width,p.height],[0,p.height]];
   if(p.role==='swing'&&(p.width<300||![-1,1].includes(p.side)||gap<6))throw Error(frame.name+' · anta '+(i+1)+': larghezza, verso o giunto non valido');
   const valid=G.validate(shape);if(!valid.ok)throw Error(valid.error);
   const panel=place('glass',frame.name+' · '+(p.role==='swing'?'Anta ':'Fisso ')+(i+1),center,bottom+p.height/2,0,p.width,p.height,thickness,{shape,holes:[],storefrontBinding:{key:frame.key,index:i,t0,t1,slope:0,referenceHeight:bottom+p.height},glassMaterial:p.material||'clear',openingType:p.role,openingSide:p.side,stairBaseline:'[]'});
   if(p.role==='swing'&&p.handle){const x=-p.side*(p.width/2-65),y=Math.min(1050,bottom+p.height/2);place('accessory','Maniglia indicativa',center+x,y,thickness/2,25,180,35,{attachTo:panel.id,accessoryType:'maniglia',stairGenerated:true})}
   cursor+=p.width+gap;
  }
  if(profile){
   let station=-frame.span/2;
   for(let i=0;i<=panels.length;i++){if(!(frame.key==='side'&&i===0))place('profile','Montante · '+frame.name,station,height/2,0,30,height,54,{profileRole:'glazingPost',metalFinish:'black'});if(i<panels.length)station+=panels[i].width+gap}
   place('profile','Traverso superiore · '+frame.name,0,height-10,0,frame.span,32,52,{profileRole:'header',metalFinish:'black'});
   // Individual bottom rails leave the door opening unobstructed.
   for(const p of a.filter(o=>o.storefrontBinding?.key===frame.key&&o.openingType==='fixed'))place('profile','Profilo base · '+p.name,(p.storefrontBinding.t0+p.storefrontBinding.t1)/2-frame.span/2,10,0,p.w,24,48,{profileRole:'shoe',metalFinish:'black'});
  }
 }
 return a;
}
// Shower datum: tray top Y=0, each glass side has its own local horizontal axis.
function runShowerCad(cfg){
 const a=[],G=window.VSGeometry,{width,depth,height,thickness,layout}=cfg;
 if(![width,depth,height,thickness].every(Number.isFinite)||width<300||width>6000||depth<300||depth>6000||height<300||height>4000||thickness<1||thickness>100||!['niche','corner','three','walkin'].includes(layout))throw Error('Dimensioni doccia non valide');
 const add=(k,n,x,y,z,w,h,d,o={})=>push(a,k,n,x,y,z,w,h,d,o),front=depth/2,wall=95,wallH=Math.max(2440,height+200);
 add('floor','Piatto doccia',0,-35,0,width,70,depth,{finish:'ceramic',beveled:true,drainDetail:true,sealedSides:['rear',...(layout==='three'?[]:['left']),...(layout==='niche'?['right']:[])]});
 add('wall','Parete posteriore',0,wallH/2,-front-wall/2,width+2*wall,wallH,wall,{finish:'tileSlate',showerFixture:true});
 if(layout!=='three')add('wall','Parete sinistra',-width/2-wall/2,wallH/2,0,wall,wallH,depth,{finish:'tileSlate'});
 if(layout==='niche')add('wall','Parete destra',width/2+wall/2,wallH/2,0,wall,wallH,depth,{finish:'tileSlate'});
 const frames=[{key:'front',name:'Frontale',span:width,x:0,z:front,ry:0}];
 if(['corner','three'].includes(layout))frames.push({key:'right',name:'Laterale destro',span:depth,x:width/2,z:0,ry:90});
 if(layout==='three')frames.push({key:'left',name:'Laterale sinistro',span:depth,x:-width/2,z:0,ry:-90});
 for(const frame of frames){
  const detail=cfg.runs?.[frame.key],gap=detail?.gap,panels=detail?.panels,bottom=cfg.bottomGap;
  if(!Array.isArray(panels)||!panels.length||panels.length>20||!Number.isFinite(gap)||gap<0||!Number.isFinite(bottom)||bottom<0||bottom>100||panels.some(p=>!Number.isFinite(p.width)||p.width<=0||!Number.isFinite(p.height)||p.height<=0||p.height+bottom>height||!['fixed','swing','slide'].includes(p.role)))throw Error(frame.name+': misure o tipologia lastra non valide');
  const occupied=panels.reduce((s,p)=>s+p.width,0)+gap*panels.length;
  if(layout==='walkin'?occupied>frame.span+.11:Math.abs(occupied-frame.span)>.11)throw Error(frame.name+': larghezze e giunti non corrispondono allo sviluppo');
  if(['corner','three'].includes(layout)&&gap<thickness+2)throw Error(frame.name+': giunto angolare insufficiente');
  if(layout==='walkin'&&panels.some(p=>p.role!=='fixed'))throw Error('Walk-in: usa soltanto vetri fissi');
  const place=(kind,name,along,y,normal,w,h,d,extra={})=>{const [dx,,dz]=panelVector(frame,along,0,normal);return add(kind,name,frame.x+dx,y,frame.z+dz,w,h,d,{ry:frame.ry,...extra})};
  let cursor=-frame.span/2+gap/2;
  for(const [i,p] of panels.entries()){
   const t0=cursor+frame.span/2,t1=t0+p.width,center=cursor+p.width/2,shape=[[0,0],[p.width,0],[p.width,p.height],[0,p.height]];
   if(p.role!=='fixed'&&(p.width<250||![-1,1].includes(p.side)||gap<4))throw Error(frame.name+' · anta '+(i+1)+': larghezza, verso o giunto non valido');
   let travel=0,normal=0;
   if(p.role==='slide'){
    const adjacent=panels[i+p.side];
    if(!adjacent||adjacent.role!=='fixed'||adjacent.height+0.01<p.height)throw Error(frame.name+' · anta '+(i+1)+': serve un fisso adiacente nel verso di scorrimento');
    travel=Math.min(p.width+gap,adjacent.width+gap)-Math.max(20,thickness*2);
    if(travel<=0)throw Error(frame.name+': corsa scorrevole insufficiente');
    normal=-p.side*0-(thickness+8);
   }
   const valid=G.validate(shape);if(!valid.ok)throw Error(valid.error);
   const panel=place('glass',frame.name+' · '+(p.role==='fixed'?'Fisso ':p.role==='slide'?'Scorrevole ':'Battente ')+(i+1),center,bottom+p.height/2,normal,p.width,p.height,thickness,{shape,holes:[],showerBinding:{key:frame.key,index:i,t0,t1,slope:0,referenceHeight:bottom+p.height},glassMaterial:p.material||'clear',openingType:p.role,openingSide:p.side,interiorTrack:p.role==='slide',slideTravel:travel,stairBaseline:'[]'});
   if(p.role!=='fixed'&&p.handle){const x=-p.side*(p.width/2-65),y=bottom+Math.min(1050,p.height/2);place('accessory','Maniglia indicativa',center+x,y,normal+thickness/2,28,180,35,{attachTo:panel.id,accessoryType:'maniglia',stairGenerated:true})}
   if(p.role==='fixed'&&cfg.profile)place('profile','Profilo base · '+panel.name,center,7,0,p.width,14,24,{profileRole:'shoe'});
   cursor+=p.width+gap;
  }
  if(panels.some(p=>p.role==='slide')){
   const h=Math.max(...panels.map(p=>p.height))+bottom;
   place('profile','Binario superiore indicativo · '+frame.name,0,h+16,-(thickness+8)/2,frame.span,32,45,{profileRole:'header'});
   place('profile','Guida inferiore indicativa · '+frame.name,0,2,-(thickness+8)/2,frame.span,4,28,{profileRole:'shoe'});
  }
 }
 return a;
}
function buildStorefront(add,kind,count){
 const width=3600,height=2450,sideDepth=1050;
 const base=kind==='angolo'?sideDepth:180;
 add('floor','Soglia in pietra',0,-32,-base/2,width+180,64,base+170,{finish:'limestone',beveled:true});
 function framing(frame,panelCount,doorIndex=-1,sharedCorner=false){
  const {x,z,ry,length}=frame,paneWidth=length/panelCount;
  const place=(kind,name,along,y,normal,w,h,d,props={})=>{
   const [dx,,dz]=panelVector(frame,along,0,normal);
   return add(kind,name,x+dx,y,z+dz,w,h,d,{ry,...props});
  };
  for(let i=0;i<panelCount;i++){
   const along=-length/2+paneWidth*(i+.5),door=i===doorIndex;
   const panel=place('glass',door?'Porta ingresso':'Pannello fisso '+(i+1),along,height/2,0,paneWidth-24,height-44,12,
    {openingType:door?'swing':'fixed',openingSide:-1});
   if(door)place('accessory','Maniglia ingresso',along+paneWidth*.34,1050,0,25,220,35,{accessoryType:'maniglia',attachTo:panel.id});
  }
  for(let i=sharedCorner?1:0;i<=panelCount;i++)place('profile','Montante '+(i+1),-length/2+paneWidth*i,height/2,0,30,height,54,{metalFinish:'black',profileRole:'glazingPost'});
  place('profile','Traverso superiore',0,height-10,0,length+30,32,52,{metalFinish:'black',profileRole:'header'});
  place('profile','Profilo base',0,10,0,length+30,24,48,{metalFinish:'black',profileRole:'shoe'});
 }
 framing({x:0,z:0,ry:0,length:width},count,kind==='ingresso'?1:-1);
 if(kind==='angolo')framing({x:width/2,z:-sideDepth/2,ry:90,length:sideDepth},1,-1,true);
}
function buildMirror(add,kind){
 const width=1100,height=kind==='circolare'?width:1700;
 add('wall','Parete rivestita',0,1050,-64,2200,2100,96,{finish:'limestone',beveled:true});
 const mirror=add('mirror','Specchio',0,1050,0,width,height,6,{mirrorDetail:true});
 if(kind==='rettangolo'||kind==='rettangolare')return;
 const r=width/2,b=Math.tan(Math.PI/8);
 const points=kind==='arco'?[[0,0],[width,0],[width,height-r],[0,height-r]]:[[r,0],[width,r],[r,height],[0,r]];
 const bulges=kind==='arco'?[0,0,1,0]:[b,b,b,b];
 mirror.cadProfile={points,bulges,constraints:{}};
 mirror.shape=window.VSGeometry.tessellateProfile(points,bulges,.18);
}
function build(cat,t){const a=[],code=t[0],kind=t[2],fix=t[3],cfg={category:cat,template:code,settings:{steps:12,rise:175,tread:285,width:1050,railHeight:1080,maxPanel:1050,thickness:12,finish:'wood',layout:kind,fix,side:'auto',placement:kind==='straight'?'wall':'free',postShape:t[4]||'square',handrail:fix==='montanti'}};
 const add=(k,n,x,y,z,w,h,d,o={})=>push(a,k,n,x,y,z,w,h,d,o);
 if(cat==='scala')return {objects:runStairs(cfg.settings),studio:cfg};
 if(cat==='parapetto'&&kind==='fascia')buildFasciaBalustrade(add);
 else if(cat==='parapetto')buildBalustrade(add,kind,fix);
 if(cat==='doccia')buildShower(add,t);
 if(cat==='porta')buildInteriorDoor(add,kind,fix);
 if(cat==='vetrina')buildStorefront(add,kind,N(fix,3));
 if(cat==='specchio')buildMirror(add,kind);
 return {objects:a,studio:cfg}}
const presentationAngles={
 scala:[.8,.36],parapetto:[.58,.30],doccia:[.24,.19],porta:[.28,.16],vetrina:[.58,.21],specchio:[.28,.14]
};
function presentationAngle(studio=model().studio){
 const {category,template}=studio;
 if(category==='doccia'){
  if(['D03','D04','D05','D06','D07','D08','D09','D10'].includes(template))return [.62,.26];
  if(['D02','D13','D16','D19'].includes(template))return [.10,.14];
 }
 if(category==='scala'){
  if(studio.settings?.layout==='U')return [-.81,.45];
  if(studio.settings?.layout==='straight')return [-.66,.44];
 }
 if(category==='parapetto'&&template==='P05')return [.58,.37];
 return presentationAngles[category]||[.62,.34];
}
function resetPresentation(){
 [orbit.az,orbit.el]=presentationAngle();
}
function choose(cat,code){if(model().objects.some(o=>o.sharedMount)&&!confirm('Cambiare modello rimuoverà anche le cerniere condivise. Continuare?'))return;if(model().studio.customAssignment&&!confirm('Cambiare modello sostituirà le lastre personalizzate. Usa Applica a modello 3D per conservarle. Continuare?'))return;const entry=catalog[cat]?.find(t=>t[0]===code);if(!entry)return;doorPreviews.clear();remember();const result=build(cat,entry);model().objects=result.objects;model().studio=result.studio;model().type=cat;resetPresentation();U.selected=null;U.tab='objects';U.drawer=true;refresh(true);frameModel();if(V?.bathroom?.visible)roomView()}
function blank(){remember();model().objects=[];model().studio={category:'libero',template:null,settings:{}};U.selected=null;refresh(true)}
function refresh(modelChanged=false){if(modelChanged)drawScene();renderSidebar();renderProps();updatePricing();updateTitle();const undoButton=$id('cadProjectUndo'),redoButton=$id('cadProjectRedo');if(undoButton)undoButton.disabled=!U.undo.length;if(redoButton)redoButton.disabled=!U.redo.length;queueAutosave()}
function queueAutosave(){
 clearTimeout(U.timer);const project=S.current,id=project?.id;if(!id)return;
 U.timer=setTimeout(async()=>{
  if(S.current!==project||S.current?.id!==id||!['designer','cad'].includes(S.view)||projectSignature()===savedProjectState)return;
  if(U.loading||savingProject){queueAutosave();return}
  try{U.loading=true;await saveCurrent()}catch(e){console.warn('Autosave:',e)}finally{
   U.loading=false;
   if(S.current===project&&projectSignature()!==savedProjectState&&!saveFailed)queueAutosave();
  }
 },5000);
}
const architecturalFinishes=[
 ['tile','Grès avorio','#d1cdc0'],['tileSage','Ceramica salvia','#8b9d8d'],['tileSlate','Grès ardesia','#59636a'],
 ['ceramic','Ceramica bianca','#e4e4df'],['concrete','Cemento architettonico','#969e9d'],['stone','Pietra naturale','#a8a093'],
 ['wood','Rovere','#b88c64'],['limestone','Pietra calcarea','#c3bcae'],['deckWood','Legno termotrattato','#806549'],['marble','Marmo chiaro','#d3d2d1']
];
function renderSidebar(){let el=$id('vsSide');if(!el)return;el.innerHTML={models:()=>`<h3>Scegli categoria e modello</h3><label class="label">Categoria</label><select id="vsCategory" onchange="VS.setCategory(this.value)">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${U.cat===v?'selected':''}>${l}</option>`).join('')}</select><div class="vsModels">${(catalog[U.cat]||[]).map(t=>`<button class="vsModel" onclick="VS.choose('${U.cat}','${t[0]}')"><strong>${t[0]}</strong><span>${t[1]}</span></button>`).join('')}</div><button class="btn" onclick="VS.blank()">+ Progetto libero</button>`,draw:()=>`<h3>Disegna e aggiungi</h3><div class="vsModels">${[['glass','Lastra'],['profile','Profilo'],['mirror','Specchio']].map(([k,l])=>`<button class="vsModel" onclick="VS.add('${k}')">+ ${l}</button>`).join('')}</div><button class="btn" onclick="VS.shapeEditor()">Editor sagoma 2D</button>`,objects:()=>elementTree(),materials:()=>`<h3>Colori ambiente</h3><p class="small">Seleziona un muro, pavimento, balcone o gradino. La geometria e la finitura restano fisse.</p>
 <div class="vsModels">${architecturalFinishes.map(([key,label,color])=>`<button class="vsModel" onclick="VS.finish('${key}')">
 <span style="flex:0 0 24px;height:24px;border-radius:5px;background:${color};border:1px solid #9ba7a9" aria-hidden="true"></span><span>${label}</span></button>`).join('')}</div>`} [U.tab]?.()||'';if(U.tab==='models'&&model().studio.category==='scala'){const params=document.createElement('div');params.id='vsParams';params.className='vsParamPanel';el.append(params);updateParamPanel()}}
function selectedPanel(){
 const selected=model().objects.find(o=>o.id===U.selected);
 return glassPanels().find(panel=>panel.id===(selected?.attachTo||selected?.id));
}
function elementTree(){
 const objects=model().objects;
 const panels=glassPanels();
 const row=(o,label)=>`<button class="vsTreeRow ${U.selected===o.id?'active':''}" aria-pressed="${U.selected===o.id}" data-element="${esc(o.id)}" onclick="VS.select(this.dataset.element)">${esc(label)}</button>`;
 const grouped=panels.map((panel,i)=>{
  const accessories=objects.map(o=>mountOnPanel(o,panel.id)).filter(Boolean);
  return `<div class="vsTreeGroup">${row(panel,`${i+1}. ${panel.name}`)}
  <div class="vsTreeChildren">${accessories.map(o=>row(o,fittingLabel(o))).join('')}</div></div>`;
 }).join('');
 const other=objects.filter(o=>!panels.some(panel=>panel.id===o.id||panel.id===o.attachTo));
 return `<h3>Elementi</h3><div class="vsTree">${grouped}${other.length?`<details><summary>Ambiente e altri elementi</summary><div class="vsTree">${other.map(o=>row(o,o.name)).join('')}</div></details>`:''}</div>`;
}
function fittingLabel(o){
 return o.technicalSpec?`${o.name}${o.sharedMount?' · condivisa':''} · ${N(o.localY).toFixed(1)} mm`:o.name;
}
function fittingDimensions(o){
 const d=o?.technicalSpec?.sourceDimensions;
 if(!d)return '';
 return [
  ['diameter','Ø'],['centerSpacing','Interasse'],['opening','Apertura'],['notchDepth','Profondità']
 ].filter(([key])=>Number.isFinite(d[key])).map(([key,label])=>`${label} ${d[key]} mm`).join(' · ');
}
function moveFittingTo(id,x,y){
 const o=model().objects.find(o=>o.id===id&&o.technicalSpec);
 const panel=glassPanels().find(panel=>panel.id===o?.attachTo);
 if(!panel||!Number.isFinite(x)||!Number.isFinite(y))return 'Inserisci quote valide';
 if(o.sharedMount){const error=moveSharedFitting(o,glassPanels().some(p=>p.id===U.selected)&&mountOnPanel(o,U.selected)?U.selected:o.attachTo,x,y);refresh(true);return error}
 const [dx,dy,dz]=panelVector(panel,x-panel.w/2,y-panel.h/2,panel.d/2);
 const error=moveTechnicalAccessory(o,{x:panel.x+dx,y:panel.y+dy,z:panel.z+dz});
 refresh(true);
 return error;
}
function editFitting(id,form){
 const x=form.elements.x.valueAsNumber,y=form.elements.y.valueAsNumber;
 const error=moveFittingTo(id,x,y);
 if(error)toast(error);
}
const isFixedEnvironment=o=>!!o&&['wall','floor','stair','balcony'].includes(o.kind);
function renderProps(){
 const el=$id('vsProps');
 if(!el)return;
 const o=model().objects.find(object=>object.id===U.selected);
 if(!o){el.innerHTML='<p class="small">Seleziona un elemento nella scena.</p>';return;}
 if(isFixedEnvironment(o)){el.innerHTML=`<h3>${esc(o.name)}</h3><p class="small">Elemento fisso del modello. Puoi cambiare soltanto il colore.</p><label class="label">Colore <input class="field" type="color" value="${/^#[0-9a-f]{6}$/i.test(o.environmentColor||'')?o.environmentColor:'#ffffff'}" onchange="VS.edit('${o.id}','environmentColor',this.value)"></label>`;return;}
 const panel=['glass','mirror'].includes(o.kind);
 const edges={left:'Sinistro',right:'Destro',top:'Superiore',bottom:'Inferiore'};
 const fitting=o.technicalSpec?`<p class="small">Bordo · ${edges[o.mountEdge]||'Posizionamento libero'}</p>
 <form onsubmit="event.preventDefault();VS.editFitting('${o.id}',this)"><div class="vsFieldGrid">
 <label>Dal bordo sinistro (mm)<input class="field" name="x" type="number" step="any" value="${N(o.localX)}" ${['left','right'].includes(o.mountEdge)?'readonly':''}></label>
 <label>Dal basso (mm)<input class="field" name="y" type="number" step="any" value="${N(o.localY)}" ${['top','bottom'].includes(o.mountEdge)?'readonly':''}></label></div>
 <button class="btn primary">Sposta</button></form><button class="btn" onclick="VS.frameFitting()">Inquadra accessorio</button><p class="small">${fittingDimensions(o)}</p>`:'';
 const fields=keys=>keys.map(([key,label])=>`<label>${label}<input class="field" type="number" step="0.1" value="${N(o[key],key==='mountScale'?100:0)}" onchange="VS.edit('${o.id}','${key}',this.value)"></label>`).join('');
 const finishes=['wall','floor','stair','balcony'].includes(o.kind)?`<label class="label">Finitura architettonica
 <select class="field" onchange="VS.finish(this.value)">${architecturalFinishes.map(([value,label])=>`<option value="${value}" ${o.finish===value?'selected':''}>${label}</option>`).join('')}</select></label>`:'';
 const hardwareFinish=o.kind==='profile'||(o.kind==='accessory'&&!o.technicalId)?`<label class="label">Finitura ferramenta
 <select class="field" onchange="VS.edit('${o.id}','metalFinish',this.value)">${Object.entries(metalFinishes).map(([key,{label}])=>`<option value="${key}" ${key===(o.metalFinish||'satin')?'selected':''}>${label}</option>`).join('')}</select></label>`:'';
 const toolsOpen=el.querySelector('details')?.open;
 const motion=panel?doorOpening(o):null;
 const sharedMotion=o.kind==='glass'&&sharedFittings(o.id).length;
 const sharedPreview=doorPreviews.get(o.id),groupActive=[...doorPreviews.values()].filter(state=>state.group);
 const configured=sharedMotion?sharedConfiguredIds().length:0;
 const sharedGroupControl=configured>=2?`<button class="btn" onclick="VS.toggleSharedGroup()">${groupActive.some(state=>state.target)?'Chiudi tutte le ante':'Simula tutte le ante ('+configured+')'}</button>${groupActive.length?`<p class="small" role="status">Simulazione simultanea · ${Math.floor(groupActive[0].limit.fraction*100)}% della corsa prevista</p>`:''}`:'';
 const sharedControls=sharedMotion?`<button class="btn" onclick="VS.openSharedSwing('${o.id}')">${sharedSwingConfig(o)?'Configura simulazione anta':'Configura anta condivisa'}</button>${sharedSwingConfig(o)?`<button class="btn" onclick="VS.toggleDoor('${o.id}')">${sharedPreview?.group?(sharedPreview.target?'Chiudi gruppo':'Riapri gruppo'):sharedPreview?.target?'Chiudi anta':'Simula apertura'}</button>${sharedPreview?.shared?`<p class="small" role="status">Apertura simulata: ${Math.floor(sharedPreview.limit.angle*180/Math.PI)}° / ${sharedPreview.plan.config.maxAngle}°${sharedPreview.limit.blocker?' · limite: '+esc(sharedPreview.limit.moving||'anta')+' / '+esc(sharedPreview.limit.blocker):''}${sharedPreview.limit.approximate?.length?' · accessori indicativi: '+sharedPreview.limit.approximate.length:''} · cerniere GLB: ${sharedPreview.limit.calibratedHinges||0} · schematiche escluse: ${sharedPreview.limit.matingHingesExcluded||0} · contatti interni non verificati: ${sharedPreview.limit.internalUnreviewed?.length||0} · sagome GLB affinate: ${sharedPreview.limit.refinedFootprints||0} · sagome concave: ${sharedPreview.limit.concaveCount||0} · volumi 3D: ${sharedPreview.limit.volumeCount||0} · margine anta: ${sharedPreview.plan.config.clearanceMm??0} mm${sharedPreview.limit.volumeFallback?' · verifica volumetrica semplificata per complessità':''}${sharedPreview.limit.concaveFallback?' · verifica concava semplificata per complessità':''}</p>`:''}`:''}` :'';
 const report=sharedCollisionReport;
 const collisionControls=report&&(report.panelIds.includes(o.id)||[report.limit.movingRef.id,report.limit.blockerRef.id].includes(o.id))?`<div style="border:1px solid #e08c3d;border-radius:8px;padding:10px;margin:6px 0" role="status"><strong>Possibile interferenza</strong><p class="small"><span style="color:#b86a00">Arancio · </span>${esc(report.limit.movingRef.name)}<br><span style="color:#d82c43">Rosso · </span>${esc(report.limit.blockerRef.name)}</p><p class="small">${report.limit.initial?'Ingombri sovrapposti o margine insufficiente già in posizione chiusa.':'Limite conservativo prima del contatto o del margine richiesto.'} Margine della coppia: ${report.limit.clearanceMm??0} mm.</p><div class="actions">${report.helpers.length?'<button class="btn" onclick="VS.frameSharedCollision()">Inquadra interferenza</button>':''}<button class="btn" onclick="VS.dismissSharedCollision()">Nascondi</button></div></div>`:'';
 const hingeSide=motion?.type==='swing'?`<label class="label">Lato cerniere<select class="field" onchange="VS.setHingeSide('${o.id}',Number(this.value))">
 <option value="-1" ${motion.side===-1?'selected':''}>Sinistra</option><option value="1" ${motion.side===1?'selected':''}>Destra</option></select></label>`:'';
 const motionControls=motion?`<button class="btn" onclick="VS.toggleDoor('${o.id}')">${doorPreviews.get(o.id)?.target?'Chiudi anta':'Apri anta'}</button>`:'';
 const openingFields=o.kind==='glass'&&!sharedMotion?`<label class="label">Apertura<select class="field" onchange="VS.setOpening('${o.id}','openingType',this.value)"><option value="">Da modello</option>${[['fixed','Fissa'],['swing','Battente'],['slide','Scorrevole']].map(([value,label])=>`<option value="${value}" ${value===o.openingType?'selected':''}>${label}</option>`).join('')}</select></label>
 ${o.openingType==='slide'?`<label class="label">Verso di scorrimento<select class="field" onchange="VS.setOpening('${o.id}','openingSide',Number(this.value))"><option value="-1">Sinistra</option><option value="1" ${o.openingSide===1?'selected':''}>Destra</option></select></label>`:''}`:'';
 const fit=renderMeshes.get(o.id)?.userData.hingeFit;
 const metricReview=renderMeshes.get(o.id)?.userData.sharedVerification;
 const metricLabel=metricReview?.status==='documented'?' Quote confrontate ('+(metricReview.source==='fisica'?'misura fisica dichiarata':'scheda tecnica dichiarata')+', '+metricReview.date+').':metricReview?.status==='stale'||metricReview?.status==='mismatch'?' Verifica metrica non più valida.':' Quote non verificate.';
 const hingeFit=o.accessoryType==='cerniera'&&o.technicalSpec?(o.sharedMount?(fit==='shared-original'?'Parti originali A/B e perno separati · montaggio da calibrazione manuale. '+(renderMeshes.get(o.id)?.userData.sharedCollisionReviewed?'Contatti interni dichiarati.':'Contatti interni non verificati.')+metricLabel:renderMeshes.get(o.id)?.userData.sharedReason||'Anteprima schematica di entrambi i lati: calibra il GLB dalla libreria tecnica.'):fit==='manual'?'Montaggio calibrato in libreria · verifica asse di apertura.':fit==='gs304'?'GS-304 originale · piastra fissa e perno allineato.':fit==='glb'?'Modello originale · vetro centrato tra le ganasce.':fit==='glb-review'?'Modello originale · verifica l’allineamento delle ganasce.':'Anteprima con ganasce di riferimento.'):'';
 const assetStatus=renderMeshes.get(o.id)?.userData.assetStatus;
 const assetLabel=o.sharedMount?(assetStatus==='shared-original'?'GLB condiviso originale':assetStatus==='shared-loading'?'Caricamento GLB condiviso…':'Modello condiviso indicativo'):o.technicalId&&!String(o.technicalId).startsWith('standard:')?(assetStatus==='original'?'Modello GLB originale caricato':assetStatus==='loading'?'Caricamento modello originale…':assetStatus==='fallback'?'GLB non disponibile: modello indicativo':'Anteprima modello indicativo'):'';
 const mounting=o.sharedMount?'':o.technicalSpec?`<p class="small">${esc(assetLabel)}</p><p class="small">Regolazione del modello 3D rispetto al fissaggio. Le lavorazioni restano nella posizione quotata.</p>${hingeFit?`<p class="small">${hingeFit}</p>`:''}<div class="vsFieldGrid">${fields([['mountX','Offset modello X (mm)'],['mountY','Offset modello Y (mm)'],['mountZ','Distanza dal vetro (mm)'],['mountSpin','Rotazione GLB sul vetro (°)'],['mountYaw','Rotazione GLB verticale (°)'],['mountScale','Scala GLB (%)']])}</div>`:'';
 el.innerHTML=`<label class="label">Nome<input class="field" value="${esc(o.name)}" onchange="VS.edit('${o.id}','name',this.value)"></label>
 ${fitting}
 ${o.sharedMount?`<p class="small" role="status">${esc(assetLabel)} · ${esc(hingeFit)}</p>`:''}
 ${commercialFeature('technical')&&o.technicalSpec&&o.accessoryType==='cerniera'&&['left','right'].includes(o.mountEdge)?`<button class="btn" onclick="VS.openSharedFitting('${o.id}')">${o.sharedMount?'Scollega seconda lastra':'Collega seconda lastra'}</button>`:''}
 <div class="vsFieldGrid" ${o.technicalSpec?'hidden':''}>${fields([['w','Larghezza (mm)'],['h','Altezza (mm)'],['d',panel?'Spessore (mm)':'Profondità (mm)']])}</div>
 ${hardwareFinish}${hingeSide}${motionControls}${commercialFeature('simulation')?sharedControls+sharedGroupControl+collisionControls:''}
 ${panel?`<div class="actions"><button class="btn primary" onclick="VSTech.picker()">Aggiungi accessorio</button>${commercialFeature('simulation')?`<button class="btn" onclick="VS.openAssembly()">${sharedFittings(o.id).length?'Sposta gruppo collegato':'Assembla lastra'}</button>`:''}${sharedFittings(o.id).length?'<button class="btn" onclick="VS.duplicateSharedGroup()">Duplica gruppo collegato</button>':''}</div>`:''}
 <details ${toolsOpen?'open':''}><summary>Strumenti avanzati</summary>
 <div class="vsFieldGrid">${fields([['x','X (mm)'],['y','Y (mm)'],['z','Z (mm)'],['rx','Rotazione X (°)'],['ry','Rotazione Y (°)'],['rz','Rotazione Z (°)']])}</div>
 ${openingFields}${commercialFeature('technical')?mounting:''}${finishes}<div class="actions"><button class="btn" onclick="VS.duplicate()">Duplica</button><button class="btn danger" onclick="VS.remove()">Elimina</button></div>
 </details>`;
}
let savedProjectState=null,savingProject=false,saveFailed=false;
function projectSignature(p=S.current){
 return p?JSON.stringify([p.title,p.client_id,p.status,p.model]):null;
}
function saveState(state,signature){
 if(state==='saving'){savingProject=true;saveFailed=false;}
 if(state==='saved'){savingProject=false;saveFailed=false;savedProjectState=signature;}
 if(state==='error'){savingProject=false;saveFailed=true;}
 const label=savingProject?'Salvataggio…':saveFailed?'Salvataggio non riuscito':S.current?.id&&projectSignature()===savedProjectState?'Salvato':'Modifiche da salvare';
 for(const id of ['vsSaveState','cadSaveState']){const el=$id(id);if(el)el.textContent=label;}
}
function updateTitle(){saveState();let el=$id('vsTitle');if(el)el.textContent=S.current?.title||'Nuovo progetto'}
function pricingModel(){let m=model(),glass=m.objects.filter(o=>o.kind==='glass'||o.kind==='mirror'),area=glass.reduce((s,o)=>{if(o.shape?.length>=3){let pts=o.shape,total=0;for(let i=0;i<pts.length;i++){let a=pts[i],b=pts[(i+1)%pts.length];total+=a[0]*b[1]-b[0]*a[1]}return s+Math.max(0,Math.abs(total)/2-(o.holes||[]).reduce((a,h)=>a+Math.PI*h.r*h.r,0))/1e6}return s+o.w*o.h/1e6},0),material=area*180,accessories=m.objects.filter(o=>o.kind==='accessory'&&!o.visualDetail).reduce((sum,o)=>sum+N(o.technicalUnitPrice,35),0),cost=material+accessories+N(m.labour)+N(m.installation)+N(m.transport),net=cost*(1+N(m.margin)/100)*(1-N(m.discount)/100),tax=net*N(m.vat,22)/100;return {area,material,accessories,cost,net,tax,total:net+tax}}
function updatePricing(){let el=$id('vsQuote');if(!el)return;let p=pricingModel();el.innerHTML=`<div class="vsMetric">Vetro <b>${p.area.toFixed(2)} m²</b></div><div class="vsMetric">Materiali <b>${eur(p.material)}</b></div><div class="vsMetric">Accessori <b>${eur(p.accessories)}</b></div><div class="vsMetric">Imponibile <b>${eur(p.net)}</b></div><div class="vsMetric">Totale IVA inclusa <strong>${eur(p.total)}</strong></div><p class="small">Prezzi indicativi: da configurare nei listini della vetreria.</p>`}
let activeProject;
function initProject(){if(!S.current)S.current={id:null,title:'Nuovo progetto',client_id:'',status:'bozza',model:newModel(),revision:0};let m=model();if(!m.objects.length&&!m.studio.initialized){let built=build('doccia',catalog.doccia[0]);m.objects=built.objects;m.studio=built.studio;m.studio.initialized=true}U.cat=m.studio.category in catalog?m.studio.category:'doccia';if(activeProject!==S.current){activeProject=S.current;viewMode='studio';resetPresentation();savedProjectState=S.current.id?projectSignature():null;savingProject=false;saveFailed=false;U.undo=[];U.redo=[];U.selected=null}}
function designerHTML(){initProject();return `<div class="vsWorkspace"><header class="vsHeader"><div class="vsLogo">Vetro<span>Studio</span> 3D <small id="vsTitle">${esc(S.current.title)}</small><span id="vsSaveState" class="small" role="status"></span></div><div class="vsHeadActions"><button class="btn" onclick="navigate('home')">← Gestionale</button><button class="btn" onclick="VS.shapeEditor()">2D</button><button class="btn" onclick="navigate('projects')">Apri progetto</button><button class="btn" onclick="VS.undo()" title="Annulla">↶</button><button class="btn" onclick="VS.redo()" title="Ripristina">↷</button><button class="btn primary" onclick="saveCurrent()">Salva</button><button class="btn" onclick="VS.reviewDelivery()">Controlla commessa</button>${commercialFeature('technicalExport')?'<button class="btn" onclick="VS.downloadDxf()">Scarica DXF</button><button class="btn" onclick="VS.downloadDwg()">Scarica DWG</button>':''}<select class="vsExport" onchange="VS.export(this.value);this.value='' "><option value="">Esporta...</option><option value="pdf">PDF</option><option value="png">PNG</option>${commercialFeature('technicalExport')?'<option value="dxf">DXF commessa</option><option value="dxf-panel">DXF lastra selezionata</option><option value="dwg">DWG commessa</option><option value="dwg-panel">DWG lastra selezionata</option>':''}<option value="workshop">Scheda lavorazioni</option><option value="csv">CSV</option><option value="gltf">GLTF</option></select></div></header><div class="vsContent"><nav class="vsRail">${[['models','▦','Modelli'],['draw','✎','Disegna'],['objects','▤','Elementi'],['materials','◈','Materiali']].map(([id,g,n])=>`<button onclick="VS.tab('${id}')" title="${n}" data-vstab="${id}"><b>${g}</b>${n}</button>`).join('')}</nav><aside class="vsLeft" id="vsLeft"><button class="vsCollapse" onclick="VS.toggleLeft()">‹</button><div id="vsSide"></div></aside><main class="vsViewport"><canvas id="canvas3d"></canvas><section id="vsRenderError" class="vsRenderError" role="alert" hidden><strong>Anteprima 3D non disponibile</strong><p id="vsRenderErrorText"></p><p class="small">Il progetto resta disponibile: puoi continuare in CAD 2D, controllare le lavorazioni e salvare.</p><div class="actions"><button class="btn primary" onclick="VS.shapeEditor()">Apri CAD 2D</button><button class="btn" onclick="navigate('designer')">Riprova 3D</button></div></section><div class="vsCam"><button onclick="VS.camera('iso')">3D</button><button onclick="VS.camera('front')">Frontale</button><button onclick="VS.camera('side')">Laterale</button><button onclick="VS.camera('top')">Dall'alto</button></div><div class="vsViewTools"><button onclick="VS.frame()">⌗ Inquadra</button><button id="vsRoomView" onclick="VS.roomView()" hidden>Vista bagno</button><button onclick="VS.toggleRight()">☷ Proprietà</button></div><div class="vsBottom"><label class="vsMode"><span>Vista</span><select id="vsVisualBtn" aria-label="Vista" onchange="VS.viewMode(this.value)"><option value="studio">Studio</option><option value="real">Ambiente</option><option value="technical">Tecnico</option></select></label><button onclick="VS.toggleQuote()">Commessa</button><button onclick="VS.toggleSnap()" id="vsSnapBtn">🧲 Snap: ON</button><button onclick="VS.toggleLeft()">☰ Strumenti</button></div><div class="vsHelp">Clic sull’anta per aprirla · Alt + trascina per ruotare</div></main><aside class="vsRight" id="vsRight"><div class="vsRightHead"><strong>Proprietà</strong><button class="btn" onclick="VS.toggleRight()">×</button></div><div id="vsProps"></div><details id="vsQuoteDetails"><summary>Commessa</summary><div id="vsQuote"></div>${[['labour','Lavorazioni €'],['installation','Posa €'],['transport','Trasporto €'],['margin','Ricarico %'],['discount','Sconto %'],['vat','IVA %']].map(([k,l])=>`<label class="label">${l}</label><input class="field" type="number" value="${N(model()[k])}" onchange="VS.cost('${k}',this.value)">`).join('')}<hr><label class="label">Titolo progetto</label><input class="field" value="${esc(S.current.title)}" oninput="S.current.title=this.value;VS.title();VS.saveState()"><label class="label">Cliente</label><select onchange="S.current.client_id=this.value;VS.saveState()"><option value="">Non assegnato</option>${S.clients.map(c=>`<option value="${c.id}" ${c.id===S.current.client_id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></details></aside></div></div>`}
// Three.js rendering. Single source of truth: model().objects.
function glassPanels(){return model().objects.filter(o=>['glass','mirror'].includes(o.kind));}
const cadColors=['#126776','#a24921','#5455a0','#39764b','#945173','#68503a'];
function cadPlan(panels){
 if(!panels.length)return '';
 const bounds=panels.map((o,i)=>{
  const [dx,,dz]=panelVector(o,N(o.w)/2,0,0);
  const x=N(o.x),z=N(o.z)+showerTrackOffset(o);
  const points=o.curve?Array.from({length:17},(_,step)=>{
   const curve=o.curve,angle=(curve.start+(curve.end-curve.start)*step/16)*Math.PI/180;
   return [curve.x+curve.radius*Math.cos(angle),curve.z+curve.radius*Math.sin(angle)];
  }):[[x-dx,z-dz],[x+dx,z+dz]];
  return {i,x,z,points};
 });
 const walls=model().objects.filter(o=>o.kind==='wall').map(o=>{
  const points=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>{
   const [x,,z]=panelVector(o,u*N(o.w),0,v*N(o.d));
   return [N(o.x)+x,N(o.z)+z];
  });
  return {points};
 });
 const points=[...bounds,...walls].flatMap(o=>o.points);
 const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
 const left=Math.min(...xs),top=Math.min(...zs),w=Math.max(...xs)-left,h=Math.max(...zs)-top;
 const pad=Math.max(w,h,500)*.16;
 const palette=cadColors;
 return `<h3>Posizione delle lastre · vista dall’alto</h3>
 <svg viewBox="${left-pad} ${top-pad} ${w+2*pad} ${h+2*pad}" width="100%" height="220" role="img" aria-label="Pianta delle lastre numerate">
 ${walls.map(wall=>`<polygon points="${wall.points.join(' ')}" fill="#c4cacb"/>`).join('')}
 ${bounds.map(o=>`<g><polyline points="${o.points.join(' ')}" fill="none" stroke="${palette[o.i%palette.length]}" stroke-width="5" vector-effect="non-scaling-stroke"/>
 <circle cx="${o.x}" cy="${o.z}" r="${pad*.22}" fill="${palette[o.i%palette.length]}"/><text x="${o.x}" y="${o.z}" fill="white" text-anchor="middle" dominant-baseline="central" font-size="${pad*.24}">${o.i+1}</text></g>`).join('')}
 </svg>`;
}
// Overview uses a common drawing scale, never alters assembly transforms.
function cadOverviewData(panel,index){
 const width=N(panel.w),height=N(panel.h),fallback=[[0,0],[width,0],[width,height],[0,height]];
 let shape,holes,error='';
 try{shape=technicalGlassShape(panel);holes=technicalHoles(panel);const v=window.VSGeometry.validate(shape.outline,holes);if(!v.ok)error=v.error}catch(e){shape={outline:panel.shape||fallback,voids:[]};holes=panel.holes||[];error=e.message}
 const outline=shape.outline||fallback,voids=shape.voids||[];
 const area=Math.max(0,Math.abs(window.VSGeometry.signedArea(outline))-voids.reduce((a,p)=>a+Math.abs(window.VSGeometry.signedArea(p)),0)-holes.reduce((a,h)=>a+Math.PI*h.r*h.r+(h.type==='slot'?2*h.r*Math.max(0,h.length-2*h.r):0),0))/1e6;
 return {panel,index,width,height,outline,voids,holes,area,error,material:cadGlassMaterials[cadMaterial(panel)].label,attachments:model().objects.filter(o=>mountOnPanel(o,panel.id)).length};
}
function cadOverviewDrawing(d,maxW,maxH){
 const pad=Math.max(maxW,maxH)*.09,scale=Math.max(maxW,maxH)/260,color=cadColors[d.index%cadColors.length],pts=p=>p.map(([x,y])=>N(x)+','+(-N(y))).join(' ');
 if(d.panel.curve)return '<div class="cadOverviewCurved">Lastra curva · visualizza in 3D</div>';
 return `<svg viewBox="${-pad} ${-maxH-pad} ${maxW+2*pad} ${maxH+2*pad}" role="img" aria-label="Sagoma lastra ${d.index+1}">
 <polygon points="${pts(d.outline)}" fill="${color}" fill-opacity=".16" stroke="${d.error?'#b42318':color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
 ${d.voids.map(p=>`<polygon points="${pts(p)}" fill="#fff" stroke="#ad642d" vector-effect="non-scaling-stroke"/>`).join('')}
 ${d.holes.map(h=>h.type==='slot'?`<polygon points="${pts(window.VSGeometry.slotOutline(h))}" fill="#fff" stroke="#ad642d" vector-effect="non-scaling-stroke"/>`:`<circle cx="${N(h.x)}" cy="${-N(h.y)}" r="${N(h.r)}" fill="#fff" stroke="#ad642d" vector-effect="non-scaling-stroke"/>`).join('')}
 <text x="${d.width/2}" y="${pad*.65}" font-size="${scale*10}" fill="#526b76" text-anchor="middle">${d.width} mm</text>
 <text x="${-pad*.45}" y="${-d.height/2}" font-size="${scale*10}" fill="#526b76" text-anchor="middle" transform="rotate(-90 ${-pad*.45} ${-d.height/2})">${d.height} mm</text></svg>`;
}
function cadOverview(){
 const data=glassPanels().map(cadOverviewData),maxW=Math.max(100,...data.map(d=>d.width)),maxH=Math.max(100,...data.map(d=>d.height));
 const selected=U.selected,area=data.reduce((a,d)=>a+d.area,0);
 return `<section class="cadOverview"><div class="cadOverviewMetrics"><div><small>Lastre</small><strong>${data.length}</strong></div><div><small>Superficie netta indicativa</small><strong>${area.toFixed(3)} m²</strong></div><div><small>Fori / asole</small><strong>${data.reduce((a,d)=>a+d.holes.length,0)}</strong></div><div><small>Accessori</small><strong>${data.reduce((a,d)=>a+d.attachments,0)}</strong></div></div>
 <div class="cadOverviewBar"><input id="cadOverviewSearch" placeholder="Cerca lastra o materiale" aria-label="Cerca lastra" oninput="VS.filterCadOverview()"><select id="cadOverviewFilter" aria-label="Filtra lastre" onchange="VS.filterCadOverview()"><option value="">Tutte le lastre</option><option value="worked">Con lavorazioni</option><option value="plain">Senza lavorazioni</option><option value="error">Da verificare</option></select><button class="btn" onclick="VS.toggleCadOverview()">Cambia vista</button></div>
 <p class="small">Sagome alla stessa scala per confronto. La disposizione non modifica il montaggio 3D. Le lastre curve sono escluse dal disegno piano.</p>
 <div id="cadOverviewGrid" class="cadOverviewGrid">${data.map(d=>`<article class="cadOverviewCard ${d.panel.id===selected?'selected':''}" data-search="${esc((d.panel.name+' '+d.material).toLowerCase())}" data-worked="${d.holes.length+d.voids.length+d.attachments>0}" data-error="${!!d.error}">
 <div class="cadOverviewTitle"><b>${d.index+1}. ${esc(d.panel.name)}</b><small>${esc(d.material)} · ${N(d.panel.d)} mm</small></div>
 <button class="cadOverviewPreview" data-id="${esc(d.panel.id)}" onclick="VS.${d.panel.curve?'show3D':'openCad'}(this.dataset.id)" aria-label="Apri lastra ${d.index+1}">${cadOverviewDrawing(d,maxW,maxH)}</button>
 <div class="cadOverviewDetails"><b>${d.width} × ${d.height} mm</b><span>${d.area.toFixed(3)} m² · ${d.holes.length} fori/asole · ${d.attachments} accessori</span>${d.error?`<span class="cadOverviewError">${esc(d.error)}</span>`:''}</div>
 <div class="actions"><button class="btn primary" data-id="${esc(d.panel.id)}" onclick="VS.${d.panel.curve?'show3D':'openCad'}(this.dataset.id)">${d.panel.curve?'Apri 3D':'Modifica 2D'}</button><button class="btn" data-id="${esc(d.panel.id)}" onclick="VS.cadOverviewAction('duplicate',this.dataset.id)">Duplica</button>${commercialFeature('simulation')?`<button class="btn" data-id="${esc(d.panel.id)}" onclick="VS.openAssembly(this.dataset.id)">${sharedFittings(d.panel.id).length?'Sposta gruppo':'Assembla'}</button>`:''}<button class="btn" data-id="${esc(d.panel.id)}" onclick="VS.show3D(this.dataset.id)">3D</button>${commercialFeature('technicalExport')?`<button class="btn" data-id="${esc(d.panel.id)}" onclick="VS.downloadDxf(this.dataset.id)">DXF</button><button class="btn" data-id="${esc(d.panel.id)}" onclick="VS.downloadDwg(this.dataset.id)">DWG</button>`:''}</div></article>`).join('')}</div>
 <p id="cadOverviewEmpty" class="small" ${data.length?'hidden':''}>Nessuna lastra da visualizzare.</p></section>`;
}
function filterCadOverview(){const q=$id('cadOverviewSearch')?.value.trim().toLowerCase()||'',f=$id('cadOverviewFilter')?.value||'';let count=0;for(const card of document.querySelectorAll('#cadOverviewGrid .cadOverviewCard')){card.hidden=!(card.dataset.search.includes(q)&&(!f||(f==='worked'&&card.dataset.worked==='true')||(f==='plain'&&card.dataset.worked==='false')||(f==='error'&&card.dataset.error==='true')));if(!card.hidden)count++}if($id('cadOverviewEmpty'))$id('cadOverviewEmpty').hidden=count>0}
function toggleCadOverview(){const g=$id('cadOverviewGrid');if(g)g.classList.toggle('cadOverviewList')}
function cadOverviewAction(action,id){if(action==='duplicate'&&!confirm('Duplicare la lastra con tutte le lavorazioni e gli accessori?'))return;const r=cadManagePanel(action,id);if(!r.ok)return toast(r.error);$id('page').innerHTML=cadPage()}
function cadPage(){
 if(S.me?.capabilities?.cad===false||S.me?.capabilities?.version!==2&&S.me?.capabilities?.enterprise===false)return '<div class="panel">CAD 2D non incluso nel piano attivo.</div>';
 initProject();
 const panels=glassPanels(),active=model().objects.find(o=>o.id===U.selected),selected=panels.find(o=>o.id===(active?.attachTo||active?.id));
 return `<div class="panel"><div class="flex wrap"><div><h2>${esc(S.current.title)}</h2><p class="small">CAD 2D · Tutte le lastre · ${S.current.id?'Revisione '+S.current.revision:'Nuovo progetto'}</p></div><div class="actions"><button class="btn primary" onclick="VS.addCadPanel()">＋ Aggiungi lastra</button><button class="btn" onclick="VS.newCadProject()">Nuovo progetto 2D</button><button class="btn" onclick="VS.openCadArchive()">Apri progetto salvato</button><button class="btn" onclick="VS.show3D()">Apri 3D</button>${commercialFeature('simulation')?'<button class="btn primary" onclick="VS.openAssembly()">Assembla 3D</button>':''}<button class="btn" onclick="VS.openModelAssignment()">Applica a modello 3D</button><button class="btn" id="cadProjectUndo" onclick="VS.undo()" title="Annulla modifica progetto" ${U.undo.length?'':'disabled'}>Annulla</button><button class="btn" id="cadProjectRedo" onclick="VS.redo()" title="Ripristina modifica progetto" ${U.redo.length?'':'disabled'}>Ripristina</button><button class="btn" onclick="saveCurrent()">Salva progetto</button></div></div>
 ${cadOverview()}
 <details class="cadOverviewPlan"><summary>Posizione nel montaggio 3D · vista dall’alto</summary>${cadPlan(panels)}</details>
 <select id="vsCadPanel" hidden>${panels.map(o=>`<option value="${esc(o.id)}" ${o.id===selected?.id?'selected':''}>${esc(o.name)}</option>`).join('')}</select>
 </div>`;
}
async function canLeaveCadProject(){
 if(!S.current||savedProjectState===projectSignature())return true;
 if(savingProject)return toast('Salvataggio in corso'),false;
 if(confirm('Salvare il progetto corrente prima di continuare?')){await saveCurrent();return !!S.current.id&&savedProjectState===projectSignature();}
 return confirm('Abbandonare le modifiche non salvate?');
}
async function newCadProject(){
 if(!await canLeaveCadProject())return;
 S.current={id:null,title:'Nuovo progetto 2D',client_id:'',status:'bozza',model:newModel('libero'),revision:0};
 initProject();model().objects=[];model().studio={category:'libero',template:null,settings:{},initialized:true};
 U.selected=null;U.undo=[];U.redo=[];navigate('cad');
}
async function openCadArchive(){
 try{const r=await api('/projects');const projects=r.items.filter(p=>parsed(p.model,{}).type!=='glass_quote');
 openModal(`<h3>Apri progetto in CAD 2D</h3>${projects.map(p=>`<div class="item"><div><b>${esc(p.title)}</b><div class="small">Revisione ${Number(p.revision)||0} · ${esc(p.status)}</div></div><button class="btn" onclick="VS.loadCadProject('${esc(p.id)}')">Apri</button></div>`).join('')||'<p>Nessun progetto salvato.</p>'}`);
 }catch(e){toast(e.message)}
}
async function loadCadProject(id){
 try{if(!await canLeaveCadProject())return;const r=await api('/projects/'+id),p=r.item,m=parsed(p.model,newModel());if(m.type==='glass_quote')throw Error('Apri questo documento da Preventivi');S.current={...p,model:m,quote:parsed(p.quote,{})};closeModal();navigate('cad');}catch(e){toast(e.message)}
}
function openCad(id=$id('vsCadPanel')?.value,fittingId=null){
 const panel=glassPanels().find(o=>o.id===id);
 if(!panel)return;
 if(panel.curve)return toast('Lastra curva: aprila in 3D per visualizzare il raggio');
 select(id);window.VSCAD2D.open(fittingId);
}
// Assembly transforms use world X/Y/Z; manufacturing coordinates remain local.
function assemblyTransform(id,values,options={}){
 const margin=assemblyClearanceValue(options.clearanceMm);if(margin===null)return assemblyClearanceError();
 if(margin&&model().studio.category!=='libero')return {ok:false,error:'Distanza minima disponibile nel progetto libero'};
 const panel=glassPanels().find(p=>p.id===id);
 if(!panel)return {ok:false,error:'Lastra non trovata'};
 if(sharedFittings(id).length)return {ok:false,error:'Lastra con cerniera condivisa: usa Sposta gruppo collegato, oppure scollega il secondo lato'};
 if(panel.stairBinding||panel.stairAuto||panel.balustradeBinding||panel.storefrontBinding||panel.showerBinding||panel.doorBinding)return {ok:false,error:'Lastra vincolata al modello: modifica la suddivisione nel CAD guidato'};
 if(panel.curve||panel.foldRoot||panel.foldPartner||panel.openingType==='fold'||panel.openingType==='curve')return {ok:false,error:'Lastra curva o pieghevole: usa le impostazioni del modello'};
 const integrity=projectAssemblyIssue(model().objects);if(integrity)return {ok:false,error:integrity};
 if(panel.attachTo)return {ok:false,error:'Lastra collegata: sposta il suo elemento di riferimento'};
 const keys=['x','y','z','rx','ry','rz'];
 if(!assemblyValidPose(values,true))return {ok:false,error:'Inserisci coordinate e angoli validi'};
 const before=structuredClone(panel),next={...panel,...Object.fromEntries(keys.map(k=>[k,mm(values[k])]))};
 const tree=attachmentTree(model().objects,id),updates=[];
 if(tree.error)return {ok:false,error:tree.error};
 const children=tree.descendants;
 if([panel,...children].some(o=>!assemblyValidPose(o)))return {ok:false,error:'Coordinate non valide nell’assemblaggio'};
 if(children.some(p=>p.sharedMount||sharedFittings(p.id).length))return {ok:false,error:'Assemblaggio con ferramenta condivisa: usa Sposta gruppo collegato, oppure scollega prima il secondo lato'};
 if(children.some(part=>part.stairBinding||part.stairAuto||part.balustradeBinding||part.storefrontBinding||part.showerBinding||part.doorBinding||part.curve||part.foldRoot||part.foldPartner))return {ok:false,error:'Elemento collegato vincolato a un modello: modifica dal CAD guidato'};
 const Three=T(),rotationChanged=keys.slice(3).some(k=>N(before[k])!==N(next[k]));
 if(rotationChanged&&children.some(o=>!o.technicalSpec)&&!Three)return {ok:false,error:'Motore 3D non disponibile'};
 const quat=o=>new Three.Quaternion().setFromEuler(new Three.Euler(N(o.rx)*Math.PI/180,N(o.ry)*Math.PI/180,N(o.rz)*Math.PI/180,'XYZ'));
 const originals=new Map([[id,before],...children.map(p=>[p.id,p])]),poses=new Map([[id,next]]);
 for(const part of children){
  const oldParent=originals.get(part.attachTo),newParent=poses.get(part.attachTo);
  let change;
  if(part.technicalSpec){
   const [x,y,z]=panelVector(newParent,part.localX-newParent.w/2,part.localY-newParent.h/2,newParent.d/2);
   change={x:mm(newParent.x+x),y:mm(newParent.y+y),z:mm(newParent.z+z),rx:N(newParent.rx),ry:N(newParent.ry),rz:N(newParent.rz)};
  }else{
   const local=panelVector(oldParent,N(part.x)-N(oldParent.x),N(part.y)-N(oldParent.y),N(part.z)-N(oldParent.z),true);
   const world=panelVector(newParent,...local);
   change={x:mm(newParent.x+world[0]),y:mm(newParent.y+world[1]),z:mm(newParent.z+world[2])};
   if(rotationChanged){const q=quat(newParent).multiply(quat(oldParent).invert()).multiply(quat(part)),e=new Three.Euler().setFromQuaternion(q,'XYZ');Object.assign(change,{rx:mm(e.x*180/Math.PI),ry:mm(e.y*180/Math.PI),rz:mm(e.z*180/Math.PI)})}
  }
  if(!assemblyValidPose({...part,...change}))return {ok:false,error:'Coordinate non valide in un elemento collegato'};
  updates.push([part,change]);poses.set(part.id,{...part,...change});
 }
 if((options.checkCollision||options.checkPath||options.route||options.findRoute||margin>0)&&model().studio.category==='libero'){
  const candidate=model().objects.map(o=>poses.get(o.id)||o);
  const check=assemblyPlacementCheck(candidate,tree.ids,id,options);
  if(!check.ok)return check;
  if(options.preview)return {...check,count:tree.ids.size};
 }else if(options.preview)return {ok:false,error:'Controllo posizione disponibile nel progetto libero'};
 if(keys.every(k=>N(panel[k])===next[k])&&updates.every(([part,change])=>Object.keys(change).every(k=>N(part[k])===change[k])))return {ok:true,unchanged:true};
 remember();doorPreviews.clear();Object.assign(panel,next);
 for(const [part,change] of updates)Object.assign(part,change);
 U.selected=id;refresh(true);return {ok:true};
}
function assemblyValidPose(o,requiredRotation=false){
 return !!o&&['x','y','z'].every(k=>Number.isFinite(o[k])&&Math.abs(o[k])<=1e7)&&['rx','ry','rz'].every(k=>!requiredRotation&&o[k]==null||Number.isFinite(o[k])&&Math.abs(o[k])<=36000);
}
// Only a rigid movement of the entire connected component is allowed for shared hinges.
function assemblyGroupMembers(id,objects=model().objects){
 const fail=error=>({ok:false,error});
 const integrity=projectAssemblyIssue(objects);if(integrity)return fail(integrity);
 if(model().studio.category!=='libero')return fail('Movimento del gruppo disponibile nel progetto libero');
 const byId=new Map(objects.map(o=>[o.id,o])),edges=new Map(),add=(id,part)=>{if(!edges.has(id))edges.set(id,[]);edges.get(id).push(part)};
 for(const o of objects)if(o.sharedMount){add(o.attachTo,o);add(o.sharedMount.panelId,o)}
 const panel=byId.get(id);if(!panel||!edges.has(id))return fail('Seleziona una lastra con ferramenta condivisa');
 const panelIds=new Set([id]),queue=[id],hinges=new Set();
 for(let i=0;i<queue.length;i++)for(const part of edges.get(queue[i])||[]){
  hinges.add(part.id);const other=part.attachTo===queue[i]?part.sharedMount.panelId:part.attachTo;
  if(!panelIds.has(other)){panelIds.add(other);queue.push(other)}
 }
 const panels=queue.map(id=>byId.get(id)),ids=new Set(panelIds);
 for(const p of panels){
  if(!sharedPanelEligible(p))return fail(p.name+' · Gruppo composto solo da lastre piane verticali libere');
  const tree=attachmentTree(objects,p.id);if(tree.error)return fail(tree.error);
  for(const child of tree.descendants)ids.add(child.id);
 }
 const members=objects.filter(o=>ids.has(o.id));
 if(members.some(o=>o.attachTo&&!ids.has(o.attachTo)||o.sharedMount&&(!hinges.has(o.id)||!panelIds.has(o.sharedMount.panelId))))return fail('Vincoli esterni al gruppo');
 if(members.some(o=>o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding||o.curve||o.foldRoot||o.foldPartner||o.openingType==='fold'||o.openingType==='curve'))return fail('Gruppo con elementi vincolati: modifica dal CAD guidato');
 if(members.some(o=>!assemblyValidPose(o)))return fail('Posizione non valida nel gruppo');
 return {ok:true,panel,panels,ids,members,hinges:[...hinges].map(id=>byId.get(id))};
}
function assemblyGroupTransform(id,values,options={}){
 const margin=assemblyClearanceValue(options.clearanceMm);if(margin===null)return assemblyClearanceError();
 const fail=error=>({ok:false,error}),group=assemblyGroupMembers(id);if(!group.ok)return group;
 const keys=['x','y','z','rx','ry','rz'];
 if(!assemblyValidPose(values,true))return fail('Inserisci coordinate e angoli validi');
 if(Math.abs(values.rx)>1e-8||Math.abs(values.rz)>1e-8)return fail('Le cerniere condivise devono restare verticali: ruota solo attorno all’asse Y');
 const {panel,panels,members,hinges}=group,delta=values.ry-N(panel.ry),rotation=delta*Math.PI/180;
 const unchanged=keys.every(k=>Math.abs(values[k]-N(panel[k]))<1e-9);
 if(!options.preview&&unchanged&&!options.checkCollision&&!options.checkPath&&!options.route&&!options.findRoute&&!margin)return {ok:true,count:members.length,unchanged:true};
 // Validate current local machining once per pane. The tentative model changes only poses.
 for(const p of panels){const issue=panelDeliveryIssue(p);if(issue)return fail(p.name+' · '+issue)}
 const Three=T(),tilted=members.some(o=>!o.technicalSpec&&(Math.abs(N(o.rx))>1e-8||Math.abs(N(o.rz))>1e-8));
 if(tilted&&Math.abs(delta)>1e-8&&!Three)return fail('Motore 3D necessario per ruotare gli elementi inclinati');
 const radians=Math.PI/180,cos=Math.cos(rotation),sin=Math.sin(rotation);
 // Keep millimetric precision without rounding the inter-pane gap after rotation.
 const precise=v=>Math.round(v*1e8)/1e8,poses=new Map();
 for(const o of members){
  const x=o.x-panel.x,z=o.z-panel.z;
  const change={x:precise(values.x+x*cos+z*sin),y:precise(values.y+o.y-panel.y),z:precise(values.z-x*sin+z*cos)};
  if(Math.abs(delta)>1e-8){
   if(!o.technicalSpec&&(Math.abs(N(o.rx))>1e-8||Math.abs(N(o.rz))>1e-8)){
    const q=new Three.Quaternion().setFromAxisAngle(new Three.Vector3(0,1,0),rotation).multiply(new Three.Quaternion().setFromEuler(new Three.Euler(N(o.rx)*radians,N(o.ry)*radians,N(o.rz)*radians,'XYZ')));
    const e=new Three.Euler().setFromQuaternion(q,'XYZ');Object.assign(change,{rx:precise(e.x/radians),ry:precise(e.y/radians),rz:precise(e.z/radians)});
   }else Object.assign(change,{rx:N(o.rx),ry:precise(N(o.ry)+delta),rz:N(o.rz)});
  }
  poses.set(o.id,{...o,...change});
 }
 // Technical hardware follows its unchanged local datum, just as the renderer does.
 for(const o of members.filter(o=>o.technicalSpec)){
  const owner=poses.get(o.attachTo),next=poses.get(o.id);
  if(!owner||![o.localX,o.localY,owner.w,owner.h,owner.d].every(Number.isFinite))return fail(o.name+' · Datum di montaggio non valido');
  const [x,y,z]=panelVector(owner,o.localX-owner.w/2,o.localY-owner.h/2,owner.d/2);
  Object.assign(next,{x:mm(owner.x+x),y:mm(owner.y+y),z:mm(owner.z+z),rx:N(owner.rx),ry:N(owner.ry),rz:N(owner.rz)});
 }
 const candidate=model().objects.map(o=>poses.get(o.id)||o);
 if([...poses.values()].some(o=>!assemblyValidPose(o)))return fail('Coordinate non valide dopo la trasformazione');
 // The manufacturing pattern is unchanged; sharedMountPlan rechecks the candidate
 // relative edge geometry, the original local patterns and the exact secondary datum.
 for(const h of hinges){
  const next=poses.get(h.id),m=h.sharedMount;
  const check=sharedMountPlan(next,m.panelId,m.gap,m.confirmed,next.localY,candidate);
  if(!check.ok)return fail(h.name+' · '+check.error);
  if(JSON.stringify(check.mount)!==JSON.stringify(m))return fail(h.name+' · Il movimento cambierebbe il datum della seconda lastra');
 }
 const collision=assemblyPlacementCheck(candidate,group.ids,id,options);
 if(!collision.ok)return collision;
 if(options.preview||unchanged)return {...collision,count:members.length,unchanged};
 remember();doorPreviews.clear();
 for(const o of members)Object.assign(o,poses.get(o.id));
 U.selected=id;refresh(true);return {...collision,count:members.length};
}

// Placement and optional virtual path use the CLOSED manufacturing pose, not an animated leaf.
// The envelope is deliberately conservative; contact without penetration is allowed.
function collisionRenderProvider(){
 // Animated meshes are not the saved manufacturing pose. Do not mix the two.
 if(!T()||doorPreviews.size||!renderMeshes.size)return null;
 const cache=new Map();return o=>{if(!cache.has(o.id))cache.set(o.id,sharedRenderedBounds(o));return cache.get(o.id)};
}
// Conservative XY slabs of manufactured glass. In each open interval between
// vertex heights the material boundaries are linear; expand to the extrema at
// both ends. Circular holes are INSCRIBED polygons, so no extra material is removed.
function assemblyGlassVolumes(o,objects){
 const mounts=panelMounts(o.id,objects),hasArc=p=>Array.isArray(p?.bulges)&&p.bulges.some(v=>!Number.isFinite(v)||Math.abs(v)>1e-9);
 const custom=!!o.shape?.length||!!o.holes?.length||mounts.some(a=>a.technicalSpec.holes?.length||a.technicalSpec.cutouts?.length);
 if(!custom)return null;
 if(hasArc(o.cadProfile)||mounts.some(a=>a.technicalSpec.exactPaths?.some(hasArc)))return null;
 try{
  const derived=technicalGlassShape(o,[],null,[],objects),holes=technicalHoles(o,null,[],objects);
  if(holes.length>20||derived.outline.length>300||derived.voids.reduce((n,r)=>n+r.length,0)>500)return null;
  if(!window.VSGeometry.validate(derived.outline,holes,derived.voids).ok)return null;
  const rings=[derived.outline,...derived.voids,...holes.map(h=>h.type==='slot'&&h.length>2*h.r?window.VSGeometry.slotOutline(h,32):Array.from({length:24},(_,i)=>{const a=i*Math.PI/12;return [h.x+h.r*Math.cos(a),h.y+h.r*Math.sin(a)]}))];
  if(rings.reduce((n,r)=>n+r.length,0)>500||rings.some(r=>r.some(p=>!p.every(Number.isFinite)||p[0]<-1e-7||p[0]>o.w+1e-7||p[1]<-1e-7||p[1]>o.h+1e-7)))return null;
  const levels=[...new Set(rings.flatMap(r=>r.map(p=>p[1])))].sort((a,b)=>a-b),edges=[];
  for(const ring of rings)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if(a[1]!==b[1])edges.push({a,b,lo:Math.min(a[1],b[1]),hi:Math.max(a[1],b[1])})}
  const xAt=(e,y)=>e.a[0]+(e.b[0]-e.a[0])*(y-e.a[1])/(e.b[1]-e.a[1]),rects=[];
  let previous=new Map();
  for(let i=1;i<levels.length;i++){
   const lo=levels[i-1],hi=levels[i],mid=lo+(hi-lo)/2;
   const active=edges.filter(e=>e.lo<=lo&&e.hi>=hi).sort((a,b)=>xAt(a,mid)-xAt(b,mid)||xAt(a,lo)-xAt(b,lo)||xAt(a,hi)-xAt(b,hi));
   if(active.length%2)return null;
   const steps=Math.min(16,Math.max(1,Math.ceil(active.reduce((m,e)=>Math.max(m,Math.abs(xAt(e,hi)-xAt(e,lo))),0)/20)));
   for(let j=0;j<steps;j++){
    const y0=lo+(hi-lo)*j/steps,y1=j===steps-1?hi:lo+(hi-lo)*(j+1)/steps,next=new Map();
    for(let k=0;k<active.length;k+=2){
     const x0=Math.min(xAt(active[k],y0),xAt(active[k],y1)),x1=Math.max(xAt(active[k+1],y0),xAt(active[k+1],y1));
     if(!Number.isFinite(x0)||!Number.isFinite(x1)||x1<x0)return null;
     if(x1===x0)continue;
     // Merge identical adjacent material rectangles, never approximate their edges inward.
     const key=x0+':'+x1,prior=previous.get(key),r=prior&&prior.y1===y0?prior:{x0,x1,y0,y1};
     if(r!==prior)rects.push(r);r.y1=y1;next.set(key,r);
     if(rects.length>128)return null;
    }
    previous=next;
   }
  }
  if(!rects.length)return null;
  const volumes=rects.map(r=>[(r.x0+r.x1)/2-o.w/2,(r.y0+r.y1)/2-o.h/2,0,r.x1-r.x0,r.y1-r.y0,Math.max(1,o.d)]);
  return volumes.length>1||volumes.some(v=>v[3]<o.w-1e-7||v[4]<o.h-1e-7)?volumes:null;
 }catch(e){return null}
}
// Expand conservative sub-volumes for continuous sweep; never sample endpoints only.
function assemblySweepParts(box){
 const parts=box.volumes?box.volumes.map(v=>sharedVolumePose(box,v)):box.cells?box.cells.map(c=>sharedCellPose(box,c)):null;
 if(!parts?.length)return [box];
 return parts.map(p=>({...p,id:box.id,name:box.name||box.id,detail:true}));
}
function assemblyCollisionEnvelopes(candidate,ids,originals=model().objects,renderedBounds=null){
 const fail=(error,extra={})=>({ok:false,error,...extra}),original=new Map(originals.map(o=>[o.id,o]));
 const moving=[],fixed=[],approximate=new Set(),detailed=new Set(),unsupported=[];
 const valid=b=>b&&['x','y','z','w','h','d','ry'].every(k=>Number.isFinite(b[k]))&&b.w>0&&b.h>0&&b.d>0;
 const name=o=>o.name||o.id;
 const tilted=o=>Math.abs(N(o.rx))>1e-8||Math.abs(N(o.rz))>1e-8;
 const glass=o=>['glass','mirror'].includes(o.kind);
 const isComplex=o=>!!(o.curve||o.trayRadius||o.stairSection||o.drainDetail);
 const nominal=o=>{
  if(!['x','y','z','w','h','d'].every(k=>Number.isFinite(o[k]))||o.w<=0||o.h<=0||o.d<=0||['rx','ry','rz'].some(k=>o[k]!=null&&!Number.isFinite(o[k])))return null;
  const local=glass(o)?glassCollisionBounds(o):{minX:0,maxX:o.w,minY:0,maxY:o.h};if(!local)return null;
  const {minX,maxX,minY,maxY}=local;
  const center=panelVector(o,(minX+maxX-o.w)/2,(minY+maxY-o.h)/2,0);
  let box={id:o.id,name:name(o),x:o.x+center[0],y:o.y+center[1],z:o.z+center[2],w:maxX-minX,h:maxY-minY,d:glass(o)?Math.max(1,o.d):o.d,ry:N(o.ry)};
  if(tilted(o)){
   const points=[];for(const x of [minX-o.w/2,maxX-o.w/2])for(const y of [minY-o.h/2,maxY-o.h/2])for(const z of [-box.d/2,box.d/2])points.push(panelVector(o,x,y,z));
   const span=k=>[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))],ext=points[0].map((_,k)=>span(k));
   box={...box,x:o.x+(ext[0][0]+ext[0][1])/2,y:o.y+(ext[1][0]+ext[1][1])/2,z:o.z+(ext[2][0]+ext[2][1])/2,w:ext[0][1]-ext[0][0],h:ext[1][1]-ext[1][0],d:ext[2][1]-ext[2][0],ry:0};
  }
  return box;
 };
 for(const o of candidate){
  const source=original.get(o.id),target=ids.has(o.id)?moving:fixed;
  if(!source)return fail('Elemento non verificabile: '+name(o));
  // Original GLB or specialised geometry: use its available per-component closed bounds.
  // Never reuse a mesh envelope when X/Z orientation changes outside a rigid Y rotation.
  const meshStatus=renderedBounds&&renderMeshes.get(o.id)?.userData.assetStatus;
  const asset=o.kind==='accessory'||o.kind==='profile'||isComplex(o);
  const canRotateMesh=!tilted(o)&&!tilted(source)||!ids.has(o.id);
  if(asset&&renderedBounds&&canRotateMesh){
   let bounds;try{bounds=renderedBounds(source)}catch(e){bounds={error:e.message}}
   if(bounds?.pending)return fail('Attendi il caricamento del modello 3D: '+name(o),{unverified:true});
   if(bounds?.boxes?.length&&bounds.boxes.every(valid)){
    const delta=ids.has(o.id)?(N(o.ry)-N(source.ry))*Math.PI/180:0,c=Math.cos(delta),s=Math.sin(delta);
    for(const b of bounds.boxes){
     const x=b.x-source.x,z=b.z-source.z;
     target.push({...b,id:o.id,x:o.x+x*c+z*s,y:o.y+b.y-source.y,z:o.z-x*s+z*c,ry:b.ry+delta*180/Math.PI});
    }
    approximate.add(name(o));if(bounds.boxes.some(b=>b.volumes?.length||b.cells?.length))detailed.add(name(o));continue;
   }
   if(isComplex(o)||['original','shared-original'].includes(meshStatus))return fail('Ingombro 3D non verificabile: '+name(o),{unverified:true});
  }
  if(isComplex(o)||asset&&['original','shared-original'].includes(meshStatus)&&!canRotateMesh){unsupported.push(name(o));continue}
  const bbox=nominal(o);if(!bbox||!valid(bbox)){unsupported.push(name(o));continue}
  // The detailed cells use the nominal local center. An expanded outer
  // envelope must stay solid rather than shifting or clipping those cells.
  if(glass(o)&&!tilted(o)&&bbox.w===o.w&&bbox.h===o.h){
   const volumes=assemblyGlassVolumes(o,candidate);
   if(volumes){bbox.volumes=volumes;bbox.glassDetail=true;detailed.add(name(o))}
  }
  if(asset||tilted(o)||glass(o)&&(o.shape?.length||o.cadProfile||o.holes?.length||panelMounts(o.id,candidate).some(a=>a.technicalSpec.cutouts?.length||a.technicalSpec.holes?.length)))approximate.add(name(o));
  target.push(bbox);
 }
 if(unsupported.length)return fail('Ingombro non verificabile: '+unsupported.slice(0,3).join(', ')+(unsupported.length>3?'…':''),{unverified:true});
 const weight=boxes=>boxes.reduce((sum,b)=>sum+(b.volumes?.length||b.cells?.length||1),0);
 if(weight(moving)*weight(fixed)>30000){
  // Fallback to the complete solid envelope of complex glass; do not omit material.
  for(const b of [...moving,...fixed])if(b.glassDetail){delete b.volumes;delete b.glassDetail;if(![...moving,...fixed].some(p=>p!==b&&p.name===b.name&&(p.volumes||p.cells)))detailed.delete(b.name)}
 }
 if(moving.length*fixed.length>10000||weight(moving)*weight(fixed)>30000)return fail('Troppi ingombri da verificare: semplifica la scena',{unverified:true});
 return {ok:true,moving,fixed,approximate:[...approximate],detailed:[...detailed]};
}
// Per-operation drafting clearance; zero preserves the legacy contact policy.
function assemblyClearanceValue(value=0){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?value:null}
function assemblyClearanceError(){return {ok:false,error:'Distanza minima: inserisci un numero da 0 a 100 mm'}}
function assemblyXZPolygon(b){
 const t=N(b.ry)*Math.PI/180,c=Math.cos(t),s=Math.sin(t),points=b.footprint||[[-b.w/2,-b.d/2],[b.w/2,-b.d/2],[b.w/2,b.d/2],[-b.w/2,b.d/2]];
 return points.map(([x,z])=>[b.x+x*c+z*s,b.z-x*s+z*c]);
}
function assemblyEnvelopeDistance(a,b){
 const valid=p=>Array.isArray(p?.footprint)&&p.footprint.length>=3&&p.footprint.every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite));
 if(a.footprint&&!valid(a))a={...a,footprint:null};if(b.footprint&&!valid(b))b={...b,footprint:null};
 const dy=Math.max(0,Math.abs(a.y-b.y)-(a.h+b.h)/2);
 if(sharedConvexOverlap(a,b,0))return dy;
 const aa=assemblyXZPolygon(a),bb=assemblyXZPolygon(b);
 const pointSegment=(p,u,v)=>{const x=v[0]-u[0],z=v[1]-u[1],l=x*x+z*z,t=l?Math.max(0,Math.min(1,((p[0]-u[0])*x+(p[1]-u[1])*z)/l)):0;return Math.hypot(p[0]-u[0]-t*x,p[1]-u[1]-t*z)};
 let dx=Infinity;
 // For separated convex polygons the nearest pair includes a vertex and an edge.
 for(const [from,to] of [[aa,bb],[bb,aa]])for(const p of from)for(let i=0;i<to.length;i++)dx=Math.min(dx,pointSegment(p,to[i],to[(i+1)%to.length]));
 const distance=Math.hypot(dx,dy);return Number.isFinite(distance)?distance:0;
}
// Operation-local broad phase. The bounds enclose the actual expanded parts,
// not just the parent envelope. Outward padding accounts for floating-point
// arithmetic; invalid bounds never authorize skipping a narrow-phase check.
function assemblyPartBounds(b){
 if(!['x','y','z','w','h','d','ry'].every(k=>Number.isFinite(b[k]))||b.w<=0||b.h<=0||b.d<=0)return null;
 if(b.footprint&&(!Array.isArray(b.footprint)||b.footprint.length<3||b.footprint.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))))return null;
 const points=assemblyXZPolygon(b),lo=[Math.min(...points.map(p=>p[0])),b.y-b.h/2,Math.min(...points.map(p=>p[1]))],hi=[Math.max(...points.map(p=>p[0])),b.y+b.h/2,Math.max(...points.map(p=>p[1]))];
 if(![...lo,...hi].every(Number.isFinite))return null;
 const pad=1e-7+32*Number.EPSILON*Math.max(1,...lo.map(Math.abs),...hi.map(Math.abs));
 return {lo:lo.map(v=>v-pad),hi:hi.map(v=>v+pad)};
}
function assemblyBoundsGap(a,b){
 if(!a||!b)return 0;
 return Math.hypot(...a.lo.map((v,i)=>Math.max(0,v-b.hi[i],b.lo[i]-a.hi[i])));
}
function assemblyDistancePack(box){
 const parts=assemblySweepParts(box).map(part=>({part,bounds:assemblyPartBounds(part)}));
 const bounds=parts.length&&parts.every(p=>p.bounds)?{lo:[0,1,2].map(i=>Math.min(...parts.map(p=>p.bounds.lo[i]))),hi:[0,1,2].map(i=>Math.max(...parts.map(p=>p.bounds.hi[i])))}:null;
 return {parts,bounds};
}
function assemblyPairDistance(a,b,aa=assemblyDistancePack(a),bb=assemblyDistancePack(b),stats=null){
 let best=Infinity;
 for(const p of aa.parts)for(const q of bb.parts){
  if(assemblyBoundsGap(p.bounds,q.bounds)>best){if(stats)stats.subpartsPruned++;continue}
  if(stats)stats.subpartsMeasured++;
  best=Math.min(best,assemblyEnvelopeDistance(p.part,q.part));if(best===0)return 0
 }
 return best;
}
function assemblyPairPenetrates(a,b,tolerance=.01){
 if(Math.abs(a.y-b.y)>=(a.h+b.h)/2-tolerance||Math.hypot(a.x-b.x,a.z-b.z)>Math.hypot(a.w,a.d)/2+Math.hypot(b.w,b.d)/2) return false;
 if(a.volumes||a.cells||b.volumes||b.cells){
  const coarse=p=>{const {volumes,cells,...q}=p;return q};
  if(!sharedOverlap(coarse(a),coarse(b),0,-tolerance))return false;
  const aa=assemblySweepParts(a),bb=assemblySweepParts(b);return aa.some(p=>bb.some(q=>sharedOverlap(p,q,0,0)));
 }
 return sharedOverlap(a,b,0,-tolerance);
}
function assemblyPoseCollision(candidate,ids,originals=model().objects,renderedBounds=null,withPreview=false,clearanceMm=0){
 const margin=assemblyClearanceValue(clearanceMm);if(margin===null)return assemblyClearanceError();
 const pack=assemblyCollisionEnvelopes(candidate,ids,originals,renderedBounds);if(!pack.ok)return pack;
 const {moving,fixed,approximate,detailed}=pack,fail=(error,extra={})=>({ok:false,error,...extra});
 const conflicts=new Map();let nearest=null;
 const distanceStats={pairsMeasured:0,pairsPruned:0,subpartsMeasured:0,subpartsPruned:0},packs=new Map();
 const getPack=o=>{if(!packs.has(o))packs.set(o,assemblyDistancePack(o));return packs.get(o)};
 for(const a of moving)for(const b of fixed){
  const penetration=assemblyPairPenetrates(a,b),measure=withPreview||margin>0||penetration;
  if(!measure)continue;
  const aa=getPack(a),bb=getPack(b);
  // A pair may be skipped only when it cannot violate the margin OR improve
  // the exact nearest pair. Penetrations always retain their measured distance.
  if(!penetration&&nearest&&assemblyBoundsGap(aa.bounds,bb.bounds)>Math.max(margin,nearest.distanceMm)){distanceStats.pairsPruned++;continue}
  distanceStats.pairsMeasured++;
  const distance=assemblyPairDistance(a,b,aa,bb,distanceStats);
  const pair={moving:a.name||a.id,blocker:b.name||b.id,movingId:a.id,blockerId:b.id,distanceMm:distance};
  if(measure&&(!nearest||distance<nearest.distanceMm))nearest=pair;
  if(!penetration&&!(margin>0&&distance<margin-1e-8))continue;
  const key=JSON.stringify([a.id,b.id]),kind=penetration?'collision':'clearance',old=conflicts.get(key);
  if(old){if(penetration)old.kind='collision';old.distanceMm=Math.min(old.distanceMm,distance)}
  else conflicts.set(key,{...pair,kind,requiredMm:margin});
 }
 const all=[...conflicts.values()],pairCount=all.length,penetrationCount=all.filter(c=>c.kind==='collision').length,clearanceCount=pairCount-penetrationCount;
 const collisions=all.sort((a,b)=>Number(b.kind==='collision')-Number(a.kind==='collision')||a.distanceMm-b.distanceMm).slice(0,12);
 const preview=withPreview?{placementPreview:assemblyPreviewData(moving,fixed,collisions)}:{};
 const meta={nearest,distanceStats,clearanceMm:margin,clearanceCount,penetrationCount,checked:moving.length*fixed.length,approximate:[...approximate],detailed,...(withPreview?{reportConflicts:all}:{}),...preview};
 if(pairCount){const first=collisions.find(c=>c.kind==='collision')||collisions[0];return fail((penetrationCount?'Interferenza nella posizione richiesta: ':'Distanza minima insufficiente nella posizione richiesta: ')+first.moving+' ↔ '+first.blocker,{collisions,pairCount,...meta})}
 return {ok:true,collisions:[],pairCount:0,checked:moving.length*fixed.length,...meta};
}
// Continuous oriented-box SAT for fixed orientations and a linear translation.
// The strict overlap intervals allow mere contact (within the placement tolerance).
function assemblyLinearSweep(a,b,move,tolerance=.01){
 const axes=o=>{const t=N(o.ry)*Math.PI/180;return [[Math.cos(t),0,-Math.sin(t)],[Math.sin(t),0,Math.cos(t)]]};
 const aa=axes(a),bb=axes(b),dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2],diff=[b.x-a.x,b.y-a.y,b.z-a.z];
 const extent=(p,basis,n)=>p.w/2*Math.abs(dot(basis[0],n))+p.d/2*Math.abs(dot(basis[1],n))+p.h/2*Math.abs(n[1]);
 let enter=0,exit=1;
 for(const n of [...aa,...bb,[0,1,0]]){
  const limit=extent(a,aa,n)+extent(b,bb,n)-tolerance,d=dot(diff,n),v=dot(move,n);
  if(limit<=0)return null;
  if(Math.abs(v)<1e-12){if(Math.abs(d)>=limit)return null;continue}
  const t1=(d-limit)/v,t2=(d+limit)/v;
  enter=Math.max(enter,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2));
  if(enter>=exit)return null;
 }
 return {from:Math.max(0,enter),to:Math.min(1,exit)};
}
// Conservative intervals for a simultaneous linear XYZ move and rigid rotation around Y.
// In each interval the midpoint envelope is padded by the maximum displacement
// of any point. Clear intervals can be skipped, regardless of traversal speed.
function assemblyRotationSweep(a,b,pivot,move,angle,budget,maxFraction=1,tolerance=.01){
 const radius=Math.hypot(a.x-pivot.x,a.z-pivot.z)+Math.hypot(a.w,a.d)/2,travel=Math.hypot(move[0],move[2]),speed=travel+radius*Math.abs(angle),vertical=Math.abs(move[1]);
 // Bounding sphere in X/Z, swept vertical range.
 if(Math.min(a.y,a.y+move[1])-a.h/2>=b.y+b.h/2-tolerance||Math.max(a.y,a.y+move[1])+a.h/2<=b.y-b.h/2+tolerance)return null;
 const x0=pivot.x,x1=x0+move[0],z0=pivot.z,z1=z0+move[2],br=Math.hypot(b.w,b.d)/2;
 if(b.x+br<Math.min(x0,x1)-radius||b.x-br>Math.max(x0,x1)+radius||b.z+br<Math.min(z0,z1)-radius||b.z-br>Math.max(z0,z1)+radius)return null;
 const pose=t=>assemblyMotionPose(a,pivot,move,angle,t);
 const scan=(lo,hi,depth)=>{
  if(++budget.used>budget.limit)return {unverified:true};
  const half=(hi-lo)/2,m=pose((lo+hi)/2);
  // Coarse envelopes deliberately omit cell/volume subdivisions during the sweep.
  // Increasing height separately preserves horizontal sliding on the floor.
  const swept={...m,h:m.h+2*vertical*half};
  if(!sharedOverlap(swept,b,speed*half,-tolerance))return null;
  if(depth>=24||Math.max(speed,vertical)*(hi-lo)<=.25)return {from:lo,to:hi,possible:true};
  const mid=(lo+hi)/2;return scan(lo,mid,depth+1)||scan(mid,hi,depth+1);
 };
 return scan(0,maxFraction,0);
}
// Continuous clearance proof using a distance lower bound on each interval.
 // Distance between closed volumes is Lipschitz under rigid motion; a point can
 // travel at most translation + radius * angular travel. Ambiguous intervals
 // are blocked conservatively rather than accepted from discrete samples.
function assemblyClearanceSweep(a,b,pivot,move,angle,margin,budget,maxFraction=1){
 const radius=Math.hypot(a.x-pivot.x,a.z-pivot.z)+Math.hypot(a.w,a.d)/2,speed=Math.hypot(...move)+radius*Math.abs(angle);
 let from=0,to=maxFraction;
 if(Math.abs(angle)<1e-10){
  const broad=assemblyLinearSweep(a,b,move,-margin);if(!broad)return null;
  from=broad.from;to=Math.min(to,broad.to);if(from>to)return null;
 }else{
  const br=Math.hypot(b.w,b.d)/2;
  if(Math.min(a.y,a.y+move[1])-a.h/2>=b.y+b.h/2+margin||Math.max(a.y,a.y+move[1])+a.h/2<=b.y-b.h/2-margin)return null;
  if(b.x+br+margin<Math.min(pivot.x,pivot.x+move[0])-radius||b.x-br-margin>Math.max(pivot.x,pivot.x+move[0])+radius||b.z+br+margin<Math.min(pivot.z,pivot.z+move[2])-radius||b.z-br-margin>Math.max(pivot.z,pivot.z+move[2])+radius)return null;
 }
 const at=t=>assemblyEnvelopeDistance(assemblyMotionPose(a,pivot,move,angle,t),b);
 if(at(from)<margin-1e-8)return {from,to:from,kind:'clearance'};
 const scan=(lo,hi,depth)=>{
  if(++budget.used>budget.limit)return {unverified:true};
  const mid=(lo+hi)/2,d=at(mid),bound=speed*(hi-lo)/2;
  if(d-bound>=margin-1e-8)return null;
  if(depth>=24||bound<=.05)return {from:lo,to:hi,possible:true,kind:'clearance'};
  return scan(lo,mid,depth+1)||scan(mid,hi,depth+1);
 };
 return scan(from,to,0);
}
// Validate each segment against ALL original external envelopes. Waypoints are
// absolute anchor poses; the parts are never moved or re-rounded at intermediate steps.
function assemblyRoutePose(box,route,t){
 const index=Math.min(route.length-2,Math.floor(t*(route.length-1))),u=t*(route.length-1)-index;
 const first=route[0],a=route[index],b=route[index+1],at=k=>a[k]+(b[k]-a[k])*u;
 return assemblyMotionPose(box,first,['x','y','z'].map(k=>at(k)-first[k]),(at('ry')-first.ry)*Math.PI/180,1);
}
function assemblyRouteCost(route,radius){
 let length=0,cost=0;for(let i=1;i<route.length;i++){const a=route[i-1],b=route[i],d=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);length+=d;cost+=d+radius*Math.abs(b.ry-a.ry)*Math.PI/180}
 return {length,cost};
}
function assemblySweptBounds(part,pivot,move,angle){
 const start=assemblyPartBounds(part);if(!start||part.footprint||!move.every(Number.isFinite)||!Number.isFinite(angle))return null;
 const travelPad=1e-7+32*Number.EPSILON*Math.max(1,...move.map(Math.abs));
 if(angle===0)return {lo:start.lo.map((v,i)=>v+Math.min(0,move[i])-travelPad),hi:start.hi.map((v,i)=>v+Math.max(0,move[i])+travelPad)};
 // Rotation can exceed both endpoint bounds. Enclose the entire angular
 // sweep by the radius about the moving reference, not the endpoints.
 const radius=Math.hypot(part.x-pivot.x,part.z-pivot.z)+Math.hypot(part.w,part.d)/2;
 const pad=1e-7+32*Number.EPSILON*Math.max(1,Math.abs(pivot.x),Math.abs(pivot.z),radius,Math.abs(move[0]),Math.abs(move[2]));
 const lo=[pivot.x+Math.min(0,move[0])-radius-pad,start.lo[1]+Math.min(0,move[1])-travelPad,pivot.z+Math.min(0,move[2])-radius-pad],hi=[pivot.x+Math.max(0,move[0])+radius+pad,start.hi[1]+Math.max(0,move[1])+travelPad,pivot.z+Math.max(0,move[2])+radius+pad];
 return [...lo,...hi].every(Number.isFinite)?{lo,hi}:null;
}
function assemblyRouteSweep(moving,fixed,route,budget,margin=0){
 let checked=0;
 const fixedBounds=fixed.map(b=>b.footprint?null:assemblyPartBounds(b)),sweepStats={pairsPruned:0,pairsMeasured:0};
 for(let i=1;i<route.length;i++){
  const first=route[0],a=route[i-1],b=route[i],move=['x','y','z'].map(k=>b[k]-a[k]),angle=(b.ry-a.ry)*Math.PI/180;
  const posed=moving.map(o=>assemblyMotionPose(o,first,['x','y','z'].map(k=>a[k]-first[k]),(a.ry-first.ry)*Math.PI/180,1));
  let earliest=null;
  for(const part of posed){
   const swept=assemblySweptBounds(part,a,move,angle);
   for(let j=0;j<fixed.length;j++){
   const obstacle=fixed[j];
   if(++budget.pairs>budget.pairLimit)return {unverified:true,checked,sweepStats};
   checked++;
   // A conservative enclosing volume proves separation only strictly
   // beyond the requested clearance. Otherwise retain the original solver.
   if(assemblyBoundsGap(swept,fixedBounds[j])>margin){sweepStats.pairsPruned++;continue}
   sweepStats.pairsMeasured++;
   const tolerance=part.detail||obstacle.detail?0:.01;
   const physical=Math.abs(angle)<1e-10?assemblyLinearSweep(part,obstacle,move,tolerance):assemblyRotationSweep(part,obstacle,a,move,angle,budget,earliest?.from??1,tolerance);
   if(physical?.unverified)return {unverified:true,checked,sweepStats};
   const gap=margin>0?assemblyClearanceSweep(part,obstacle,a,move,angle,margin,budget,Math.min(physical?.from??1,earliest?.from??1)):null;
   if(gap?.unverified)return {unverified:true,checked,sweepStats};
   const hit=gap&&(!physical||gap.from<physical.from)?gap:physical?{...physical,kind:'collision'}:null;
   if(hit&&(!earliest||hit.from<earliest.from||(hit.from===earliest.from&&hit.kind==='collision'&&earliest.kind!=='collision')))earliest={...hit,moving:part.name||part.id,blocker:obstacle.name||obstacle.id,movingId:part.id,blockerId:obstacle.id,segment:i,requiredMm:margin};
   if(earliest?.from===0)break;
   }
  }
  if(earliest)return {earliest,checked,sweepStats};
 }
 return {checked,sweepStats};
}
function assemblyRouteCandidates(moving,fixed,start,end,blockerId,margin=0){
 const keys=['x','y','z'],angle=Math.abs(end.ry-start.ry),radius=Math.max(0,...moving.map(b=>Math.hypot(b.x-start.x,b.z-start.z)+Math.hypot(b.w,b.d)/2)),lower=[Infinity,Infinity,Infinity],upper=[-Infinity,-Infinity,-Infinity];
 for(const b of moving)for(const p of assemblyPreviewCorners(b))for(let i=0;i<3;i++){lower[i]=Math.min(lower[i],p[i]-start[keys[i]]);upper[i]=Math.max(upper[i],p[i]-start[keys[i]])}
 if(angle>1e-8){lower[0]=lower[2]=-radius;upper[0]=upper[2]=radius}
 const obstacles=fixed.filter(b=>b.id===blockerId),routes=[],seen=new Set(),add=route=>{
  const unique=route.filter((p,i)=>!i||keys.concat('ry').some(k=>Math.abs(p[k]-route[i-1][k])>1e-8));
  if(unique.length<3||unique.length>5)return;const sig=JSON.stringify(unique);if(seen.has(sig))return;seen.add(sig);routes.push(unique)
 };
 if(angle>1e-8){add([start,{...start,ry:end.ry},end]);add([start,{...end,ry:start.ry},end])}
 // Try lateral detours and lifting (never an additional downward detour).
 // The candidate clearance is a virtual routing heuristic, not a mounting tolerance.
 for(const group of [obstacles,fixed]){
  if(!group.length)continue;
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const b of group)for(const p of assemblyPreviewCorners(b))for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i])}
  for(const i of [0,2,1])for(const direction of i===1?[1]:[-1,1]){
   const k=keys[i],offset=direction<0?lo[i]-upper[i]-Math.max(start[k],end[k])-50-margin:hi[i]-lower[i]-Math.min(start[k],end[k])+50+margin;
   if(!Number.isFinite(offset)||offset*direction<=0||Math.abs(offset)>10000)continue;
   for(const extra of [0,250]){const d=offset+direction*extra;if(Math.abs(d)>10000)continue;
    add([start,{...start,[k]:start[k]+d},{...end,[k]:end[k]+d},end]);
   }
  }
 }
 return routes.sort((a,b)=>assemblyRouteCost(a,radius).cost-assemblyRouteCost(b,radius).cost);
}
function assemblyValidateRoute(route,start,end){
 const keys=['x','y','z','ry'],lo=Math.min(start.ry,end.ry),hi=Math.max(start.ry,end.ry);
 if(!Array.isArray(route)||route.length<2||route.length>5||route.some(p=>!p||keys.some(k=>!Number.isFinite(p[k]))||p.ry<lo-1e-8||p.ry>hi+1e-8))return false;
 if(keys.some(k=>Math.abs(route[0][k]-start[k])>1e-8||Math.abs(route.at(-1)[k]-end[k])>1e-8))return false;
 for(let i=1;i<route.length;i++){
  if((route[i].ry-route[i-1].ry)*(end.ry-start.ry)<-1e-8)return false;
  if(['x','y','z'].some(k=>route[i][k]<Math.min(start[k],end[k])-10000.000001||route[i][k]>Math.max(start[k],end[k])+10000.000001))return false;
 }
 return true;
}
function assemblyPathCollision(candidate,ids,pivotId,originals=model().objects,renderedBounds=null,withPreview=false,routeOptions={}){
 const margin=assemblyClearanceValue(routeOptions.clearanceMm);if(margin===null)return assemblyClearanceError();
 const fail=(error,extra={})=>({ok:false,error,...extra}),original=new Map(originals.map(o=>[o.id,o])),end=new Map(candidate.map(o=>[o.id,o]));
 const pivot=original.get(pivotId),target=end.get(pivotId),tilted=o=>Math.abs(N(o.rx))>1e-8||Math.abs(N(o.rz))>1e-8;
 if(!pivot||!target)return fail('Riferimento percorso mancante',{unverified:true});
 const angle=(N(target.ry)-N(pivot.ry))*Math.PI/180,move=[target.x-pivot.x,target.y-pivot.y,target.z-pivot.z];
 if(!Number.isFinite(angle)||!move.every(Number.isFinite)||Math.abs(angle)>2*Math.PI+1e-8)return fail('Per il percorso usa una rotazione Y di massimo 360° per volta',{unverified:true});
 if(Math.abs(N(target.rx)-N(pivot.rx))>1e-8||Math.abs(N(target.rz)-N(pivot.rz))>1e-8||Math.abs(angle)>1e-8&&(tilted(pivot)||tilted(target)))return fail('Percorso verificabile solo per traslazione e rotazione attorno a Y di una lastra verticale',{unverified:true});
 // Verify that the proposed final coordinates represent the same rigid path,
 // allowing only the existing rounding of mounting positions (0.1 mm).
 const c=Math.cos(angle),s=Math.sin(angle);
 for(const id of ids){
  const a=original.get(id),b=end.get(id);if(!a||!b)return fail('Elemento del percorso non disponibile',{unverified:true});
  const x=a.x-pivot.x,z=a.z-pivot.z,expected=[pivot.x+move[0]+x*c+z*s,a.y+move[1],pivot.z+move[2]-x*s+z*c];
  if(!expected.every(Number.isFinite)||Math.hypot(b.x-expected[0],b.y-expected[1],b.z-expected[2])>.25)return fail('Percorso non rigido: riconferma la posizione di '+(a.name||a.id),{unverified:true});
  for(const axis of [[1,0,0],[0,1,0],[0,0,1]]){
   const u=panelVector(a,...axis),v=panelVector(b,...axis),q=[u[0]*c+u[2]*s,u[1],-u[0]*s+u[2]*c];
   if(Math.hypot(v[0]-q[0],v[1]-q[1],v[2]-q[2])>.002)return fail('Percorso non rigido: riconferma l’orientamento di '+(a.name||a.id),{unverified:true});
  }

 }
 const pack=assemblyCollisionEnvelopes(originals,ids,originals,renderedBounds);if(!pack.ok)return pack;
 const coarse=b=>{const {cells,volumes,footprint,...box}=b;return box};
 const moving=pack.moving.map(coarse),fixed=pack.fixed.map(coarse),movingParts=pack.moving.flatMap(assemblySweepParts).map(coarse),fixedParts=pack.fixed.flatMap(assemblySweepParts).map(coarse),budget={used:0,limit:100000,pairs:0,pairLimit:200000};
 const pose=o=>({x:o.x,y:o.y,z:o.z,ry:N(o.ry)}),start=pose(pivot),finish=pose(target);
 const direct=[start,finish],requested=routeOptions.route;
 if(requested&&!assemblyValidateRoute(requested,start,finish))return fail('Percorso alternativo non più valido: ricalcolalo',{unverified:true});
 let route=requested||direct,result=assemblyRouteSweep(movingParts,fixedParts,route,budget,margin),directHit=result.earliest,search=null;
 if(result.unverified)return fail('Percorso troppo complesso: suddividi il movimento in tappe',{unverified:true});
 if(!requested&&routeOptions.findRoute&&directHit){
  const candidates=assemblyRouteCandidates(moving,fixed,start,finish,directHit.blockerId,margin);let attempted=0,limited=false;
  for(const trial of candidates){
   if(!assemblyValidateRoute(trial,start,finish))continue;
   attempted++;const check=assemblyRouteSweep(movingParts,fixedParts,trial,budget,margin);
   if(check.unverified){limited=true;break}
   if(!check.earliest){route=trial;result=check;break}
  }
  search={attempted,limited,found:!result.earliest};
 }
 const alternative=route.length>2,earliest=result.earliest,checked=result.checked;
 const motion=alternative?{pivot,move,angle,fraction:null,route}: {pivot,move,angle,fraction:earliest?.from??null};
 // Failed revalidation is not a valid preview of the old alternative.
 if(earliest&&requested)return fail('Percorso alternativo non più verificato: '+earliest.moving+' ↔ '+earliest.blocker,{pathChecked:true,pathBlocked:true,collisions:[earliest],pairCount:1,fraction:earliest.from,routeInvalid:true,checked,clearanceMm:margin,approximate:pack.approximate,detailed:pack.detailed});
 const preview=withPreview?{placementPreview:assemblyPreviewData(moving,fixed,earliest?[earliest]:directHit&&alternative?[directHit]:[],motion)}:{};
 if(earliest)return fail((earliest.kind==='clearance'?'Distanza minima non verificata lungo il percorso: ':'Interferenza possibile lungo il percorso: ')+earliest.moving+' ↔ '+earliest.blocker,{pathChecked:true,pathBlocked:true,collisions:[earliest],pairCount:1,fraction:earliest.from,clearanceMm:margin,approximate:pack.approximate,detailed:pack.detailed,checked,routeSearch:search,...preview});
 return {ok:true,pathChecked:true,checked,clearanceMm:margin,approximate:pack.approximate,detailed:pack.detailed,collisions:[],pairCount:0,routeSearch:search,...(alternative?{alternativeRoute:route.map(p=>({...p})),routeLength:assemblyRouteCost(route,0).length,...(directHit?{directObstacle:{...directHit}}:{})}:{}),...preview};
}
function assemblyPlacementCheck(candidate,ids,id,options={}){
 const margin=assemblyClearanceValue(options.clearanceMm);if(margin===null)return assemblyClearanceError();
 const originals=model().objects,provider=collisionRenderProvider(),target=assemblyPoseCollision(candidate,ids,originals,provider,!!(options.preview||options.visualize),margin);
 const wantsPath=!!(options.checkPath||options.route||options.findRoute),finalStatus=Number.isFinite(target.checked)?target.ok?'clear':'blocked':'unverified';
 const metadata={finalStatus,finalPairs:Number.isFinite(target.checked)?target.checked:null,checkedStart:assemblyReportPose(originals.find(o=>o.id===id)),checkedTarget:assemblyReportPose(candidate.find(o=>o.id===id)),movingCount:ids.size,pathStatus:wantsPath?'not_run':'not_requested'};
 if(!target.ok||!wantsPath)return {...target,...metadata};
 const path=assemblyPathCollision(candidate,ids,id,originals,provider,!!(options.preview||options.visualize),{route:options.route,findRoute:options.findRoute,clearanceMm:margin});
 const common={...metadata,pathStatus:path.ok?'clear':path.pathBlocked?'blocked':'unverified',pathPairs:Number.isFinite(path.checked)?path.checked:null,approximate:[...new Set([...(target.approximate||[]),...(path.approximate||[])])],detailed:[...new Set([...(target.detailed||[]),...(path.detailed||[])])]};
 return path.ok?{...target,...common,pathChecked:true,...(path.alternativeRoute?{alternativeRoute:path.alternativeRoute,routeLength:path.routeLength,routeSearch:path.routeSearch,directObstacle:path.directObstacle}:{}),...(path.placementPreview?{placementPreview:path.placementPreview}:{})}:{...path,...common,nearest:target.nearest};
}
// Report data is detached and represents only the checks actually performed.
function assemblyReportPose(o){
 return o?Object.fromEntries(['x','y','z','rx','ry','rz'].map(k=>[k,Number.isFinite(o[k])?o[k]:k.startsWith('r')&&o[k]==null?0:null])):null;
}
function assemblyReportSnapshot(context,result){
 const finite=v=>Number.isFinite(v)?v:null,text=v=>String(v??''),pair=c=>c?{moving:text(c.moving),movingId:text(c.movingId),blocker:text(c.blocker),blockerId:text(c.blockerId),kind:text(c.kind),distanceMm:finite(c.distanceMm),requiredMm:finite(c.requiredMm),segment:finite(c.segment),fraction:finite(c.from),possible:!!c.possible}:null;
 const route=points=>Array.isArray(points)?points.map(p=>({x:finite(p.x),y:finite(p.y),z:finite(p.z),ry:finite(p.ry)})):null;
 const finalStatus=result.finalStatus||'not_run',pathRequested=!!context.checkPath||!!context.route||!!context.findRoute,pathStatus=result.pathStatus||(pathRequested?'not_run':'not_requested');
 const list=(result.reportConflicts||result.collisions||[]).map(pair);
 const overall=result.ok&&finalStatus==='clear'&&(pathStatus==='clear'||pathStatus==='not_requested')?'clear':finalStatus==='blocked'||pathStatus==='blocked'?'blocked':'unverified';
 return {version:'CAD 5.3',schema:1,createdAt:context.createdAt,project:{title:text(context.title),id:text(context.projectId),revision:text(context.revision)},panel:{id:text(context.panelId),name:text(context.panelName)},overall,finalStatus,pathStatus,pathRequested,mode:context.route?'alternative_recheck':context.findRoute?'alternative_search':pathRequested?'direct':'final_only',
  start:assemblyReportPose(result.checkedStart||context.start),requested:assemblyReportPose(context.requested),checkedTarget:assemblyReportPose(result.checkedTarget),clearanceMm:finite(context.clearanceMm),movingCount:finite(result.movingCount),finalPairs:finite(result.finalPairs),pathPairs:finite(result.pathPairs),error:text(result.error),nearest:pair(result.nearest),
  pairCount:finite(result.pairCount),penetrationCount:finite(result.penetrationCount),clearanceCount:finite(result.clearanceCount),conflicts:list,pathFraction:finite(result.fraction),failedSegment:finite(result.collisions?.[0]?.segment),route:route(result.alternativeRoute),requestedRoute:route(context.route),routeLength:finite(result.routeLength),routeSearch:result.routeSearch?{attempted:finite(result.routeSearch.attempted),limited:!!result.routeSearch.limited,found:!!result.routeSearch.found}:null,directObstacle:pair(result.directObstacle),
  approximate:(result.approximate||[]).map(text),detailed:(result.detailed||[]).map(text)};
}
const assemblyReportLabels={clear:'Verificato',blocked:'Bloccato',unverified:'Non verificabile',not_run:'Non eseguito',not_requested:'Non richiesto',collision:'Possibile collisione',clearance:'Distanza insufficiente',alternative_recheck:'Rivalidazione percorso alternativo',alternative_search:'Ricerca percorso alternativo',direct:'Percorso diretto',final_only:'Solo posizione finale'};
const assemblyReportLimitations='Snapshot di verifica virtuale su ingombri conservativi (non misure fisiche). Non certifica montaggio, portata, tolleranze produttive o resistenza strutturale. I contatti interni al gruppo sono esclusi. Il percorso mostra la prima possibile incompatibilità, non tutte le collisioni future. La distanza numerica è riferita alla posizione finale e non al minimo esatto lungo tutta la traiettoria. La ricerca alternativa è limitata e non esaustiva. Ripetere i controlli prima di applicare o dopo qualsiasi modifica della scena.';
function assemblyReportRows(r){
 const label=k=>assemblyReportLabels[k]||k,fmt=v=>v==null?'':v;
 const rows=[],add=(section,field,value='',extra={})=>rows.push([section,field,value,extra.moving||'',extra.movingId||'',extra.blocker||'',extra.blockerId||'',fmt(extra.distanceMm),fmt(extra.requiredMm),fmt(extra.segment),extra.fraction==null?'':extra.fraction*100,fmt(extra.x),fmt(extra.y),fmt(extra.z),fmt(extra.rx),fmt(extra.ry),fmt(extra.rz)]);
 add('Report','Versione',r.version);add('Report','Data ISO',r.createdAt);add('Progetto','Nome',r.project.title);add('Progetto','ID',r.project.id);add('Progetto','Revisione / stato',r.project.revision);add('Riferimento','Lastra',r.panel.name,{movingId:r.panel.id});
 add('Esito','Complessivo',label(r.overall));add('Esito','Posizione finale',label(r.finalStatus));add('Esito','Percorso',label(r.pathStatus));add('Esito','Modalità richiesta',label(r.mode));if(r.error)add('Esito','Motivo',r.error);
 for(const [name,pose] of [['Partenza',r.start],['Destinazione richiesta',r.requested],['Destinazione sottoposta al controllo',r.checkedTarget]])add('Coordinate',name,pose?'':'Non determinata',pose||{});
 for(const [key,value] of [['Margine richiesto (mm)',r.clearanceMm],['Elementi mobili',r.movingCount],['Coppie finali esaminate',r.finalPairs],['Confronti percorso esaminato',r.pathPairs],[r.pathStatus==='blocked'?'Incompatibilità percorso riportate (prima)':'Coppie incompatibili finali',r.pairCount],['Collisioni finali',r.penetrationCount],['Distanze finali insufficienti',r.clearanceCount]])add('Controlli',key,fmt(value));
 if(r.nearest)add('Controlli','Coppia più vicina in posizione finale','',r.nearest);
 if(r.pathFraction!=null)add('Percorso','Limite possibile nella tappa','Non misura esatta',{segment:r.failedSegment,fraction:r.pathFraction});
 for(const c of r.conflicts)add('Incompatibilità',label(c.kind)||'Non verificata',c.possible?'Limite conservativo':'',c);
 if(r.directObstacle)add('Percorso diretto scartato',label(r.directObstacle.kind),'Ostacolo sul diretto, non sull’alternativa',r.directObstacle);
 if(r.routeSearch){add('Ricerca','Tentativi',r.routeSearch.attempted);add('Ricerca','Limite di calcolo',r.routeSearch.limited?'Raggiunto':'Non raggiunto');add('Ricerca','Alternativa verificata',r.routeSearch.found?'Sì':'No')}
 if(r.routeLength!=null)add('Percorso','Lunghezza traslata (mm)',r.routeLength);
 for(const [type,points] of [['Percorso verificato',r.route],['Percorso sottoposto a rivalidazione',r.requestedRoute]])if(points)points.forEach((p,i)=>add(type,i===0?'Partenza':i===points.length-1?'Destinazione':'Tappa '+i,'',{...p,segment:i}));
 for(const name of r.detailed)add('Geometria','Sottovolumi',name);for(const name of r.approximate)add('Geometria','Ingombro indicativo / conservativo',name);
 add('Avvertenza','Ambito',assemblyReportLimitations);return rows;
}
function assemblyReportCsv(r){
 const headers=['Sezione','Voce','Valore','Mobile','ID mobile','Esterno','ID esterno','Distanza (mm)','Margine (mm)','Tappa','Limite tappa (%)','X (mm)','Y (mm)','Z (mm)','Rot X (°)','Rot Y (°)','Rot Z (°)'];
 const cell=v=>{let s=String(v??'');if(typeof v!=='number'&&(/^[\s\u0000-\u001f]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"' };
 return '\uFEFF'+[headers,...assemblyReportRows(r)].map(row=>row.map(cell).join(';')).join('\r\n');
}
function assemblyReportHtml(r){
 const escape=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),label=k=>assemblyReportLabels[k]||k,num=v=>Number.isFinite(v)?String(v):'—';
 const groups=new Map();for(const row of assemblyReportRows(r)){const [section,field,value,m,mid,b,bid,gap,margin,segment,fraction,x,y,z,rx,ry,rz]=row;if(section==='Avvertenza')continue;let detail=[];
  if(value!==''&&value!=null)detail.push(value);
  if(m||mid)detail.push('Mobile: '+m+(mid?' ('+mid+')':''));
  if(b||bid)detail.push('Esterno: '+b+(bid?' ('+bid+')':''));
  if(gap!=='')detail.push('Distanza: '+gap+' mm');if(margin!=='')detail.push('Margine: '+margin+' mm');
  if(segment!=='')detail.push('Tappa: '+segment);if(fraction!=='')detail.push('Limite: '+Math.floor(fraction*100)/100+'%');
  if([x,y,z,rx,ry,rz].some(v=>v!==''))detail.push('X '+num(x)+' · Y '+num(y)+' · Z '+num(z)+' mm; rotazioni X '+num(rx)+' · Y '+num(ry)+' · Z '+num(rz)+'°');
  if(!groups.has(section))groups.set(section,[]);groups.get(section).push([field,detail.join(' | ')||'—']);
 }
 const sections=[...groups].map(([section,rows])=>'<section><h2>'+escape(section)+'</h2><table><tbody>'+rows.map(([k,v])=>'<tr><th scope="row">'+escape(k)+'</th><td>'+escape(v)+'</td></tr>').join('')+'</tbody></table></section>').join('');
 const status=r.overall==='clear'?'ok':r.overall==='blocked'?'bad':'warn';
 return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rapporto geometrico · ${escape(r.project.title)}</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:13px/1.5 system-ui,sans-serif;color:#142d39;max-width:920px;margin:24px auto;padding:18px}h1{font-size:25px;margin:6px 0}h2{font-size:16px;margin:20px 0 7px;break-after:avoid}.head{border-bottom:3px solid #087fbe;padding-bottom:12px}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:16px 0}.summary div{border:1px solid #d6e2e8;border-radius:8px;padding:10px}.summary span{display:block;color:#526b78;font-size:12px}.ok{color:#176847}.bad{color:#ad2333}.warn{color:#9a5c00}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border-bottom:1px solid #dce5e9;padding:7px 8px;vertical-align:top;text-align:left;overflow-wrap:anywhere}th{width:35%;font-weight:600;background:#f4f7f9}tr{break-inside:avoid}aside{background:#f4f7f9;padding:12px;margin:18px 0;border-left:3px solid #087fbe}button{padding:10px 16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}.summary{break-inside:avoid}}</style></head><body><header class="head"><small>Vetro Studio 3D · ${escape(r.version)}</small><h1>Rapporto verifica geometrica</h1><p>${escape(r.project.title)} · ${escape(r.project.revision)} · ${escape(r.createdAt)}</p></header><div class="summary"><div><span>Esito complessivo</span><strong class="${status}">${escape(label(r.overall))}</strong></div><div><span>Posizione finale</span><strong>${escape(label(r.finalStatus))}</strong></div><div><span>Percorso</span><strong>${escape(label(r.pathStatus))}</strong></div><div><span>Margine richiesto</span><strong>${escape(num(r.clearanceMm))} mm</strong></div></div><aside>${escape(assemblyReportLimitations)}</aside>${sections}<button type="button" onclick="window.print()">Stampa / salva PDF</button></body></html>`;
}
function assemblyReportFilename(r){
 const name=r.project.title.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70)||'progetto';
 return 'controllo-geometrico-'+name+'-'+String(r.createdAt).replace(/[^0-9]/g,'').slice(0,14);
}
// A detached view of the envelopes used by the collision solver. Never edits the project.
function assemblyMotionPose(a,pivot,move,angle,t){
 const r=t*angle,c=Math.cos(r),s=Math.sin(r),x=a.x-pivot.x,z=a.z-pivot.z;
 return {...a,x:pivot.x+move[0]*t+x*c+z*s,y:a.y+move[1]*t,z:pivot.z+move[2]*t-x*s+z*c,ry:N(a.ry)+r*180/Math.PI};
}
function assemblyPreviewData(moving,fixed,collisions,motion=null){
 const copy=b=>({id:b.id,name:b.name||b.id,x:b.x,y:b.y,z:b.z,w:b.w,h:b.h,d:b.d,ry:b.ry});
 const movingIds=[...new Set(collisions.map(c=>c.movingId))],blockerIds=[...new Set(collisions.map(c=>c.blockerId))];
 const center=motion?.pivot||moving[0]||{x:0,y:0,z:0},move=motion?.move||[0,0,0];
 const distance=b=>{const v=[b.x-center.x,b.y-center.y,b.z-center.z],length=move.reduce((a,x)=>a+x*x,0),t=length?Math.max(0,Math.min(1,v.reduce((a,x,i)=>a+x*move[i],0)/length)):0;return Math.hypot(...v.map((x,i)=>x-t*move[i]))};
 // Limit drawing complexity, not collision checking. Prioritise every reported obstruction.
 const blockers=new Set(blockerIds),rank=(a,b)=>Number(blockers.has(b.id))-Number(blockers.has(a.id))||distance(a)-distance(b);
 const maxFixed=Math.max(0,240-moving.length),sorted=[...fixed].sort(rank),visible=sorted.filter(b=>blockers.has(b.id));
 for(const b of sorted){if(visible.length>=maxFixed)break;if(!blockers.has(b.id))visible.push(b)}
 if(moving.length+visible.length>480)return {unavailable:true};
 return {moving:moving.map(copy),fixed:visible.map(copy),movingIds,blockerIds,omitted:fixed.length-visible.length,
  motion:motion?{pivot:{x:center.x,y:center.y,z:center.z},move:[...move],angle:motion.angle,fraction:motion.fraction,...(motion.route?{route:motion.route.map(p=>({...p}))}:{})}:null};
}
function assemblyPreviewCorners(b){
 const t=N(b.ry)*Math.PI/180,c=Math.cos(t),s=Math.sin(t),points=[];
 for(const y of [-b.h/2,b.h/2])for(const [x,z] of [[-b.w/2,-b.d/2],[b.w/2,-b.d/2],[b.w/2,b.d/2],[-b.w/2,b.d/2]])points.push([b.x+x*c+z*s,b.y+y,b.z-x*s+z*c]);
 return points;
}
// Assign manufacturing panels to template slots without rescaling their local geometry.
function modelAssignmentPlan(cat,code,assignments,template=null){
 const entry=catalog[cat]?.find(t=>t[0]===code);if(!entry)throw Error('Modello non disponibile');
 const built=template||build(cat,entry),slots=built.objects.filter(o=>['glass','mirror'].includes(o.kind)),sources=glassPanels(),used=new Set(),mapped=new Map(),warnings=[];
 if(!Array.isArray(assignments)||assignments.length!==slots.length)throw Error('Assegnazione non valida');
 for(const [i,id] of assignments.entries()){
  if(!id)continue;
  const source=sources.find(p=>p.id===id),slot=slots[i];
  if(!source||used.has(id))throw Error('Ogni lastra può essere assegnata una sola volta');
  if(source.curve||slot.curve||source.foldRoot||source.foldPartner||slot.foldRoot||slot.foldPartner||source.openingType==='fold'||slot.openingType==='fold')throw Error('Le lastre curve o pieghevoli non sono supportate da questa assegnazione');
  if(source.kind!==slot.kind)throw Error('Vetro e specchio non sono intercambiabili in questa posizione');
  if(Math.abs(source.w-slot.w)>.1||Math.abs(source.h-slot.h)>.1||Math.abs(source.d-slot.d)>.1)warnings.push(source.name+' → '+slot.name+': dimensioni o spessore differenti; verifica il montaggio');
  const expected=slot.shape||[[0,0],[slot.w,0],[slot.w,slot.h],[0,slot.h]],actual=source.shape||[[0,0],[source.w,0],[source.w,source.h],[0,source.h]];
  if(JSON.stringify(expected)!==JSON.stringify(actual))warnings.push(source.name+': sagoma differente da quella prevista dal modello');
  if(model().objects.some(a=>a.attachTo===id))warnings.push(source.name+': accessori originali mantenuti, ferramenta del modello per questa posizione esclusa');
  used.add(id);mapped.set(slot.id,source);
 }
 if(!used.size)throw Error('Assegna almeno una lastra');
 return {built,slots,sources,used,mapped,warnings};
}
function applyModelAssignment(cat,code,assignments,confirmed=false){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 try{
  const {built,slots,sources,used,mapped,warnings}=modelAssignmentPlan(cat,code,assignments);
  if(!confirmed)return {ok:false,error:'Conferma la sostituzione del modello e le eventuali incompatibilità'};
  const previous=model().objects,sourceIds=new Set(sources.map(p=>p.id)),descendants=new Set(sourceIds);
  let changed=true;while(changed){changed=false;for(const o of previous)if(descendants.has(o.attachTo)&&!descendants.has(o.id)){descendants.add(o.id);changed=true}}
  // The new template replaces its environment; all original glass and attached parts survive.
  const excluded=new Set(mapped.keys());changed=true;while(changed){changed=false;for(const o of built.objects)if(excluded.has(o.attachTo)&&!excluded.has(o.id)){excluded.add(o.id);changed=true}}
  const result=built.objects.filter(o=>!excluded.has(o.id)),updates=new Map(),Three=T();
  for(const slot of slots){
   const source=mapped.get(slot.id);if(!source)continue;
   const next={...structuredClone(source),x:slot.x,y:slot.y,z:slot.z,rx:N(slot.rx),ry:N(slot.ry),rz:N(slot.rz),openingType:slot.openingType||'fixed',openingSide:slot.openingSide,slideTravel:slot.slideTravel,interiorTrack:slot.interiorTrack,manual:true,templateSlot:slot.name};
   delete next.foldRoot;delete next.foldPartner;delete next.foldSpan;
   updates.set(source.id,next);result.push(next);
   const children=previous.filter(o=>o.attachTo===source.id);
   if(children.some(o=>!o.technicalSpec)&&!Three)throw Error('Motore 3D necessario per trasferire la ferramenta');
   const quat=o=>new Three.Quaternion().setFromEuler(new Three.Euler(N(o.rx)*Math.PI/180,N(o.ry)*Math.PI/180,N(o.rz)*Math.PI/180,'XYZ'));
   for(const a of children){
    const copy=structuredClone(a);
    if(a.technicalSpec){const [x,y,z]=panelVector(next,a.localX-next.w/2,a.localY-next.h/2,next.d/2);Object.assign(copy,{x:mm(next.x+x),y:mm(next.y+y),z:mm(next.z+z),rx:next.rx,ry:next.ry,rz:next.rz})}
    else {const local=panelVector(source,N(a.x)-N(source.x),N(a.y)-N(source.y),N(a.z)-N(source.z),true),world=panelVector(next,...local),q=quat(next).multiply(quat(source).invert()).multiply(quat(a)),e=new Three.Euler().setFromQuaternion(q,'XYZ');Object.assign(copy,{x:mm(next.x+world[0]),y:mm(next.y+world[1]),z:mm(next.z+world[2]),rx:mm(e.x*180/Math.PI),ry:mm(e.y*180/Math.PI),rz:mm(e.z*180/Math.PI)})}
    updates.set(a.id,copy);
   }
  }
  // Unassigned originals remain separate, not silently deleted.
  const free=sources.filter(p=>!used.has(p.id));
  let right=Math.max(0,...result.filter(o=>['glass','mirror'].includes(o.kind)).map(o=>N(o.x)+Math.hypot(N(o.w),N(o.h),N(o.d))/2));
  for(const source of free){
   const next=structuredClone(source),dx=right+150+Math.hypot(N(source.w),N(source.h),N(source.d))/2-N(source.x);next.x=mm(N(source.x)+dx);next.manual=true;next.openingType='fixed';delete next.foldRoot;delete next.foldPartner;
   updates.set(source.id,next);result.push(next);right=next.x+Math.hypot(N(next.w),N(next.h),N(next.d))/2;
   for(const a of previous.filter(o=>o.attachTo===source.id))updates.set(a.id,{...structuredClone(a),x:mm(N(a.x)+dx)});
  }
  for(const a of previous)if(descendants.has(a.id)&&!sourceIds.has(a.id))result.push(updates.get(a.id)||structuredClone(a));
  if(new Set(result.map(o=>o.id)).size!==result.length)throw Error('Identificativi duplicati: assegnazione annullata');
  remember();doorPreviews.clear();model().objects=result;model().studio={...built.studio,initialized:true,customAssignment:true};model().type=cat;
  U.selected=[...used][0];U.cat=cat;U.tab='objects';resetPresentation();refresh(true);return {ok:true,warnings};
 }catch(e){return {ok:false,error:e.message}}
}
function openLegacyModelAssignment(){
 const sources=glassPanels();if(!sources.length)return toast('Crea prima una lastra nel CAD');
 let cat='doccia',code=catalog[cat][0][0],built=build(cat,catalog[cat][0]),assignments=[];
 const render=()=>{
  const slots=built.objects.filter(o=>['glass','mirror'].includes(o.kind));if(assignments.length!==slots.length)assignments=slots.map(()=> '');
  openModal(`<div class="vsAssembly"><h3>Applica lastre a modello 3D</h3><p class="small">Le lastre originali mantengono sagome, misure e lavorazioni. Le posizioni non assegnate mantengono il vetro standard del modello.</p><div class="vsFieldGrid"><label>Categoria<select class="field" id="vsAssignCat">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${v===cat?'selected':''}>${l}</option>`).join('')}</select></label><label>Modello<select class="field" id="vsAssignModel">${catalog[cat].map(t=>`<option value="${t[0]}" ${t[0]===code?'selected':''}>${esc(t[1])}</option>`).join('')}</select></label></div>
  <div id="vsAssignSlots">${slots.map((slot,i)=>`<div class="vsAssignSlot"><b>${i+1}. ${esc(slot.name)}</b><small>Prevista: ${slot.w} × ${slot.h} × ${slot.d} mm</small><select class="field" data-slot="${i}" ${slot.curve||slot.foldRoot||slot.foldPartner?'disabled':''}><option value="">Mantieni lastra standard</option>${sources.filter(p=>p.kind===slot.kind&&!p.curve&&!p.foldRoot&&!p.foldPartner).map(p=>`<option value="${esc(p.id)}" ${assignments[i]===p.id?'selected':''}>${esc(p.name)} · ${p.w} × ${p.h} × ${p.d} mm</option>`).join('')}</select></div>`).join('')}</div>
  <p class="small">Le lastre originali non assegnate vengono conservate a lato del modello. L’ambiente precedente e i suoi elementi non collegati alle lastre vengono sostituiti.</p><div id="vsAssignWarnings" role="status"></div><label class="label"><input type="checkbox" id="vsAssignConfirm"> Confermo la sostituzione dell’ambiente e la verifica delle differenze dimensionali</label><div class="actions"><button class="btn primary" id="vsAssignApply">Applica modello</button><button class="btn" id="vsAssignCancel">Annulla</button></div></div>`);
  const update=()=>{const w=$id('vsAssignWarnings');try{const p=modelAssignmentPlan(cat,code,assignments,built);w.innerHTML=p.warnings.map(x=>`<p class="small" style="color:#a45b23">${esc(x)}</p>`).join('')||'<p class="small">Nessuna differenza dimensionale rilevata. Verifica comunque ferramenta e montaggio.</p>';$id('vsAssignApply').disabled=!$id('vsAssignConfirm').checked}catch(e){w.textContent=e.message;$id('vsAssignApply').disabled=true}};
  $id('vsAssignCat').onchange=e=>{cat=e.target.value;code=catalog[cat][0][0];built=build(cat,catalog[cat][0]);assignments=[];render()};
  $id('vsAssignModel').onchange=e=>{code=e.target.value;built=build(cat,catalog[cat].find(t=>t[0]===code));assignments=[];render()};
  $id('vsAssignSlots').querySelectorAll('select').forEach(el=>el.onchange=()=>{assignments[Number(el.dataset.slot)]=el.value;$id('vsAssignConfirm').checked=false;update()});
  $id('vsAssignConfirm').onchange=update;$id('vsAssignCancel').onclick=()=>closeModal();
  $id('vsAssignApply').onclick=()=>{const result=applyModelAssignment(cat,code,assignments,$id('vsAssignConfirm').checked);if(!result.ok){$id('vsAssignWarnings').textContent=result.error;return}closeModal();show3D(U.selected);frameModel();toast('Modello applicato: lastre originali conservate')};update();
 };render();
}
function openModelAssignment(){
 openModal('<h3>Assegna a modello 3D</h3><p class="small">Parti dalla geometria del modello, poi definisci le lastre nel CAD.</p><div class="actions"><button class="btn primary" onclick="VS.openStairCad()">Scala · progettazione guidata</button><button class="btn primary" onclick="VS.openBalustradeCad()">Parapetto · progettazione guidata</button><button class="btn primary" onclick="VS.openStorefrontCad()">Vetrata · progettazione guidata</button><button class="btn primary" onclick="VS.openShowerCad()">Box doccia · progettazione guidata</button><button class="btn primary" onclick="VS.openDoorCad()">Porta · progettazione guidata</button><button class="btn" onclick="VS.openLegacyModelAssignment()">Altri modelli · assegnazione tradizionale</button></div>');
}
function openBalustradeCad(key='front'){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 const current=model().studio;
 let cfg=current.balustradeCad?structuredClone(current.settings):{width:3040,depth:980,height:1076,thickness:12,layout:'linear',fix:'borchie',handrail:false,runs:{}};
 const equal=(span,n,gap)=>{const total=span-gap*n,w=Math.floor(total/n*1000)/1000;return {gap,panels:Array.from({length:n},(_,i)=>({width:i===n-1?total-w*(n-1):w,height:cfg.height,bolts:0,diameter:18,inset:100,drop:60,material:'clear'}))}};
 const ensure=()=>{const gap=cfg.fix==='montanti'||cfg.fix==='morsetti'?48:cfg.layout==='corner'?Math.max(14,cfg.thickness+2):12;for(const k of cfg.layout==='corner'?['front','side']:['front'])if(!cfg.runs[k])cfg.runs[k]=equal(k==='front'?cfg.width:cfg.depth,k==='front'?3:1,gap)};
 function render(){
  ensure();if(key==='side'&&cfg.layout!=='corner')key='front';
  let detail=cfg.runs[key];const span=key==='front'?cfg.width:cfg.depth;
  openModal(`<div class="vsAssembly"><h3>Parapetto · progettazione guidata CAD 2D</h3><p class="small">Definisci il bordo di montaggio e suddividilo in lastre. Le quote del vetro restano in millimetri.</p><div class="vsFieldGrid"><label>Forma<select class="field" id="bpLayout"><option value="linear" ${cfg.layout==='linear'?'selected':''}>Lineare</option><option value="corner" ${cfg.layout==='corner'?'selected':''}>Ad angolo</option></select></label><label>Fissaggio<select class="field" id="bpFix">${[['borchie','Borchie'],['profilo','Profilo continuo'],['montanti','Montanti'],['morsetti','Morsetti']].map(([v,l])=>`<option value="${v}" ${cfg.fix===v?'selected':''}>${l}</option>`).join('')}</select></label>${[['width','Sviluppo frontale (mm)'],['depth','Profondità soletta (mm)'],['height','Altezza sopra piano (mm)'],['thickness','Spessore vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-bp="${k}" value="${cfg[k]}"></label>`).join('')}</div><label><input id="bpRail" type="checkbox" ${cfg.handrail?'checked':''}> Corrimano continuo</label><h4>Bordo da progettare</h4><select id="bpKey" class="field"><option value="front">Frontale</option>${cfg.layout==='corner'?'<option value="side">Laterale</option>':''}</select><p class="small">Sviluppo: ${span} mm. Mezzo giunto a ogni estremità.</p><div class="vsFieldGrid"><label>Numero lastre<input id="bpCount" class="field" type="number" min="1" max="50" value="${detail.panels.length}"></label><label>Giunto (mm)<input id="bpGap" class="field" type="number" min="0" step="any" value="${detail.gap}"></label></div><button id="bpEqual" class="btn">Suddividi in parti uguali</button><div id="bpPreview"></div><div id="bpRows"></div><p class="small">Borchie e morsetti indicativi: quote e compatibilità strutturale da verificare. Nessuna certificazione di portata.</p><p id="bpError" role="status" style="color:#b42318"></p><div class="actions"><button id="bpApply" class="btn primary">Genera lastre collegate</button><button class="btn" onclick="closeModal()">Annulla</button></div></div>`);
  $id('bpKey').value=key;
  const validate=()=>{try{cfg.runs[key]=structuredClone(detail);const objects=runBalustradeCad(cfg);$id('bpError').textContent='';$id('bpApply').disabled=false;return objects}catch(e){$id('bpError').textContent=e.message;$id('bpApply').disabled=true;return null}};
  const preview=()=>{let x=detail.gap/2;const s=300/span,max=Math.max(1,...detail.panels.map(p=>p.height));$id('bpPreview').innerHTML=`<svg width="100%" height="150" viewBox="-8 ${-max*s-8} 316 ${max*s+30}" aria-label="Anteprima parapetto">${detail.panels.map((p,i)=>{const t=x;x+=p.width+detail.gap;return `<rect x="${t*s}" y="${-p.height*s}" width="${Math.max(0,p.width*s)}" height="${Math.max(0,p.height*s)}" fill="#b9dce6" stroke="#176c73"/><text x="${(t+p.width/2)*s}" y="-5" text-anchor="middle" font-size="9">${i+1}</text>`}).join('')}</svg>`;validate()};
  const rows=()=>{$id('bpRows').innerHTML=detail.panels.map((p,i)=>`<div class="vsAssignSlot"><b>Lastra ${i+1}</b><div class="vsFieldGrid">${[['width','Larghezza (mm)'],['height','Altezza sopra piano (mm)'],...(cfg.fix==='borchie'?[['bolts','Numero borchie'],['diameter','Foro Ø (mm)'],['inset','Margine laterale (mm)'],['drop','Sotto piano (mm)']]:[])].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-row="${i}" data-key="${k}" value="${Number(p[k].toFixed(3))}"></label>`).join('')}</div></div>`).join('');$id('bpRows').querySelectorAll('input').forEach(el=>el.oninput=()=>{detail.panels[+el.dataset.row][el.dataset.key]=el.valueAsNumber;preview()});preview()};
  const change=()=>{const next={...cfg,layout:$id('bpLayout').value,fix:$id('bpFix').value,handrail:$id('bpRail').checked};for(const el of document.querySelectorAll('[data-bp]'))next[el.dataset.bp]=el.valueAsNumber;if(![next.width,next.depth,next.height,next.thickness].every(Number.isFinite)||next.width<100||next.depth<100||next.height<100||next.thickness<1||next.thickness>100){toast('Misure non valide');render();return}if(next.layout!==cfg.layout||next.fix!==cfg.fix||next.width!==cfg.width||next.depth!==cfg.depth){if(!confirm('Ricalcolare le suddivisioni di anteprima? Le lastre salvate non vengono modificate.')){render();return}next.runs={}}cfg=next;render()};
  for(const id of ['bpLayout','bpFix','bpRail'])$id(id).onchange=change;document.querySelectorAll('[data-bp]').forEach(el=>el.onchange=change);
  $id('bpKey').onchange=e=>{cfg.runs[key]=structuredClone(detail);key=e.target.value;render()};
  $id('bpEqual').onclick=()=>{const n=$id('bpCount').valueAsNumber,gap=$id('bpGap').valueAsNumber;if(!Number.isInteger(n)||n<1||n>50||!Number.isFinite(gap)||gap<0||span-gap*n<=0)return toast('Suddivisione non valida');detail=equal(span,n,gap);rows()};
  $id('bpApply').onclick=()=>{const generated=validate();if(!generated)return;
   const prev=model().objects,old=prev.filter(p=>p.balustradeBinding);
   // Keep saved work intact. Reuse the staircase reconciliation for unchanged topology,
   // mapping its neutral horizontal datum to the balcony run.
   try{if(current.balustradeCad){
    const working=generated.map(o=>o.balustradeBinding?{...o,stairBinding:o.balustradeBinding}:o);
    const original=prev.map(o=>o.balustradeBinding?{...o,stairBinding:o.balustradeBinding}:o);
    reconcileStairCad(working,cfg,{stairCad:true,settings:current.settings},original);
    generated.splice(0,generated.length,...working.map(o=>{if(o.balustradeBinding)delete o.stairBinding;return o}));
   }}catch(e){$id('bpError').textContent=e.message;return}
   if(!confirm('Generare il parapetto? L’ambiente precedente sarà sostituito. Le lastre libere e gli accessori associati vengono conservati.'))return;
   const standard=current.category==='parapetto'&&!current.balustradeCad&&!current.customAssignment?build('parapetto',catalog.parapetto.find(t=>t[0]===current.template)||catalog.parapetto[0]).objects.filter(p=>p.kind==='glass'):[];
   const isStandard=p=>!p.manual&&!p.cadProfile&&!(p.holes||[]).length&&!prev.some(a=>a.attachTo===p.id&&a.technicalSpec)&&standard.some(q=>q.name===p.name&&['x','y','z','w','h','d','rx','ry','rz'].every(k=>Math.abs(N(q[k])-N(p[k]))<.01));
   const free=glassPanels().filter(p=>!p.balustradeBinding&&!isStandard(p)),keep=new Set(free.map(p=>p.id));let changed=true;while(changed){changed=false;for(const o of prev)if(keep.has(o.attachTo)&&!keep.has(o.id)){keep.add(o.id);changed=true}}
   const originals=prev.filter(o=>keep.has(o.id)).map(o=>structuredClone(o));const dx=Math.max(0,Math.max(0,...generated.map(o=>N(o.x)+Math.hypot(N(o.w),N(o.d))/2))+200-Math.min(...originals.map(o=>N(o.x)-Math.hypot(N(o.w),N(o.d))/2)));for(const o of originals)o.x+=dx;
   remember();doorPreviews.clear();model().objects=[...generated,...originals];model().studio={category:'parapetto',template:cfg.layout==='corner'?'P04':cfg.fix==='profilo'?'P02':cfg.fix==='montanti'?'P03':'P01',settings:structuredClone(cfg),initialized:true,customAssignment:true,balustradeCad:true};model().type='parapetto';U.selected=generated.find(p=>p.balustradeBinding)?.id||null;closeModal();if(S.view==='cad')$id('page').innerHTML=cadPage();else navigate('cad');refresh(true);if(U.selected)openCad(U.selected);
  };rows();
 }render();
}
function openStorefrontCad(key='front'){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 const current=model().studio;
 let cfg=current.storefrontCad?structuredClone(current.settings):{width:3600,depth:1050,height:2450,thickness:12,layout:'linear',profile:true,runs:{}};
 const equal=(span,n,gap)=>{const total=span-gap*n,w=Math.floor(total/n*1000)/1000;return {gap,panels:Array.from({length:n},(_,i)=>({width:i===n-1?total-w*(n-1):w,height:cfg.height-44,role:'fixed',side:-1,handle:true,material:'clear'}))}};
 const ensure=()=>{for(const k of cfg.layout==='corner'?['front','side']:['front'])if(!cfg.runs[k])cfg.runs[k]=equal(k==='front'?cfg.width:cfg.depth,k==='front'?3:1,cfg.profile?32:Math.max(12,cfg.layout==='corner'?cfg.thickness+2:0))};
 function render(){
  ensure();if(key==='side'&&cfg.layout!=='corner')key='front';
  let detail=cfg.runs[key];const span=key==='front'?cfg.width:cfg.depth;
  openModal(`<div class="vsAssembly"><h3>Vetrata · progettazione guidata CAD 2D</h3><p class="small">Definisci l'apertura, poi suddividila in fissi e ante battenti. Le misure sono quelle del vetro, non del vano.</p><div class="vsFieldGrid"><label>Forma<select class="field" id="sfLayout"><option value="linear" ${cfg.layout==='linear'?'selected':''}>Lineare</option><option value="corner" ${cfg.layout==='corner'?'selected':''}>Ad angolo</option></select></label>${[['width','Sviluppo frontale (mm)'],['depth','Sviluppo laterale (mm)'],['height','Altezza vano (mm)'],['thickness','Spessore vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-sf="${k}" value="${cfg[k]}"></label>`).join('')}</div><label><input id="sfProfile" type="checkbox" ${cfg.profile?'checked':''}> Profili e montanti indicativi</label><h4>Lato da progettare</h4><select id="sfKey" class="field"><option value="front">Frontale</option>${cfg.layout==='corner'?'<option value="side">Laterale</option>':''}</select><p class="small">Sviluppo: ${span} mm · mezzo giunto alle estremità.</p><div class="vsFieldGrid"><label>Numero lastre<input id="sfCount" class="field" type="number" min="1" max="50" value="${detail.panels.length}"></label><label>Giunto (mm)<input id="sfGap" class="field" type="number" min="0" step="any" value="${detail.gap}"></label></div><button id="sfEqual" class="btn">Suddividi in parti uguali</button><div id="sfPreview"></div><div id="sfRows"></div><p class="small">Ante battenti indicative: verifica cerniere, giochi, portata e corsa prima della produzione. Le maniglie indicative non generano fori; usa la libreria tecnica dal CAD.</p><p id="sfError" role="status" style="color:#b42318"></p><div class="actions"><button id="sfApply" class="btn primary">Genera lastre collegate</button><button class="btn" onclick="closeModal()">Annulla</button></div></div>`);
  $id('sfKey').value=key;
  const validate=()=>{try{cfg.runs[key]=structuredClone(detail);const objects=runStorefrontCad(cfg);$id('sfError').textContent='';$id('sfApply').disabled=false;return objects}catch(e){$id('sfError').textContent=e.message;$id('sfApply').disabled=true;return null}};
  const preview=()=>{let x=detail.gap/2;const s=300/span,max=Math.max(1,cfg.height);$id('sfPreview').innerHTML=`<svg width="100%" height="180" viewBox="-8 ${-max*s-8} 316 ${max*s+30}" aria-label="Anteprima vetrata">${detail.panels.map((p,i)=>{const t=x;x+=p.width+detail.gap;return `<rect x="${t*s}" y="${-p.height*s}" width="${Math.max(0,p.width*s)}" height="${Math.max(0,p.height*s)}" fill="${p.role==='swing'?'#d8e9dc':'#b9dce6'}" stroke="#176c73"/><text x="${(t+p.width/2)*s}" y="-10" text-anchor="middle" font-size="9">${p.role==='swing'?'Anta':'Fisso'} ${i+1}</text>`}).join('')}</svg>`;validate()};
  const rows=()=>{$id('sfRows').innerHTML=detail.panels.map((p,i)=>`<div class="vsAssignSlot"><b>Lastra ${i+1}</b><div class="vsFieldGrid">${[['width','Larghezza (mm)'],['height','Altezza vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-row="${i}" data-key="${k}" value="${Number(p[k].toFixed(3))}"></label>`).join('')}<label>Tipo<select class="field" data-row="${i}" data-key="role"><option value="fixed" ${p.role==='fixed'?'selected':''}>Fisso</option><option value="swing" ${p.role==='swing'?'selected':''}>Anta battente</option></select></label>${p.role==='swing'?`<label>Lato cerniere<select class="field" data-row="${i}" data-key="side"><option value="-1" ${p.side===-1?'selected':''}>Sinistra</option><option value="1" ${p.side===1?'selected':''}>Destra</option></select></label><label><input type="checkbox" data-row="${i}" data-key="handle" ${p.handle?'checked':''}> Maniglia indicativa</label>`:''}</div></div>`).join('');$id('sfRows').querySelectorAll('[data-row]').forEach(el=>{const change=()=>{const p=detail.panels[+el.dataset.row],k=el.dataset.key;p[k]=el.type==='checkbox'?el.checked:k==='role'?el.value:k==='side'?Number(el.value):el.valueAsNumber;if(k==='role')rows();else preview()};if(el.type==='number')el.oninput=change;else el.onchange=change});preview()};
  const change=()=>{const next={...cfg,layout:$id('sfLayout').value,profile:$id('sfProfile').checked};for(const el of document.querySelectorAll('[data-sf]'))next[el.dataset.sf]=el.valueAsNumber;if(![next.width,next.depth,next.height,next.thickness].every(Number.isFinite)||next.width<300||next.width>30000||next.depth<300||next.depth>30000||next.height<300||next.height>6000||next.thickness<1||next.thickness>100){toast('Misure non valide');render();return}if(next.layout!==cfg.layout||next.width!==cfg.width||next.depth!==cfg.depth||next.profile!==cfg.profile){if(!confirm('Ricalcolare le suddivisioni di anteprima? Il progetto salvato resta invariato.')){render();return}next.runs={}}cfg=next;render()};
  for(const id of ['sfLayout','sfProfile'])$id(id).onchange=change;document.querySelectorAll('[data-sf]').forEach(el=>el.onchange=change);
  $id('sfKey').onchange=e=>{cfg.runs[key]=structuredClone(detail);key=e.target.value;render()};
  $id('sfEqual').onclick=()=>{const n=$id('sfCount').valueAsNumber,gap=$id('sfGap').valueAsNumber;if(!Number.isInteger(n)||n<1||n>50||!Number.isFinite(gap)||gap<0||span-gap*n<=0)return toast('Suddivisione non valida');detail=equal(span,n,gap);rows()};
  $id('sfApply').onclick=()=>{const generated=validate();if(!generated)return;const prev=model().objects;
   try{if(current.storefrontCad){
    const working=generated.map(o=>o.storefrontBinding?{...o,stairBinding:o.storefrontBinding}:o);
    const original=prev.map(o=>o.storefrontBinding?{...o,stairBinding:o.storefrontBinding}:o);
    // Door machining cannot be transferred to a different role or hinge side silently.
    for(const p of original.filter(o=>o.storefrontBinding)){
     const n=working.find(o=>o.storefrontBinding?.key===p.storefrontBinding.key&&o.storefrontBinding?.index===p.storefrontBinding.index);
     const edited=p.stairCustomized||(p.holes||[]).length||prev.some(a=>a.attachTo===p.id&&!a.stairGenerated);
     if(edited&&(!n||n.openingType!==p.openingType||n.openingSide!==p.openingSide||p.openingType==='swing'&&(working.filter(o=>o.storefrontBinding?.key===p.storefrontBinding.key).length!==original.filter(o=>o.storefrontBinding?.key===p.storefrontBinding.key).length)))throw Error(p.name+': modifica anta con lavorazioni, verifica manuale necessaria');
    }
    reconcileStairCad(working,cfg,{stairCad:true,settings:current.settings},original);
    generated.splice(0,generated.length,...working.map(o=>{if(o.storefrontBinding)delete o.stairBinding;return o}));
   }}catch(e){$id('sfError').textContent=e.message;return}
   if(!confirm('Generare la vetrata? L’ambiente precedente sarà sostituito. Le lastre libere e gli accessori associati vengono conservati.'))return;
   const standard=current.category==='vetrina'&&!current.storefrontCad&&!current.customAssignment?build('vetrina',catalog.vetrina.find(t=>t[0]===current.template)||catalog.vetrina[0]).objects.filter(p=>p.kind==='glass'):[];
   const isStandard=p=>!p.manual&&!p.cadProfile&&!(p.holes||[]).length&&!prev.some(a=>a.attachTo===p.id&&a.technicalSpec)&&standard.some(q=>q.name===p.name&&['x','y','z','w','h','d','rx','ry','rz'].every(k=>Math.abs(N(q[k])-N(p[k]))<.01));
   const free=glassPanels().filter(p=>!p.storefrontBinding&&!isStandard(p)),keep=new Set(free.map(p=>p.id));let changed=true;while(changed){changed=false;for(const o of prev)if(keep.has(o.attachTo)&&!keep.has(o.id)){keep.add(o.id);changed=true}}
   const originals=prev.filter(o=>keep.has(o.id)).map(o=>structuredClone(o));const dx=Math.max(0,Math.max(0,...generated.map(o=>N(o.x)+Math.hypot(N(o.w),N(o.d))/2))+200-Math.min(...originals.map(o=>N(o.x)-Math.hypot(N(o.w),N(o.d))/2)));for(const o of originals)o.x+=dx;
   remember();doorPreviews.clear();model().objects=[...generated,...originals];model().studio={category:'vetrina',template:cfg.layout==='corner'?'V03':'V01',settings:structuredClone(cfg),initialized:true,customAssignment:true,storefrontCad:true};model().type='vetrina';U.selected=generated.find(p=>p.storefrontBinding)?.id||null;closeModal();if(S.view==='cad')$id('page').innerHTML=cadPage();else navigate('cad');refresh(true);if(U.selected)openCad(U.selected);
  };rows();
 }render();
}
function openShowerCad(key='front'){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 const current=model().studio;
 let cfg=current.showerCad?structuredClone(current.settings):{width:1200,depth:900,height:2050,thickness:8,layout:'niche',bottomGap:8,profile:true,runs:{}};
 const equal=(span,n,gap)=>{const total=span-gap*n,w=Math.floor(total/n*1000)/1000;return {gap,panels:Array.from({length:n},(_,i)=>({width:i===n-1?total-w*(n-1):w,height:cfg.height-cfg.bottomGap,role:'fixed',side:-1,handle:true,material:'clear'}))}};
 const ensure=()=>{for(const k of cfg.layout==='three'?['front','right','left']:cfg.layout==='corner'?['front','right']:['front'])if(!cfg.runs[k])cfg.runs[k]=equal(k==='front'?(cfg.layout==='walkin'?cfg.width*2/3:cfg.width):cfg.depth,k==='front'&&cfg.layout!=='walkin'?2:1,Math.max(8,['corner','three'].includes(cfg.layout)?cfg.thickness+2:0))};
 function render(){
  ensure();if(!cfg.runs[key]||(key==='left'&&cfg.layout!=='three')||(key==='right'&&!['corner','three'].includes(cfg.layout)))key='front';
  let detail=cfg.runs[key];const span=key==='front'?(cfg.layout==='walkin'?cfg.width*2/3:cfg.width):cfg.depth;
  openModal(`<div class="vsAssembly"><h3>Box doccia · progettazione guidata CAD 2D</h3><p class="small">Definisci il piatto doccia, poi suddividi ogni lato in fissi, battenti o scorrevoli.</p><div class="vsFieldGrid"><label>Forma<select class="field" id="shLayout">${[['niche','Nicchia'],['corner','Angolare'],['three','Tre lati'],['walkin','Walk-in']].map(([v,l])=>`<option value="${v}" ${cfg.layout===v?'selected':''}>${l}</option>`).join('')}</select></label>${[['width','Sviluppo frontale (mm)'],['depth','Profondità piatto (mm)'],['height','Altezza vano (mm)'],['thickness','Spessore vetro (mm)'],['bottomGap','Gioco inferiore (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-sh="${k}" value="${cfg[k]}"></label>`).join('')}</div><label><input id="shProfile" type="checkbox" ${cfg.profile?'checked':''}> Profili base per vetri fissi</label><h4>Lato da progettare</h4><select id="shKey" class="field"><option value="front">Frontale</option>${['corner','three'].includes(cfg.layout)?'<option value="right">Laterale destro</option>':''}${cfg.layout==='three'?'<option value="left">Laterale sinistro</option>':''}</select><p class="small">Sviluppo: ${span} mm · mezzo giunto alle estremità.</p><div class="vsFieldGrid"><label>Numero lastre<input id="shCount" class="field" type="number" min="1" max="50" value="${detail.panels.length}"></label><label>Giunto (mm)<input id="shGap" class="field" type="number" min="0" step="any" value="${detail.gap}"></label></div><button id="shEqual" class="btn">Suddividi in parti uguali</button><div id="shPreview"></div><div id="shRows"></div><p class="small">Ante e guide indicative: verifica cerniere, tenuta, giochi, portata e corsa prima della produzione. Una scorrevole richiede un fisso adiacente nel verso di apertura. Le maniglie indicative non generano fori; usa la libreria tecnica dal CAD.</p><p id="shError" role="status" style="color:#b42318"></p><div class="actions"><button id="shApply" class="btn primary">Genera lastre collegate</button><button class="btn" onclick="closeModal()">Annulla</button></div></div>`);
  $id('shKey').value=key;
  const validate=()=>{try{cfg.runs[key]=structuredClone(detail);const objects=runShowerCad(cfg);$id('shError').textContent='';$id('shApply').disabled=false;return objects}catch(e){$id('shError').textContent=e.message;$id('shApply').disabled=true;return null}};
  const preview=()=>{let x=detail.gap/2;const s=300/span,max=Math.max(1,cfg.height);$id('shPreview').innerHTML=`<svg width="100%" height="180" viewBox="-8 ${-max*s-8} 316 ${max*s+30}" aria-label="Anteprima doccia">${detail.panels.map((p,i)=>{const t=x;x+=p.width+detail.gap;return `<rect x="${t*s}" y="${-p.height*s}" width="${Math.max(0,p.width*s)}" height="${Math.max(0,p.height*s)}" fill="${p.role!=='fixed'?'#d8e9dc':'#b9dce6'}" stroke="#176c73"/><text x="${(t+p.width/2)*s}" y="-10" text-anchor="middle" font-size="9">${p.role==='slide'?'Scorrevole':p.role==='swing'?'Battente':'Fisso'} ${i+1}</text>`}).join('')}</svg>`;validate()};
  const rows=()=>{$id('shRows').innerHTML=detail.panels.map((p,i)=>`<div class="vsAssignSlot"><b>Lastra ${i+1}</b><div class="vsFieldGrid">${[['width','Larghezza (mm)'],['height','Altezza vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-row="${i}" data-key="${k}" value="${Number(p[k].toFixed(3))}"></label>`).join('')}<label>Tipo<select class="field" data-row="${i}" data-key="role"><option value="fixed" ${p.role==='fixed'?'selected':''}>Fisso</option><option value="swing" ${p.role==='swing'?'selected':''}>Anta battente</option><option value="slide" ${p.role==='slide'?'selected':''}>Anta scorrevole</option></select></label>${p.role!=='fixed'?`<label>${p.role==='slide'?'Verso scorrimento':'Lato cerniere'}<select class="field" data-row="${i}" data-key="side"><option value="-1" ${p.side===-1?'selected':''}>Sinistra</option><option value="1" ${p.side===1?'selected':''}>Destra</option></select></label><label><input type="checkbox" data-row="${i}" data-key="handle" ${p.handle?'checked':''}> Maniglia indicativa</label>`:''}</div></div>`).join('');$id('shRows').querySelectorAll('[data-row]').forEach(el=>{const change=()=>{const p=detail.panels[+el.dataset.row],k=el.dataset.key;p[k]=el.type==='checkbox'?el.checked:k==='role'?el.value:k==='side'?Number(el.value):el.valueAsNumber;if(k==='role')rows();else preview()};if(el.type==='number')el.oninput=change;else el.onchange=change});preview()};
  const change=()=>{const next={...cfg,layout:$id('shLayout').value,profile:$id('shProfile').checked};for(const el of document.querySelectorAll('[data-sh]'))next[el.dataset.sh]=el.valueAsNumber;if(![next.width,next.depth,next.height,next.thickness].every(Number.isFinite)||next.width<300||next.width>6000||next.depth<300||next.depth>6000||next.height<300||next.height>4000||next.thickness<1||next.thickness>100||!Number.isFinite(next.bottomGap)||next.bottomGap<0||next.bottomGap>100){toast('Misure non valide');render();return}if(next.layout!==cfg.layout||next.width!==cfg.width||next.depth!==cfg.depth||next.profile!==cfg.profile){if(!confirm('Ricalcolare le suddivisioni di anteprima? Il progetto salvato resta invariato.')){render();return}next.runs={}}cfg=next;render()};
  for(const id of ['shLayout','shProfile'])$id(id).onchange=change;document.querySelectorAll('[data-sh]').forEach(el=>el.onchange=change);
  $id('shKey').onchange=e=>{cfg.runs[key]=structuredClone(detail);key=e.target.value;render()};
  $id('shEqual').onclick=()=>{const n=$id('shCount').valueAsNumber,gap=$id('shGap').valueAsNumber;if(!Number.isInteger(n)||n<1||n>50||!Number.isFinite(gap)||gap<0||span-gap*n<=0)return toast('Suddivisione non valida');detail=equal(span,n,gap);rows()};
  $id('shApply').onclick=()=>{const generated=validate();if(!generated)return;const prev=model().objects;
   try{if(current.showerCad){
    const working=generated.map(o=>o.showerBinding?{...o,stairBinding:o.showerBinding}:o);
    const original=prev.map(o=>o.showerBinding?{...o,stairBinding:o.showerBinding}:o);
    // Door machining cannot be transherred to a different role or hinge side silently.
    for(const p of original.filter(o=>o.showerBinding)){
     const n=working.find(o=>o.showerBinding?.key===p.showerBinding.key&&o.showerBinding?.index===p.showerBinding.index);
     const edited=p.stairCustomized||(p.holes||[]).length||prev.some(a=>a.attachTo===p.id&&!a.stairGenerated);
     if(edited&&(!n||n.openingType!==p.openingType||n.openingSide!==p.openingSide||p.openingType!=='fixed'&&(working.filter(o=>o.showerBinding?.key===p.showerBinding.key).length!==original.filter(o=>o.showerBinding?.key===p.showerBinding.key).length)))throw Error(p.name+': modifica anta con lavorazioni, verifica manuale necessaria');
    }
    reconcileStairCad(working,cfg,{stairCad:true,settings:current.settings},original);
    generated.splice(0,generated.length,...working.map(o=>{if(o.showerBinding)delete o.stairBinding;return o}));
   }}catch(e){$id('shError').textContent=e.message;return}
   if(!confirm('Generare il box doccia? L’ambiente precedente sarà sostituito. Le lastre libere e gli accessori associati vengono conservati.'))return;
   const standard=current.category==='doccia'&&!current.showerCad&&!current.customAssignment?build('doccia',catalog.doccia.find(t=>t[0]===current.template)||catalog.doccia[0]).objects.filter(p=>p.kind==='glass'):[];
   const isStandard=p=>!p.manual&&!p.cadProfile&&!(p.holes||[]).length&&!prev.some(a=>a.attachTo===p.id&&a.technicalSpec)&&standard.some(q=>q.name===p.name&&['x','y','z','w','h','d','rx','ry','rz'].every(k=>Math.abs(N(q[k])-N(p[k]))<.01));
   const free=glassPanels().filter(p=>!p.showerBinding&&!isStandard(p)),keep=new Set(free.map(p=>p.id));let changed=true;while(changed){changed=false;for(const o of prev)if(keep.has(o.attachTo)&&!keep.has(o.id)){keep.add(o.id);changed=true}}
   const originals=prev.filter(o=>keep.has(o.id)).map(o=>structuredClone(o));const dx=Math.max(0,Math.max(0,...generated.map(o=>N(o.x)+Math.hypot(N(o.w),N(o.d))/2))+200-Math.min(...originals.map(o=>N(o.x)-Math.hypot(N(o.w),N(o.d))/2)));for(const o of originals)o.x+=dx;
   remember();doorPreviews.clear();model().objects=[...generated,...originals];model().studio={category:'doccia',template:cfg.layout==='walkin'?'D01':cfg.layout==='corner'?'D03':'D19',settings:structuredClone(cfg),initialized:true,customAssignment:true,showerCad:true};model().type='doccia';U.selected=generated.find(p=>p.showerBinding)?.id||null;closeModal();if(S.view==='cad')$id('page').innerHTML=cadPage();else navigate('cad');refresh(true);if(U.selected)openCad(U.selected);
  };rows();
 }render();
}
function openDoorCad(){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 const current=model().studio;
 let cfg=current.doorCad?structuredClone(current.settings):{width:950,height:2150,thickness:10,wallDepth:120,bottomGap:8,gap:8,profile:true,panels:[{width:942,height:2132,role:'swing',side:-1,handle:true}]};
 function render(){
  openModal(`<div class="vsAssembly"><h3>Porta · progettazione guidata CAD 2D</h3><p class="small">Imposta il vano, poi scegli la composizione delle lastre. Lo scorrimento esterno è disponibile alle estremità.</p><div class="vsFieldGrid">${[['width','Larghezza vano (mm)'],['height','Altezza vano (mm)'],['wallDepth','Spessore parete (mm)'],['thickness','Spessore vetro (mm)'],['bottomGap','Gioco inferiore (mm)'],['gap','Giunto (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-door="${k}" value="${cfg[k]}"></label>`).join('')}</div><label><input id="dpProfile" type="checkbox" ${cfg.profile?'checked':''}> Telaio e profili indicativi</label><h4>Composizione</h4><div class="actions"><button id="dpSingle" class="btn">Anta singola</button><button id="dpDouble" class="btn">Doppia anta</button><button id="dpSide" class="btn">Anta + fissi laterali</button><button id="dpSlide" class="btn">Scorrevole esterna</button></div><div class="vsFieldGrid"><label>Numero lastre<input id="dpCount" class="field" type="number" min="1" max="12" value="${cfg.panels.length}"></label></div><button id="dpEqual" class="btn">Suddividi in parti uguali</button><div id="dpPreview"></div><div id="dpRows"></div><p class="small">Ferramenta indicativa: non produce forature automatiche. Inserisci accessori con schede approvate dal CAD 2D. Verifica ingombri, giochi, apertura e portata prima della produzione.</p><p id="dpError" role="status" style="color:#b42318"></p><div class="actions"><button id="dpApply" class="btn primary">Genera lastre collegate</button><button class="btn" onclick="closeModal()">Annulla</button></div></div>`);
  const validate=()=>{try{const objects=runDoorCad(cfg);$id('dpError').textContent='';$id('dpApply').disabled=false;return objects}catch(e){$id('dpError').textContent=e.message;$id('dpApply').disabled=true;return null}};
  const preview=()=>{let x=cfg.gap/2;const s=300/Math.max(1,cfg.width),max=Math.max(1,cfg.height);$id('dpPreview').innerHTML=`<svg width="100%" height="180" viewBox="-8 ${-max*s-8} 316 ${max*s+30}" aria-label="Anteprima porta">${cfg.panels.map((p,i)=>{const t=x;x+=p.width+cfg.gap;return `<rect x="${t*s}" y="${-(p.height+cfg.bottomGap)*s}" width="${Math.max(0,p.width*s)}" height="${Math.max(0,p.height*s)}" fill="${p.role==='fixed'?'#b9dce6':'#d8e9dc'}" stroke="#176c73"/><text x="${(t+p.width/2)*s}" y="-12" text-anchor="middle" font-size="9">${p.role==='fixed'?'Fisso':p.role==='slide'?'Scorrevole':'Battente'} ${i+1}</text>`}).join('')}</svg>`;validate()};
  const rows=()=>{$id('dpRows').innerHTML=cfg.panels.map((p,i)=>`<div class="vsAssignSlot"><b>Lastra ${i+1}</b><div class="vsFieldGrid">${[['width','Larghezza (mm)'],['height','Altezza vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-row="${i}" data-key="${k}" value="${Number(p[k].toFixed(3))}"></label>`).join('')}<label>Tipo<select class="field" data-row="${i}" data-key="role">${[['fixed','Fisso'],['swing','Battente'],['slide','Scorrevole esterna']].map(([v,l])=>`<option value="${v}" ${p.role===v?'selected':''}>${l}</option>`).join('')}</select></label>${p.role!=='fixed'?`<label>${p.role==='slide'?'Verso scorrimento':'Lato cerniere'}<select class="field" data-row="${i}" data-key="side"><option value="-1" ${p.side===-1?'selected':''}>Sinistra</option><option value="1" ${p.side===1?'selected':''}>Destra</option></select></label><label><input type="checkbox" data-row="${i}" data-key="handle" ${p.handle?'checked':''}> Maniglia indicativa</label>`:''}</div></div>`).join('');$id('dpRows').querySelectorAll('[data-row]').forEach(el=>{const change=()=>{const p=cfg.panels[+el.dataset.row],k=el.dataset.key;p[k]=el.type==='checkbox'?el.checked:k==='role'?el.value:k==='side'?Number(el.value):el.valueAsNumber;if(k==='role')rows();else preview()};if(el.type==='number')el.oninput=change;else el.onchange=change});preview()};
  const equal=(roles)=>{const n=roles.length,total=cfg.width-cfg.gap*n,w=Math.floor(total/n*1000)/1000;if(total<=0)return toast('Sviluppo insufficiente');cfg.panels=roles.map((role,i)=>({width:i===n-1?total-w*(n-1):w,height:cfg.height-cfg.bottomGap-10,role,side:i===n-1&&n>1?1:-1,handle:true}));$id('dpCount').value=n;rows()};
  document.querySelectorAll('[data-door]').forEach(el=>el.oninput=()=>{cfg[el.dataset.door]=el.valueAsNumber;preview()});$id('dpProfile').onchange=e=>{cfg.profile=e.target.checked;preview()};
  $id('dpSingle').onclick=()=>equal(['swing']);$id('dpDouble').onclick=()=>equal(['swing','swing']);$id('dpSide').onclick=()=>equal(['fixed','swing','fixed']);$id('dpSlide').onclick=()=>equal(['slide']);
  $id('dpEqual').onclick=()=>{const n=$id('dpCount').valueAsNumber;if(!Number.isInteger(n)||n<1||n>12)return toast('Numero lastre non valido');equal(Array.from({length:n},(_,i)=>cfg.panels[i]?.role||(i===0?'swing':'fixed')))};
  $id('dpApply').onclick=()=>{const generated=validate();if(!generated)return;const prev=model().objects;
   try{if(current.doorCad){
    const working=generated.map(o=>o.doorBinding?{...o,stairBinding:o.doorBinding}:o),original=prev.map(o=>o.doorBinding?{...o,stairBinding:o.doorBinding}:o);
    for(const p of original.filter(o=>o.doorBinding)){
     const n=working.find(o=>o.doorBinding?.index===p.doorBinding.index),edited=p.stairCustomized||(p.holes||[]).length||prev.some(a=>a.attachTo===p.id&&!a.stairGenerated);
     if(edited&&(!n||n.openingType!==p.openingType||n.openingSide!==p.openingSide||p.openingType!=='fixed'&&cfg.panels.length!==current.settings.panels.length))throw Error(p.name+': modifica anta con lavorazioni, verifica manuale necessaria');
    }
    reconcileStairCad(working,cfg,{stairCad:true,settings:current.settings},original);generated.splice(0,generated.length,...working.map(o=>{if(o.doorBinding)delete o.stairBinding;return o}));
   }}catch(e){$id('dpError').textContent=e.message;return}
   if(!confirm('Generare la porta? L’ambiente precedente sarà sostituito. Le lastre libere e gli accessori associati vengono conservati.'))return;
   const standard=current.category==='porta'&&!current.doorCad&&!current.customAssignment?build('porta',catalog.porta.find(t=>t[0]===current.template)||catalog.porta[0]).objects.filter(p=>p.kind==='glass'):[];
   const isStandard=p=>!p.manual&&!p.cadProfile&&!(p.holes||[]).length&&!prev.some(a=>a.attachTo===p.id&&a.technicalSpec)&&standard.some(q=>q.name===p.name&&['x','y','z','w','h','d','rx','ry','rz'].every(k=>Math.abs(N(q[k])-N(p[k]))<.01));
   const free=glassPanels().filter(p=>!p.doorBinding&&!isStandard(p)),keep=new Set(free.map(p=>p.id));let changed=true;while(changed){changed=false;for(const o of prev)if(keep.has(o.attachTo)&&!keep.has(o.id)){keep.add(o.id);changed=true}}
   const originals=prev.filter(o=>keep.has(o.id)).map(o=>structuredClone(o));const dx=Math.max(0,Math.max(0,...generated.map(o=>N(o.x)+Math.hypot(N(o.w),N(o.d))/2))+200-Math.min(...originals.map(o=>N(o.x)-Math.hypot(N(o.w),N(o.d))/2)));for(const o of originals)o.x+=dx;
   remember();doorPreviews.clear();model().objects=[...generated,...originals];model().studio={category:'porta',template:cfg.panels.some(p=>p.role==='slide')?'O03':'O01',settings:structuredClone(cfg),initialized:true,customAssignment:true,doorCad:true};model().type='porta';U.selected=generated.find(p=>p.doorBinding)?.id||null;closeModal();if(S.view==='cad')$id('page').innerHTML=cadPage();else navigate('cad');refresh(true);if(U.selected)openCad(U.selected);
  };rows();
 }render();
}
function stairCadHasEdits(){
 return glassPanels().some(p=>(p.stairBinding||p.stairAuto)&&(JSON.stringify(p.holes||[])!==(p.stairBaseline||'[]')||p.cadProfile||model().objects.some(a=>a.attachTo===p.id&&!a.stairGenerated)));
}
// Validate a new stair before replacing any existing objects. Keep machining coordinates in mm.
function reconcileStairCad(generated,cfg,current,previous){
 if(!current.stairCad)return generated;
 const old=previous.filter(p=>p.stairBinding),next=generated.filter(p=>p.stairBinding);
 const edited=p=>p.stairCustomized||JSON.stringify(p.holes||[])!==(p.stairBaseline||'[]')||!!p.cadProfile||previous.some(a=>a.attachTo===p.id&&!a.stairGenerated);
 const changedTopology=['layout','side','placement','fix'].some(k=>cfg[k]!==current.settings[k]);
 if(previous.some(p=>p.stairAuto&&!p.stairBinding&&edited(p)))throw Error('Una lastra standard contiene lavorazioni: personalizza il relativo bordo prima di rigenerare.');
 if(changedTopology&&old.some(edited))throw Error('Cambio di struttura con lavorazioni esistenti: conserva il progetto attuale e crea una nuova configurazione.');
 const G=window.VSGeometry;
 for(const p of old){
  const key=p.stairBinding.key,index=p.stairBinding.index;
  const candidate=next.find(n=>n.stairBinding.key===key&&n.stairBinding.index===index);
  const oldCount=old.filter(n=>n.stairBinding.key===key).length,newCount=next.filter(n=>n.stairBinding.key===key).length;
  if(p.productionProfile&&(!candidate||changedTopology||oldCount!==newCount))throw Error(p.name+': limiti produzione associati alla lastra; conserva la suddivisione o rivedi i limiti prima di rigenerare.');
  if(edited(p)&&!candidate&&oldCount===newCount)throw Error(p.name+': riferimento lastra non trovato; rigenerazione bloccata.');
  if(edited(p)&&(!candidate||oldCount!==newCount))continue;
  if(!candidate||changedTopology||oldCount!==newCount)continue;
  const newId=candidate.id,oldId=p.id;
  const originalParts=previous.filter(a=>a.attachTo===oldId),newParts=generated.filter(a=>a.attachTo===newId);
  if(edited(p)){
   // Preserve edited holes exactly, or recompute their explicit edge references.
   const holes=structuredClone(p.holes||[]);
   for(let i=0;i<holes.length;i++)if(holes[i].edgePlacement)holes[i]=G.locateFromEdges(candidate.shape,[],holes[i],holes[i].edgePlacement);
   for(const source of holes.filter(h=>h.patternId&&h.patternIndex===0&&h.pattern)){
    const copies=G.duplicateHoles(candidate.shape,[],{...source,r:source.pattern.diameter/2},source.pattern);
    const members=holes.filter(h=>h.patternId===source.patternId&&h.patternIndex>0);
    if(members.length!==copies.length)throw Error(p.name+': serie incompleta');
    for(const member of members){const copy=copies[member.patternIndex-1];if(!copy)throw Error('Indice serie non valido');Object.assign(member,copy)}
   }
   const check=G.validate(candidate.shape,holes);if(!check.ok)throw Error(p.name+': '+check.error);
   const bolts=holes.filter(h=>h.stairBoltId);
   if(bolts.length!==(candidate.holes||[]).length)throw Error(p.name+': numero borchie modificato; aggiorna prima la configurazione delle borchie.');
   if(bolts.some((h,i)=>h.stairLibraryItem!==(candidate.holes[i]?.stairLibraryItem)||Math.abs(h.r-candidate.holes[i].r)>.001))throw Error(p.name+': scheda o diametro borchia modificati; verifica prima le lavorazioni esistenti.');
   const pending=[];
   for(const a of originalParts.filter(a=>!a.stairGenerated)){
    if(!a.technicalSpec)throw Error(p.name+': accessorio manuale senza scheda tecnica; verifica prima il trasferimento.');
    if(Math.abs(candidate.d-p.d)>.01)throw Error(p.name+': spessore cambiato con accessori tecnici montati.');
    const copy={...structuredClone(a),attachTo:newId};
    const owner={...candidate,holes};
    // Exclude the new indicative bolt objects (they have no technicalSpec).
    const err=technicalPatternValid(owner,copy.technicalSpec,copy.localX,copy.localY,null,pending);
    if(err)throw Error(p.name+' · '+a.name+': '+err);
    pending.push(copy);
   }
   candidate.holes=holes;
   // Preserve the generated bolt baseline, not the user-edited positions.
   candidate.stairBaseline=JSON.stringify((JSON.parse(candidate.stairBaseline||'[]')).map((h,i)=>h.stairBoltId&&bolts[i]?{...h,stairBoltId:bolts[i].stairBoltId}:h));
   // Keep the flag so future recalculations do not silently discard preserved machining.
   candidate.stairCustomized=true;
   for(let i=generated.length-1;i>=0;i--)if(generated[i].attachTo===newId&&(!generated[i].stairGenerated||generated[i].stairBolt))generated.splice(i,1);
   for(const h of bolts){
    const original=originalParts.find(a=>a.id===h.stairBoltId&&a.stairBolt);if(!original)throw Error(p.name+': borchia non trovata');
    const [x,y,z]=panelVector(candidate,h.x-candidate.w/2,h.y-candidate.h/2,candidate.d/2+.8);
    generated.push({...structuredClone(original),attachTo:newId,x:mm(candidate.x+x),y:mm(candidate.y+y),z:mm(candidate.z+z),rx:candidate.rx,ry:candidate.ry,rz:candidate.rz});
   }
   for(const a of pending){const [x,y,z]=panelVector(candidate,a.localX-candidate.w/2,a.localY-candidate.h/2,candidate.d/2);Object.assign(a,{x:mm(candidate.x+x),y:mm(candidate.y+y),z:mm(candidate.z+z),rx:candidate.rx,ry:candidate.ry,rz:candidate.rz});generated.push(a)}
  }
  candidate.id=oldId;candidate.name=p.name;candidate.glassMaterial=p.glassMaterial;if(p.productionProfile)candidate.productionProfile=structuredClone(p.productionProfile);
  for(const a of generated)if(a.attachTo===newId)a.attachTo=oldId;
 }
 // Transfer machining as a transaction, by station and distance to the stair datum.
 const transfers=new Map(),parts=new Map();
 const destination=(p,x,y)=>{
  const station=p.stairBinding.t0+x;
  const dest=next.find(n=>n.stairBinding.key===p.stairBinding.key&&station>=n.stairBinding.t0&&station<=n.stairBinding.t1);
  if(!dest)throw Error(p.name+': lavorazione nel giunto o fuori dal nuovo sviluppo');
  const oldBottom=p.y-p.h/2,newBottom=dest.y-dest.h/2;
  const oldDatum=p.shape[p.shape.length-1][1]+oldBottom-p.stairBinding.referenceHeight;
  const newDatum=dest.shape[dest.shape.length-1][1]+newBottom-dest.stairBinding.referenceHeight;
  const offset=oldBottom+y-oldDatum-p.stairBinding.slope*x;
  const nx=station-dest.stairBinding.t0;
  return {dest,x:nx,y:newDatum+dest.stairBinding.slope*nx+offset-newBottom};
 };
 for(const p of old){
  const key=p.stairBinding.key,oldCount=old.filter(n=>n.stairBinding.key===key).length,newCount=next.filter(n=>n.stairBinding.key===key).length;
  if(oldCount===newCount||!edited(p))continue;
  const oldParts=previous.filter(a=>a.attachTo===p.id);
  const baseline=JSON.parse(p.stairBaseline||'[]'),bolts=(p.holes||[]).filter(h=>h.stairBoltId);
  if(bolts.length!==baseline.filter(h=>h.stairBoltId).length||bolts.some(h=>!baseline.some(b=>b.stairBoltId===h.stairBoltId&&Math.abs(b.x-h.x)<.001&&Math.abs(b.y-h.y)<.001&&Math.abs(b.r-h.r)<.001)))throw Error(p.name+': borchie personalizzate; mantieni la suddivisione.');
  if(bolts.some(h=>h.patternId))throw Error(p.name+': serie collegata a borchie generate; scollega la serie prima di cambiare suddivisione.');
  const groups=new Map();
  for(const h of (p.holes||[]).filter(h=>!h.stairBoltId)){
   if(h.edgePlacement)throw Error(p.name+': foro vincolato a un bordo della vecchia lastra; scollega il riferimento prima di cambiare suddivisione.');
   const {dest,x,y}=destination(p,h.x,h.y),copy={...structuredClone(h),x,y};
   if(h.patternId){const group=groups.get(h.patternId)||[];group.push({dest,copy});groups.set(h.patternId,group)}
   const list=transfers.get(dest.id)||[];list.push(copy);transfers.set(dest.id,list);
  }
  for(const group of groups.values()){
   if(new Set(group.map(v=>v.dest.id)).size!==1)throw Error(p.name+': una serie attraversa un nuovo giunto; modifica la suddivisione o scollega la serie.');
   const source=group.find(v=>v.copy.patternIndex===0)?.copy,dest=group[0].dest;
   if(!source?.pattern)throw Error(p.name+': serie incompleta');
   // A parallel series refers to an old edge index; do not guess its equivalent.
   if(source.pattern.mode==='parallel')throw Error(p.name+': serie parallela al bordo da riquotare sulla nuova lastra.');
   const copies=G.duplicateHoles(dest.shape,[],{...source,r:source.pattern.diameter/2},source.pattern);
   if(copies.length!==group.length-1)throw Error(p.name+': serie incompleta');
   for(const member of group.filter(v=>v.copy.patternIndex>0)){
    const expected=copies[member.copy.patternIndex-1];
    if(!expected||Math.hypot(expected.x-member.copy.x,expected.y-member.copy.y)>.01)throw Error(p.name+': la nuova inclinazione modifica il passo della serie; verifica manualmente.');
   }
  }
  for(const part of oldParts.filter(a=>!a.stairGenerated)){
   if(!part.technicalSpec)throw Error(p.name+': accessorio senza scheda tecnica, trasferimento manuale necessario.');
   const {dest,x,y}=destination(p,part.localX,part.localY);
   if(Math.abs(dest.d-p.d)>.01)throw Error(p.name+': spessore modificato con ferramenta montata.');
   if(['left','right','top','bottom'].includes(part.mountEdge)||part.technicalSpec.edgeNotch)throw Error(p.name+': accessorio vincolato al bordo o scasso aperto: verifica manuale necessaria.');
   const copy={...structuredClone(part),attachTo:dest.id,localX:x,localY:y,verticalAnchor:null};
   const list=parts.get(dest.id)||[];list.push(copy);parts.set(dest.id,list);
  }
 }
 for(const id of new Set([...transfers.keys(),...parts.keys()])){
  const dest=next.find(n=>n.id===id),combined=[...(dest.holes||[]),...(transfers.get(id)||[])],check=G.validate(dest.shape,combined);
  if(!check.ok)throw Error(dest.name+': trasferimento non valido · '+check.error);
  dest.holes=combined;dest.stairCustomized=true;
  const pending=[];
  for(const part of parts.get(id)||[]){
   const err=technicalPatternValid(dest,part.technicalSpec,part.localX,part.localY,null,pending);
   if(err)throw Error(dest.name+' · '+part.name+': '+err);
   const [x,y,z]=panelVector(dest,part.localX-dest.w/2,part.localY-dest.h/2,dest.d/2);
   Object.assign(part,{x:mm(dest.x+x),y:mm(dest.y+y),z:mm(dest.z+z),rx:dest.rx,ry:dest.ry,rz:dest.rz});
   pending.push(part);
  }
  generated.push(...pending);
 }
 return generated;
}
async function openStairCad(guardKey=null){
 if(model().objects.some(o=>o.sharedMount))return toast('Scollega le cerniere condivise prima di riconfigurare il modello');
 let library=[];try{library=(await api('/technical-accessories')).items||[]}catch(e){toast('Libreria tecnica non disponibile: puoi usare le borchie indicative')}
 const eligible=library.filter(item=>item.status==='approved'&&/borch/i.test(item.category||'')&&item.cut_spec?.holes?.length===1&&!item.cut_spec.cutouts?.length&&Math.abs(Number(item.cut_spec.holes[0].x))<.001&&Math.abs(Number(item.cut_spec.holes[0].y))<.001&&Number(item.cut_spec.holes[0].r)>0);
 const current=model().studio,base=current.category==='scala'?current.settings:build('scala',catalog.scala[0]).studio.settings;
 let cfg={...structuredClone(base),fix:['borchie','profilo'].includes(base.fix)?base.fix:'borchie',cadGuards:structuredClone(base.cadGuards||{}),handrail:false};
 let guards=[],selected=typeof guardKey==='string'?guardKey:'',error='';
 const gather=()=>{guards=[];runStairs({...cfg,cadGuards:{}},g=>guards.push(g));if(!guards.some(g=>g.key===selected))selected=guards[0]?.key};
 const equal=(g,count,gap,height)=>{const total=g.span-gap*count,w=Math.floor(total/count*1000)/1000;return Array.from({length:count},(_,i)=>({width:i===count-1?total-w*(count-1):w,height,bolts:0,diameter:18,drop:64,inset:100}))};
 function render(){
  try{gather()}catch(e){return toast(e.message)}
  const g=guards.find(v=>v.key===selected);if(!g)return toast('Nessun bordo disponibile');
  let detail=cfg.cadGuards[g.key]||{gap:10,panels:equal(g,g.defaultCount,10,cfg.railHeight)};
  openModal(`<div class="vsAssembly"><h3>Scala · progettazione guidata CAD 2D</h3><p class="small">Definisci prima la scala. Ogni bordo ha una suddivisione indipendente; le diagonali seguono alzata e pedata.</p>
  <div class="vsFieldGrid"><label>Tipo scala<select class="field" id="stLayout">${[['straight','Dritta'],['L','A L'],['U','A U']].map(([v,l])=>`<option value="${v}" ${cfg.layout===v?'selected':''}>${l}</option>`).join('')}</select></label><label>Fissaggio<select class="field" id="stFix"><option value="borchie" ${cfg.fix==='borchie'?'selected':''}>Borchie</option><option value="profilo" ${cfg.fix==='profilo'?'selected':''}>Profilo continuo</option></select></label><label>Lato<select class="field" id="stSide">${[['auto','Automatico'],['left','Sinistro'],['right','Destro']].map(([v,l])=>`<option value="${v}" ${cfg.side===v?'selected':''}>${l}</option>`).join('')}</select></label><label>Posizione<select class="field" id="stPlacement"><option value="wall" ${cfg.placement==='wall'?'selected':''}>A parete</option><option value="free" ${cfg.placement!=='wall'?'selected':''}>Libera</option></select></label>
  ${[['steps','Gradini'],['rise','Alzata (mm)'],['tread','Pedata (mm)'],['width','Larghezza scala (mm)'],['thickness','Spessore vetro (mm)']].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-stair="${k}" value="${cfg[k]}"></label>`).join('')}</div>
  <h4>Bordo da progettare</h4><select class="field" id="stGuard">${guards.map(v=>`<option value="${v.key}" ${v.key===selected?'selected':''}>${esc(v.name)} · ${v.key} · ${mm(v.span)} mm</option>`).join('')}</select>
  <p class="small">Sviluppo orizzontale: ${mm(g.span)} mm · inclinazione: ${(Math.atan(g.slope)*180/Math.PI).toFixed(2)}°</p><div class="vsFieldGrid"><label>Numero lastre<input class="field" id="stCount" type="number" min="1" max="50" value="${detail.panels.length}"></label><label>Giunto (mm)<input class="field" id="stGap" type="number" min="0" step="any" value="${detail.gap}"></label><label>Altezza sopra linea scala (mm)<input class="field" id="stHeight" type="number" min="1" value="${detail.panels[0].height}"></label></div><button class="btn" id="stEqual">Suddividi in parti uguali</button>
  <div id="stPreview"></div><div id="stRows"></div><p class="small">La larghezza è orizzontale. È previsto mezzo giunto alle due estremità. Le borchie e i fori sono indicativi: inserisci diametro e quote da scheda tecnica verificata. Nessuna certificazione di portata.</p><p id="stError" role="status" style="color:#b42318"></p><div class="actions"><button class="btn primary" id="stApply">Genera lastre collegate</button><button class="btn" onclick="closeModal()">Annulla</button></div></div>`);
  const store=()=>{cfg.cadGuards[g.key]=structuredClone(detail)};
  const validate=()=>{try{store();for(const detail of Object.values(cfg.cadGuards))for(const p of detail.panels)if(p.boltItem){const latest=eligible.find(i=>i.id===p.boltItem.id);if(!latest||latest.updated_at!==p.boltItem.updated_at)throw Error('Scheda borchia non più disponibile o aggiornata: selezionala nuovamente');}const generated=runStairs(cfg);$id('stError').textContent='';$id('stApply').disabled=false;return generated}catch(e){$id('stError').textContent=e.message;$id('stApply').disabled=true;return null}};
  const preview=()=>{let x=detail.gap/2;const maxH=Math.max(1,...detail.panels.map(p=>p.height))+Math.abs(g.slope*g.span)+260,scale=300/g.span;const shapes=detail.panels.map((p,i)=>{const t=x;x+=p.width+detail.gap;const y=20+Math.max(0,g.slope*g.span)*scale-g.slope*t*scale;return `<polygon points="${t*scale},${y} ${(t+p.width)*scale},${y-g.slope*p.width*scale} ${(t+p.width)*scale},${y-g.slope*p.width*scale-p.height*scale} ${t*scale},${y-p.height*scale}" fill="#b9dce6" stroke="#176c73" stroke-width="1"/>`});$id('stPreview').innerHTML=`<svg width="100%" height="160" viewBox="-10 ${-maxH*scale} 320 ${maxH*scale*2+40}" role="img" aria-label="Anteprima inclinazione e suddivisione">${shapes.join('')}</svg>`;validate()};
  const rows=()=>{$id('stRows').innerHTML=detail.panels.map((p,i)=>`<div class="vsAssignSlot"><b>Lastra ${i+1}</b><div class="vsFieldGrid">${[['width','Larghezza (mm)'],['height','Altezza (mm)'],...(cfg.fix==='borchie'?[['bolts','Borchie'],['diameter','Foro Ø (mm)'],['drop','Sotto linea scala (mm)'],['inset','Margine laterale (mm)']]:[])].map(([k,l])=>`<label>${l}<input class="field" type="number" step="any" data-row="${i}" data-key="${k}" value="${Number(p[k].toFixed(3))}" ${k==='diameter'&&p.boltItem?'readonly':''}></label>`).join('')}</div>${cfg.fix==='borchie'?`<label>Schema foratura borchia<select class="field" data-library-row="${i}"><option value="">Indicativa · diametro manuale</option>${eligible.map(item=>`<option value="${esc(item.id)}" ${p.boltItem?.id===item.id?'selected':''}>${esc(item.code+' · '+item.name)} · Ø ${2*item.cut_spec.holes[0].r} mm</option>`).join('')}${p.boltItem&&!eligible.some(v=>v.id===p.boltItem.id)?`<option value="${esc(p.boltItem.id)}" selected>Scheda non disponibile · riseleziona</option>`:''}</select></label>`:''}</div>`).join('');$id('stRows').querySelectorAll('input').forEach(el=>el.oninput=()=>{detail.panels[+el.dataset.row][el.dataset.key]=el.valueAsNumber;preview()});$id('stRows').querySelectorAll('[data-library-row]').forEach(el=>el.onchange=()=>{const p=detail.panels[+el.dataset.libraryRow],item=eligible.find(v=>v.id===el.value);if(item){p.boltItem=structuredClone(item);p.diameter=2*item.cut_spec.holes[0].r}else delete p.boltItem;rows()});preview()};
  const geometryChange=()=>{if(Object.keys(cfg.cadGuards).length&&!confirm('Cambiare la geometria ricalcola le larghezze proporzionalmente quando la struttura resta compatibile. Le lastre salvate non vengono toccate fino alla conferma. Continuare?')){render();return}const next={...cfg,layout:$id('stLayout').value,fix:$id('stFix').value,side:$id('stSide').value,placement:$id('stPlacement').value};for(const el of document.querySelectorAll('[data-stair]'))next[el.dataset.stair]=el.valueAsNumber;if(!Number.isInteger(next.steps)||next.steps<4||next.steps>100||next.rise<110||next.tread<200||next.width<650||next.thickness<6||![next.rise,next.tread,next.width,next.thickness].every(Number.isFinite)){toast('Misure scala non valide');render();return}const oldGuards=guards.slice(),oldDetails=cfg.cadGuards,oldCfg=cfg;cfg={...next,cadGuards:{}};gather();if(['layout','side','placement','fix'].every(k=>next[k]===oldCfg[k]))for(const g of guards){const previous=oldGuards.find(v=>v.key===g.key),detail=oldDetails[g.key];if(!previous||!detail)continue;const available=g.span-detail.gap*detail.panels.length,oldAvailable=previous.span-detail.gap*detail.panels.length;if(available<=0||oldAvailable<=0)continue;const panels=structuredClone(detail.panels);let remaining=available;panels.forEach((p,i)=>{p.width=i===panels.length-1?remaining:Math.round(p.width*available/oldAvailable*1000)/1000;remaining-=p.width});cfg.cadGuards[g.key]={gap:detail.gap,panels}}render()};
  for(const id of ['stLayout','stFix','stSide','stPlacement'])$id(id).onchange=geometryChange;document.querySelectorAll('[data-stair]').forEach(el=>el.onchange=geometryChange);
  $id('stGuard').onchange=e=>{store();selected=e.target.value;render()};
  $id('stEqual').onclick=()=>{const count=$id('stCount').valueAsNumber,gap=$id('stGap').valueAsNumber,height=$id('stHeight').valueAsNumber;if(!Number.isInteger(count)||count<1||count>50||!Number.isFinite(gap)||gap<0||g.span-gap*count<=0||!Number.isFinite(height)||height<=0)return toast('Suddivisione non valida');detail={gap,panels:equal(g,count,gap,height)};rows()};
  $id('stApply').onclick=()=>{const generated=validate();if(!generated)return;try{reconcileStairCad(generated,cfg,current,model().objects)}catch(e){$id('stError').textContent=e.message;return}if(!confirm('Generare il nuovo modello? Le lastre libere saranno conservate. Cambiando suddivisione, i fori manuali compatibili vengono trasferiti per posizione lungo il bordo; le borchie standard vengono rigenerate. Verifica le quote risultanti.'))return;
   const prev=model().objects;
   const standard=current.category==='scala'&&!current.stairCad&&!current.customAssignment?runStairs(current.settings).filter(p=>p.kind==='glass'):[];
   const isStandard=p=>!p.manual&&!p.cadProfile&&!(p.holes||[]).length&&!prev.some(a=>a.attachTo===p.id&&a.technicalSpec)&&standard.some(q=>q.name===p.name&&['x','y','z','w','h','d','rx','ry','rz'].every(k=>Math.abs(N(q[k])-N(p[k]))<.01)&&JSON.stringify(q.shape)===JSON.stringify(p.shape));
   const free=glassPanels().filter(p=>!p.stairBinding&&!p.stairAuto&&!isStandard(p)),keep=new Set(free.map(p=>p.id));let changed=true;while(changed){changed=false;for(const o of prev)if(keep.has(o.attachTo)&&!keep.has(o.id)){keep.add(o.id);changed=true}}
   const originals=prev.filter(o=>keep.has(o.id)).map(o=>structuredClone(o));const dx=Math.max(0,Math.max(0,...generated.map(o=>N(o.x)+Math.hypot(N(o.w),N(o.d))/2))+200-Math.min(...originals.map(o=>N(o.x)-Math.hypot(N(o.w),N(o.d))/2)));for(const o of originals)o.x+=dx;
   remember();doorPreviews.clear();model().objects=[...generated,...originals];model().studio={category:'scala',template:cfg.layout==='straight'?(cfg.fix==='profilo'?'S02':'S01'):cfg.layout==='L'?'S03':cfg.fix==='profilo'?'S06':'S05',settings:structuredClone(cfg),initialized:true,customAssignment:true,stairCad:true};model().type='scala';U.selected=generated.find(p=>p.stairBinding)?.id||null;closeModal();if(S.view==='cad')$id('page').innerHTML=cadPage();else navigate('cad');refresh(true);if(U.selected)openCad(U.selected);
  };rows();
 }render();
}
function renderAssemblyEnvelopePreview(host,data){
 if(!data)return;
 if(data.unavailable){host.insertAdjacentHTML('beforeend','<p class="small">Anteprima non disponibile: troppi ingombri. Il risultato del controllo resta valido.</p>');return}
 const path=data.motion,route=path?.route,limit=path?.fraction,blocked=limit!=null;
 host.insertAdjacentHTML('beforeend',`<section class="vsAssemblyPreview"><h4>Anteprima 3D · ${route?'percorso alternativo':'ingombri'}</h4><div class="vsAssemblyPreviewTools"><label>Vista <select id="vsPlacementView" class="field"><option value="iso">Assonometria</option><option value="top">Pianta XZ</option><option value="front">Prospetto XY</option></select></label>${path?`<label class="vsPlacementProgress">${route?'Avanzamento tappe':'Movimento'} <output id="vsPlacementPercent" for="vsPlacementSlider"></output><input id="vsPlacementSlider" aria-label="Percentuale movimento" type="range" min="0" max="1000" step="1" value="${blocked?Math.floor(limit*1000):0}"></label>` : ''}</div>
 <canvas id="vsPlacementCanvas" width="760" height="360" role="img" aria-label="Ingombri tridimensionali del movimento e degli ostacoli"></canvas>
 ${path?`<div class="actions"><button type="button" class="btn" id="vsPlacementStart">Inizio</button>${blocked?'<button type="button" class="btn" id="vsPlacementLimit">Limite rilevato</button>':''}<button type="button" class="btn" id="vsPlacementEnd">Destinazione</button></div><p id="vsPlacementStatus" class="small" role="status"></p>`:''}
 <div class="vsPlacementLegend"><span><i style="background:#087fbe"></i> Elementi in movimento</span><span><i style="background:#64748b"></i> Esterni</span>${data.blockerIds.length?`<span><i style="background:#d32f42"></i> ${route?'Ostacolo sul diretto':'Ostacolo segnalato'}</span>`:''}${path?'<span><i style="border:1px dashed #087fbe"></i> Destinazione</span>':''}</div>
 <p class="small">${path?'Involucri usati nel controllo del percorso; il cursore non modifica il modello.':'Involucri nella posizione richiesta; non rappresenta una traiettoria verificata.'} ${data.omitted?'Visualizzati solo gli elementi esterni più vicini e gli ostacoli segnalati; '+data.omitted+' ingombri esterni non mostrati. ':''}La vista mostra gli involucri esterni: fori, scassi e sottovolumi eventualmente verificati non sono disegnati.</p></section>`);
 const canvas=$id('vsPlacementCanvas'),slider=$id('vsPlacementSlider'),view=$id('vsPlacementView'),ctx=canvas.getContext('2d');
 if(!ctx){canvas.replaceWith(document.createTextNode('Anteprima grafica non disponibile su questo dispositivo.'));return}
 const movingIds=new Set(data.movingIds),blockerIds=new Set(data.blockerIds),pose=(b,t)=>route?assemblyRoutePose(b,route,t):path?assemblyMotionPose(b,path.pivot,path.move,path.angle,t):b;
 const project=p=>view.value==='top'?[p[0],p[2]]:view.value==='front'?[p[0],-p[1]]:[.866*p[0]-.5*p[2],.275*p[0]+.476*p[2]-.835*p[1]];
 // Fit a stable view across the whole motion, not the current slider frame.
 const divisions=route?(route.length-1)*16:32,sample=path?Array.from({length:divisions+1},(_,i)=>i/divisions):[1];
 const framePoints=[...data.fixed.flatMap(assemblyPreviewCorners),...data.moving.flatMap(b=>sample.flatMap(t=>assemblyPreviewCorners(pose(b,t))))];
 let fit;
 const fitView=()=>{
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const p of framePoints){const [x,y]=project(p);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
  const scale=Math.min(680/Math.max(1,maxX-minX),280/Math.max(1,maxY-minY));fit={scale,x:(minX+maxX)/2,y:(minY+maxY)/2};
 };
 const at=p=>{const [x,y]=project(p);return [380+(x-fit.x)*fit.scale,180+(y-fit.y)*fit.scale]};
 const outline=(b,color,dashed=false,fill=null,width=1.6)=>{
  const points=assemblyPreviewCorners(b).map(at);ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dashed?[7,5]:[]);
  if(fill){ctx.fillStyle=fill;for(const face of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]){ctx.beginPath();for(const [i,n] of face.entries())i?ctx.lineTo(...points[n]):ctx.moveTo(...points[n]);ctx.closePath();ctx.fill()}}
  ctx.beginPath();for(const [a,b] of [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]){ctx.moveTo(...points[a]);ctx.lineTo(...points[b])}ctx.stroke();ctx.restore();
 };
 const draw=()=>{
  const t=slider?Number(slider.value)/1000:1,after=blocked&&t>=Math.floor(limit*1000)/1000;
  ctx.clearRect(0,0,760,360);ctx.fillStyle='#f3f7fa';ctx.fillRect(0,0,760,360);
  for(const b of data.fixed)if(!blockerIds.has(b.id))outline(b,'#94a3b8',false,'#64748b0b',1.2);
  if(path){
   for(const b of data.moving){outline(b,'#a1aeb9',true);outline(pose(b,1),'#087fbe',true)}
   ctx.save();ctx.strokeStyle='#087fbe';ctx.lineWidth=1.5;ctx.setLineDash([3,5]);
   // Trace the selected anchor centre and representative envelope centres.
   for(const b of [path.pivot,...data.moving.slice(0,12)]){ctx.beginPath();sample.forEach((v,i)=>{const a=pose(b,v),p=at([a.x,a.y,a.z]);i?ctx.lineTo(...p):ctx.moveTo(...p)});ctx.stroke()}ctx.restore();
  }
  for(const b of data.moving){const hit=movingIds.has(b.id)&&(!path||after);outline(pose(b,t),hit?'#b45309':'#087fbe',false,hit?'#f59e0b20':'#0ea5e919',2)}
  for(const b of data.fixed)if(blockerIds.has(b.id))outline(b,'#d32f42',false,'#d32f421b',2.6);
  if(slider){$id('vsPlacementPercent').textContent=(t*100).toFixed(1)+'%';$id('vsPlacementStatus').textContent=blocked?(after?'Da qui il movimento può interferire: i fotogrammi successivi non sono autorizzati.':'Prima del limite prudenziale rilevato.'):route?'Tappa '+Math.min(route.length-1,Math.floor(t*(route.length-1))+1)+' di '+(route.length-1)+' · percorso alternativo verificato.':'Nessuna interferenza rilevata lungo il percorso diretto.';}
 };
 view.onchange=()=>{fitView();draw()};if(slider){slider.oninput=draw;const seek=t=>{slider.value=Math.floor(t*1000);draw()};$id('vsPlacementStart').onclick=()=>seek(0);$id('vsPlacementEnd').onclick=()=>seek(1);if(blocked)$id('vsPlacementLimit').onclick=()=>seek(limit)}
 fitView();draw();
}
function openAssembly(id=U.selected){if(!commercialFeature('simulation'))return toast('Funzionalità non inclusa nel piano attivo');
 const panels=glassPanels();if(!panels.length)return toast('Crea prima almeno una lastra nel CAD');
 const panel=panels.find(p=>p.id===id)||panels[0];
 show3D(panel.id);U.tab='objects';
 const fields=[['x','X · sinistra / destra'],['y','Y · altezza'],['z','Z · profondità'],['rx','Rotazione X'],['ry','Rotazione Y'],['rz','Rotazione Z']];
 const render=()=>{
  const p=glassPanels().find(v=>v.id===U.selected)||panel,shared=sharedFittings(p.id).length>0,group=shared?assemblyGroupMembers(p.id):null;
  openModal(`<div class="vsAssembly"><h3>${shared?'Movimento gruppo collegato':'Assemblaggio libero 3D'}</h3><p class="small">Posiziona le lastre senza cambiare sagome, fori, scassi e quote di produzione.</p>${shared?group.ok?`<p><strong>${group.panels.length} lastre · ${group.hinges.length} cerniere condivise · ${group.members.length} elementi</strong></p><p class="small">Tutto il gruppo segue la lastra di riferimento. Rotazione solo su Y per conservare le cerniere verticali.</p>`:`<p class="danger">${esc(group.error)}</p>`: ''}<label>Lastra<select id="vsAssemblyPanel" class="field">${glassPanels().map(v=>`<option value="${esc(v.id)}" ${p.id===v.id?'selected':''}>${esc(v.name)} · ${v.w} × ${v.h} mm</option>`).join('')}</select></label>
  <div class="vsAssemblyAxes"><span>X · larghezza</span><span>Y · altezza</span><span>Z · profondità</span></div>
  <form id="vsAssemblyForm"><h4>Posizione del centro lastra (mm)</h4><div class="vsFieldGrid">${fields.slice(0,3).map(([k,l])=>`<label>${l}<input required class="field" name="${k}" type="number" step="any" value="${N(p[k])}"></label>`).join('')}</div>
  <h4>Rotazione (gradi)</h4><div class="vsFieldGrid">${fields.slice(3).map(([k,l])=>`<label>${l}<input required class="field" name="${k}" type="number" step="any" value="${N(p[k])}" ${shared&&k!=='ry'?'readonly':''}></label>`).join('')}</div>
  <div class="actions"><button type="button" class="btn" id="vsAssemblyFloor">${shared?'Porta i vetri a Y=0':'Appoggia al piano Y=0'}</button><button type="button" class="btn" id="vsAssemblyReset">Azzera rotazioni</button><button type="button" class="btn" id="vsAssemblyRotate">Ruota Y +90°</button></div>
  <p class="small">Le coordinate si riferiscono al centro della lastra selezionata. Gli accessori collegati seguono il movimento. Nel progetto libero verifica la posizione finale e, se selezionato, un percorso diretto con traslazione e rotazione Y simultanee. Non è una verifica strutturale.</p><p id="vsAssemblyError" role="status" class="small"></p>${model().studio.category==='libero'?`<div class="vsFieldGrid"><label>Distanza minima esterna (mm)<input type="number" class="field" name="clearanceMm" min="0" max="100" step="any" value="0" required></label></div><p class="small">0 = solo compenetrazioni secondo la tolleranza CAD. Un valore positivo richiede spazio anche da pareti e piano modellato, sia in partenza sia durante il percorso. I contatti interni al gruppo restano esclusi.</p><label class="small"><input type="checkbox" name="checkPath" ${shared?'checked':''}> Verifica anche il percorso diretto</label><button type="button" class="btn" id="vsAssemblyCheck">Verifica interferenze</button><div id="vsAssemblyCollision"></div>`:''}
  <div class="actions"><button class="btn primary" type="submit" ${shared&&!group.ok?'disabled':''}>${shared?'Sposta intero gruppo':'Applica posizione'}</button><button type="button" class="btn" id="vsAssemblyDone">Chiudi</button></div></form></div>`);
  const form=$id('vsAssemblyForm'),read=()=>Object.fromEntries(fields.map(([k])=>[k,form.elements[k].valueAsNumber]));
  $id('vsAssemblyPanel').onchange=e=>{select(e.target.value);render()};
  $id('vsAssemblyReset').onclick=()=>{for(const k of ['rx','ry','rz'])form.elements[k].value=0;form.dispatchEvent(new Event('input'))};
  $id('vsAssemblyRotate').onclick=()=>{form.elements.ry.value=N(form.elements.ry.value)+90;form.dispatchEvent(new Event('input'))};
  $id('vsAssemblyFloor').onclick=()=>{const v=read();if(Object.values(v).some(x=>!Number.isFinite(x)))return;if(shared){if(!group.ok)return;const bottom=Math.min(...group.panels.map(o=>o.y-o.h/2));form.elements.y.value=Math.ceil((p.y-bottom)*10)/10;form.dispatchEvent(new Event('input'));return}const candidate={...p,...v},outline=p.shape?.length>=3?p.shape:[[0,0],[p.w,0],[p.w,p.h],[0,p.h]],ys=outline.flatMap(([x,y])=>[-p.d/2,p.d/2].map(z=>panelVector(candidate,x-p.w/2,y-p.h/2,z)[1]));form.elements.y.value=Math.ceil(-Math.min(...ys)*10)/10;form.dispatchEvent(new Event('input'))};
  let selectedRoute=null,lastReport=null;
  const inspect=(preview,findRoute=false)=>{
   const opts={preview,visualize:true,checkCollision:true,checkPath:!!form.elements.checkPath?.checked,clearanceMm:form.elements.clearanceMm?form.elements.clearanceMm.valueAsNumber:0,findRoute,route:selectedRoute},requested=read();
   const context={...opts,createdAt:new Date().toISOString(),title:S.current.title,projectId:S.current.id,revision:deliveryRevision(),panelName:p.name,panelId:p.id,start:assemblyReportPose(p),requested};
   const result=shared?assemblyGroupTransform(p.id,requested,opts):assemblyTransform(p.id,requested,opts);
   lastReport=assemblyReportSnapshot(context,result);return result;
  };
  const showResult=result=>{
   $id('vsAssemblyError').textContent=result.ok?'':result.error;
   const box=$id('vsAssemblyCollision');if(!box)return;
   box.innerHTML=result.ok?`<p class="small" role="status">Nessuna interferenza rilevata nella posizione finale${result.alternativeRoute?' e nel percorso alternativo':result.pathChecked?' e nel percorso diretto':''} · ${result.checked||0} coppie nella posizione finale${result.pathChecked?' · '+result.pathPairs+' nel percorso':''}.${result.approximate?.length?' Alcuni ingombri sono indicativi.':''}</p>`:
    result.collisions?.length?`<p class="danger" role="status">${result.routeInvalid?'Percorso alternativo da ricalcolare.':result.pathBlocked?'Percorso potenzialmente bloccato dal '+Math.floor(result.fraction*100)+'% del movimento.':(result.penetrationCount||0)+' collisioni · '+(result.clearanceCount||0)+' distanze insufficienti.'} Posizione non applicata.</p><ul>${result.collisions.map(c=>`<li>${esc(c.moving)} ↔ ${esc(c.blocker)}${c.kind==='clearance'?' · distanza minima non rispettata':c.kind==='collision'?' · collisione possibile':''}${Number.isFinite(c.distanceMm)?' · '+(Math.floor(c.distanceMm*100)/100).toFixed(2)+' mm':''}</li>`).join('')}</ul><p class="small">Gli ingombri sono conservativi: controlla eventuali contatti voluti.</p>`:'';
   if(Number.isFinite(result.clearanceMm))box.insertAdjacentHTML('beforeend',`<p class="small" id="vsAssemblyClearanceStatus">Distanza richiesta: <strong>${result.clearanceMm} mm</strong>${result.ok&&result.clearanceMm>0?' · margine verificato':''}.</p>`);
   if(result.nearest)box.insertAdjacentHTML('beforeend',`<p class="small" id="vsAssemblyNearest">Distanza minima nella posizione finale: <strong>${(Math.floor(result.nearest.distanceMm*100)/100).toFixed(2)} mm</strong> · ${esc(result.nearest.moving)} ↔ ${esc(result.nearest.blocker)}. Stima prudenziale sugli ingombri verificati, non misura fisica.</p>`);
   else if(result.ok&&!result.checked)box.insertAdjacentHTML('beforeend','<p class="small">Nessun elemento esterno da confrontare.</p>');
   if(result.detailed?.length)box.insertAdjacentHTML('beforeend',`<p class="small" id="vsAssemblyDetail">Controllo con sottovolumi conservativi su ${result.detailed.length} elementi. Le geometrie complesse non verificabili nel dettaglio mantengono l’ingombro pieno.</p>`);
   if(result.alternativeRoute){
    selectedRoute=result.alternativeRoute;
    box.insertAdjacentHTML('beforeend',`<section class="vsAssemblyPreview"><h4>Percorso alternativo verificato</h4><p class="small">${selectedRoute.length-1} tappe · ${Math.round(result.routeLength)} mm di traslazione del riferimento. Applica posizione per confermare dopo un nuovo controllo.</p><ol>${selectedRoute.map((p,i)=>`<li>${i===0?'Partenza':i===selectedRoute.length-1?'Destinazione':'Tappa '+i}: X ${mm(p.x)} · Y ${mm(p.y)} · Z ${mm(p.z)} mm · rotazione Y ${mm(p.ry)}°</li>`).join('')}</ol><button type="button" class="btn" id="vsAssemblyDirect">Torna al percorso diretto</button></section>`);
    $id('vsAssemblyDirect').onclick=()=>{selectedRoute=null;showResult(inspect(true))};
   }else if(result.pathBlocked){
    selectedRoute=null;
    if(result.routeSearch)box.insertAdjacentHTML('beforeend',`<p class="small">Nessun percorso alternativo verificato tra ${result.routeSearch.attempted} tentativi${result.routeSearch.limited?' (limite di calcolo raggiunto)':''}. Non dimostra che non esista un altro percorso.</p>`);
    if(!result.routeSearch)box.insertAdjacentHTML('beforeend','<button type="button" class="btn" id="vsAssemblyFindRoute">Cerca percorso alternativo</button>');
    if($id('vsAssemblyFindRoute'))$id('vsAssemblyFindRoute').onclick=()=>showResult(inspect(true,true));
   }else if(!result.ok)selectedRoute=null;
   if(result.reportConflicts?.length>result.collisions?.length)box.insertAdjacentHTML('beforeend',`<p class="small">Mostrate ${result.collisions.length} di ${result.reportConflicts.length} incompatibilità. L'elenco completo è nel report.</p>`);
   if(lastReport){
    const snapshot=lastReport;
    box.insertAdjacentHTML('beforeend','<div class="actions vsAssemblyReportActions"><button type="button" class="btn" id="vsAssemblyReportHtml">Report tecnico (HTML / PDF)</button><button type="button" class="btn" id="vsAssemblyReportCsv">Esporta controlli CSV</button></div><p class="small">Report dell’ultima verifica, non certificazione. Apri il file HTML per stamparlo o salvarlo in PDF.</p>');
    $id('vsAssemblyReportHtml').onclick=()=>download(assemblyReportFilename(snapshot)+'.html',assemblyReportHtml(snapshot),'text/html;charset=utf-8');
    $id('vsAssemblyReportCsv').onclick=()=>download(assemblyReportFilename(snapshot)+'.csv',assemblyReportCsv(snapshot),'text/csv;charset=utf-8');
   }
   renderAssemblyEnvelopePreview(box,result.placementPreview);
  };
  if($id('vsAssemblyCheck'))$id('vsAssemblyCheck').onclick=()=>{selectedRoute=null;showResult(inspect(true))};
  form.addEventListener('input',e=>{if(e.target.closest?.('#vsAssemblyCollision'))return;selectedRoute=null;lastReport=null;if($id('vsAssemblyCollision'))$id('vsAssemblyCollision').textContent='';$id('vsAssemblyError').textContent=''});
  form.onsubmit=e=>{e.preventDefault();const result=inspect(false);if(!result.ok){showResult(result);return}closeModal();frameModel();toast(shared?'Gruppo spostato · '+result.count+' elementi':'Posizione applicata')};
  $id('vsAssemblyDone').onclick=()=>closeModal();
 };
 render();
}
function show3D(id){
 if(id)select(id);
 if(S.view!=='designer')navigate('designer');
}
function addCadPanel(){
 add('glass');
 $id('page').innerHTML=cadPage();
 openCad();
}
const doorPreviews=new Map();
let renderMeshes=new Map(),orbit={az:.62,el:.34,dist:5500,target:null},viewMode='studio';
// Shared, cached procedural PBR textures; texture scale is in real millimetres.
const materialCache=new Map();
function makeSurfaceTexture(Three,finish){
 const key=finish||'concrete';if(materialCache.has(key))return materialCache.get(key);
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;const ctx=canvas.getContext('2d');
 const palette={wood:['#a87c53','#b89066','#6d503a'],deckWood:['#8b7157','#a28c71','#655343'],limestone:['#b3ad9f','#d1cbbd','#8c887d'],stone:['#9f9789','#b8b1a5','#77766d'],tile:['#8e8b83','#d7d1c4','#bcb6aa'],tileSage:['#646d62','#adbcad','#778b7c'],tileSlate:['#555d60','#77838b','#535f68'],ceramic:['#d4d6d4','#e4e4df','#aeb7b5'],marble:['#c8c7c3','#e0dfda','#9b9c9b'],concrete:['#8e9797','#a8ada9','#737c7b'],brick:['#a56b58','#bb8271','#d5a18e']};
 const p=palette[key]||palette.concrete;ctx.fillStyle=p[0];ctx.fillRect(0,0,512,512);
 let seed=key.split('').reduce((a,b)=>a+b.charCodeAt(0),0)+13;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 for(let i=0;i<2800;i++){ctx.fillStyle=i%3?'#fff':'#222';ctx.globalAlpha=.007+rnd()*.04;let x=rnd()*512,y=rnd()*512,s=1+rnd()*8;ctx.fillRect(x,y,s,s)}ctx.globalAlpha=1;
 if(key.startsWith('tile')||key==='stone'||key==='brick'){
  const tw=key==='tileSlate'?512:key==='tileSage'||key==='brick'?128:256,th=key==='brick'?64:key==='tileSlate'?256:128;
  for(let y=0,row=0;y<512;y+=th,row++){
   const offset=key.startsWith('tile')?0:row%2?tw/2:0;
   for(let x=-offset;x<512;x+=tw){
    const face=ctx.createLinearGradient(x,y,x+tw,y+th);
    face.addColorStop(0,p[1]);
    face.addColorStop(1,p[2]);
    ctx.globalAlpha=.78+rnd()*.2;
    ctx.fillStyle=face;
    ctx.fillRect(x+1,y+1,tw-2,th-2);
    ctx.globalAlpha=.15;
    ctx.fillStyle='#fff';
    ctx.fillRect(x+2,y+2,tw-4,1);
   }
  }
  ctx.globalAlpha=1;
 }else if(key==='wood'||key==='deckWood'){
  for(let j=0;j<75;j++){let yy=rnd()*512;ctx.strokeStyle=j%3?'#5c3926':'#e0ba85';ctx.globalAlpha=.08+rnd()*.15;ctx.lineWidth=1+rnd()*3;ctx.beginPath();ctx.moveTo(0,yy);ctx.bezierCurveTo(180,yy+12,310,yy-14,512,yy+rnd()*5);ctx.stroke()}ctx.globalAlpha=1;
 }else if(key==='limestone'){
  for(let j=0;j<1400;j++){
   const x=rnd()*512,y=rnd()*512;
   ctx.fillStyle=j%4?p[1]:p[2];ctx.globalAlpha=.08+rnd()*.16;
   ctx.fillRect(x,y,.4+rnd()*1.7,.4+rnd()*2.2);
  }
  ctx.globalAlpha=1;
 }else if(key==='marble'){
  ctx.strokeStyle='#69716e';for(let j=0;j<14;j++){ctx.globalAlpha=.07+rnd()*.12;ctx.lineWidth=.8+rnd()*2;let x=rnd()*512;ctx.beginPath();ctx.moveTo(x,-10);ctx.bezierCurveTo(x+110,180,x-90,330,x+180,525);ctx.stroke()}ctx.globalAlpha=1;
 }
 const texture=new Three.CanvasTexture(canvas);texture.colorSpace=Three.SRGBColorSpace||undefined;texture.encoding=Three.sRGBEncoding;texture.wrapS=texture.wrapT=Three.RepeatWrapping;texture.anisotropy=4;
 materialCache.set(key,texture);return texture;
}
const cutCoordinate=n=>Math.round(n*10000)/10000;
// A shared hinge is one priced/rendered object with a second, independent machining datum.
function sharedFittings(panelId,objects=model().objects){return objects.filter(o=>o.sharedMount&&(o.attachTo===panelId||o.sharedMount.panelId===panelId))}
function mountOnPanel(o,panelId){
 if(o.attachTo===panelId)return o;
 if(o.sharedMount?.panelId===panelId){const sheet=o.sharedMount.config?.sheet;return {...o,...o.sharedMount,attachTo:panelId,secondary:true,...(sheet?{technicalId:sheet.id,technicalCode:sheet.code,technicalUpdatedAt:sheet.updated_at}:{})}};
 return null;
}
// The index lives only during a synchronous scene rebuild. Candidate models,
 // pending fittings and subsequent edits must always see their own current data.
let panelMountSnapshot=null;
function withPanelMountIndex(objects,fn){
 const byPanel=new Map();
 for(const o of objects){
  const primary=o.attachTo,secondary=o.sharedMount?.panelId;
  for(const id of new Set([primary,secondary])){
   if(id==null)continue;
   if(!byPanel.has(id))byPanel.set(id,[]);
   byPanel.get(id).push(o);
  }
 }
 const previous=panelMountSnapshot;
 panelMountSnapshot={objects,byPanel};
 try{return fn()}finally{panelMountSnapshot=previous}
}
function panelMounts(panelId,objects=model().objects){
 const source=panelId!=null&&panelMountSnapshot?.objects===objects?(panelMountSnapshot.byPanel.get(panelId)||[]):objects;
 return source.map(o=>mountOnPanel(o,panelId)).filter(o=>o?.kind==='accessory'&&o.technicalSpec);
}
function sharedPanelEligible(p){
 const rectangle=!p?.shape?.length||p.shape.length===4&&p.shape.every(([x,y])=>[0,p.w].some(v=>Math.abs(v-x)<.01)&&[0,p.h].some(v=>Math.abs(v-y)<.01));
 return rectangle&&p?.kind==='glass'&&!p.attachTo&&!p.curve&&!p.foldRoot&&!p.foldPartner&&!p.stairBinding&&!p.stairAuto&&!p.balustradeBinding&&!p.storefrontBinding&&!p.showerBinding&&!p.doorBinding&&!doorOpening(p)&&!N(p.rx)&&!N(p.rz);
}
// Closed-position edge geometry, measured between glass mid-plane vertical edges.
function sharedEdgePoint(panel,edge,y=panel.h/2){
 const v=panelVector(panel,edge==='right'?panel.w/2:-panel.w/2,y-panel.h/2,0);
 return [panel.x+v[0],panel.y+v[1],panel.z+v[2]];
}
function sharedGlassOverlap(a,b){
 const axes=p=>{const [x,,z]=panelVector(p,1,0,0),[nx,,nz]=panelVector(p,0,0,1);return [[x,z],[nx,nz]]};
 const aa=axes(a),bb=axes(b),dot=(u,v)=>u[0]*v[0]+u[1]*v[1];
 const extent=(p,basis,axis)=>p.w/2*Math.abs(dot(basis[0],axis))+p.d/2*Math.abs(dot(basis[1],axis));
 const delta=[b.x-a.x,b.z-a.z];
 return [...aa,...bb].every(axis=>extent(a,aa,axis)+extent(b,bb,axis)-Math.abs(dot(delta,axis))>.01);
}
// Preview-only motion: the closed manufacturing model is never transformed.
function sharedSwingConfig(panel,objects=model().objects){
 const entries=sharedFittings(panel.id,objects).filter(o=>o.sharedMotion&&(o.sharedMotion.leaf==='A'?o.attachTo:o.sharedMount.panelId)===panel.id);
 return entries.length===1?entries[0]:null;
}
function sharedConfiguredIds(objects=model().objects){
 return [...new Set(objects.filter(o=>o.sharedMount&&o.sharedMotion).map(o=>o.sharedMotion.leaf==='A'?o.attachTo:o.sharedMount.panelId))];
}
function sharedGroupPlans(objects=model().objects){
 const ids=sharedConfiguredIds(objects),entries=[];
 if(ids.length<2)return {ok:false,error:'Configura almeno due ante con cerniere condivise'};
 for(const id of ids){
  const panel=objects.find(o=>o.id===id),anchor=panel&&sharedSwingConfig(panel,objects);
  if(!anchor)return {ok:false,error:'Configurazione anta duplicata o mancante'};
  const plan=sharedSwingPlan(panel,anchor.sharedMotion,objects);if(!plan.ok)return {ok:false,error:panel.name+' · '+plan.error};
  if(ids.includes(plan.fixed.id))return {ok:false,error:panel.name+' · La lastra di supporto deve rimanere fissa'};
  entries.push({panel,plan});
 }
 return {ok:true,entries};
}
function sharedSwingPlan(panel,config,objects=model().objects){
 const fail=error=>({ok:false,error});
 if(!sharedPanelEligible(panel)||model().studio.category!=='libero')return fail('Anta rettangolare verticale nel progetto libero richiesta');
 const tree=attachmentTree(objects,panel.id);if(tree.error)return fail(tree.error);
 const hinges=sharedFittings(panel.id,objects);
 if(!hinges.length)return fail('Collega almeno una cerniera condivisa');
 const opposite=o=>o.attachTo===panel.id?o.sharedMount.panelId:o.attachTo;
 const fixed=objects.find(o=>o.id===opposite(hinges[0])),edge=mountOnPanel(hinges[0],panel.id).mountEdge;
 if(!sharedPanelEligible(fixed)||!['left','right'].includes(edge)||hinges.some(o=>opposite(o)!==fixed.id||mountOnPanel(o,panel.id).mountEdge!==edge))return fail('Le cerniere devono unire la stessa lastra fissa sullo stesso bordo verticale');
 if(sharedSwingConfig(fixed,objects))return fail('Disattiva prima la simulazione dell’altra lastra');
 if(objects.some(o=>o.attachTo===panel.id&&o.accessoryType==='cerniera'&&!o.sharedMount))return fail('Rimuovi o collega le altre cerniere dell’anta');
 if(!config?.confirmed||!Number.isFinite(config.axisX)||!Number.isFinite(config.axisZ)||Math.abs(config.axisX)>100||Math.abs(config.axisZ)>100||![-1,1].includes(config.direction)||!Number.isFinite(config.maxAngle)||config.maxAngle<=0||config.maxAngle>180)return fail('Verifica asse comune, offset (±100 mm), verso e limite (0–180°) dalla scheda');
 const clearanceMm=config.clearanceMm===undefined?0:config.clearanceMm;
 if(!Number.isFinite(clearanceMm)||clearanceMm<0||clearanceMm>20)return fail('Margine di simulazione: inserisci un valore tra 0 e 20 mm');
 const ids=hinges.map(o=>o.id).sort();
 if(config.hingeIds&&(!Array.isArray(config.hingeIds)||JSON.stringify([...config.hingeIds].sort())!==JSON.stringify(ids)))return fail('Le cerniere sono cambiate: riconferma l’asse comune');
 if(![panel,fixed].every(p=>['x','y','z','w','h','d'].every(k=>Number.isFinite(p[k]))&&p.w>0&&p.h>0&&p.d>0))return fail('Dimensioni o posizione non valide');
 const [dx,,dz]=panelVector(panel,(edge==='right'?panel.w/2:-panel.w/2)+config.axisX,0,config.axisZ);
 return {ok:true,hinges,edge,fixed,pivot:{x:panel.x+dx,z:panel.z+dz},config:{axisX:config.axisX,axisZ:config.axisZ,direction:config.direction,maxAngle:config.maxAngle,clearanceMm,confirmed:true,hingeIds:ids}};
}
function setSharedSwing(id,config){
 const panel=glassPanels().find(p=>p.id===id);
 if(!panel)return {ok:false,error:'Lastra non disponibile'};
 const entries=sharedFittings(id).filter(o=>o.sharedMotion&&(o.sharedMotion.leaf==='A'?o.attachTo:o.sharedMount.panelId)===id);
 if(!config){
  if(!entries.length)return {ok:false,error:'Simulazione non configurata'};
  remember();for(const o of entries)delete o.sharedMotion;doorPreviews.clear();refresh(true);return {ok:true};
 }
 const plan=sharedSwingPlan(panel,config);if(!plan.ok)return plan;
 for(const pane of [panel,plan.fixed]){const issue=panelDeliveryIssue(pane);if(issue)return {ok:false,error:pane.name+' · '+issue}}
 remember();for(const o of entries)delete o.sharedMotion;
 const hinge=plan.hinges[0];hinge.sharedMotion={...plan.config,leaf:hinge.attachTo===id?'A':'B'};
 doorPreviews.clear();refresh(true);return {ok:true};
}
// SAT for upright conservative envelopes, with interval padding to avoid skipping a collision.
function sharedSweep(panel,blockers,pivot,direction,maxAngle,clearance=0){
 const radius=Math.hypot(panel.x-pivot.x,panel.z-pivot.z)+Math.hypot(panel.w,panel.d)/2;
 const active=blockers.filter(b=>Math.abs(b.y-panel.y)<(panel.h+b.h)/2+clearance&&Math.hypot(b.x-pivot.x,b.z-pivot.z)<=radius+Math.hypot(b.w,b.d)/2+clearance);
 if(!active.length)return {angle:maxAngle,initial:false};
 const pose=t=>{const angle=t*direction,c=Math.cos(angle),s=Math.sin(angle),x=panel.x-pivot.x,z=panel.z-pivot.z;return {...panel,x:pivot.x+x*c+z*s,z:pivot.z-x*s+z*c,ry:N(panel.ry)+angle*180/Math.PI}};
 const initial=active.find(b=>sharedOverlap(panel,b,0,clearance));
 if(initial)return {angle:0,initial:true,blocker:initial.name||initial.id,blockerRef:sharedCollisionRef(initial),clearanceMm:clearance};
 // Midpoint envelope covers every intermediate pose (arc displacement <= r * half interval).
 const steps=Math.max(1,Math.min(3000,Math.ceil(radius*maxAngle)));
 for(let i=0;i<steps;i++){
  const lo=maxAngle*i/steps,hi=maxAngle*(i+1)/steps,mid=(lo+hi)/2,padding=radius*(hi-lo)/2;
  const blocker=active.find(b=>sharedOverlap(pose(mid),b,padding,clearance));
  if(blocker)return {angle:lo,blocker:blocker.name||blocker.id,blockerRef:sharedCollisionRef(blocker),initial:false,clearanceMm:clearance};
 }
 return {angle:maxAngle,initial:false};
}
// Conservative convex footprint: clip the bounding rectangle with the four
// diagonal support planes of ALL transformed vertices. No triangle sampling,
// holes or concavity assumptions. The result still encloses the solid projection.
function sharedProjectedFootprint(mesh,matrix,box,Three){
 const attr=mesh.geometry?.attributes?.position;
 if(!attr||attr.itemSize<3||!attr.count||attr.count>50000)return null;
 const center=box.getCenter(new Three.Vector3()),size=box.getSize(new Three.Vector3());
 if(size.x<.001||size.z<.001)return null;
 const q=Math.SQRT1_2,normals=[[q,q],[-q,q],[-q,-q],[q,-q]],supports=normals.map(()=>-Infinity),v=new Three.Vector3();
 for(let i=0;i<attr.count;i++){
  v.fromBufferAttribute(attr,i).applyMatrix4(matrix).sub(center);
  if(![v.x,v.y,v.z].every(Number.isFinite))return null;
  normals.forEach(([x,z],j)=>{supports[j]=Math.max(supports[j],v.x*x+v.z*z)});
 }
 const w=size.x/2,d=size.z/2,epsilon=1e-6+Math.max(w,d)*1e-9;
 let poly=[[-w,-d],[w,-d],[w,d],[-w,d]],changed=false;
 for(const [j,[nx,nz]] of normals.entries()){
  const bound=supports[j]+epsilon;
  if(bound>=q*(w+d))continue;
  const next=[];changed=true;
  for(let i=0;i<poly.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length],da=a[0]*nx+a[1]*nz-bound,db=b[0]*nx+b[1]*nz-bound;
   if(da<=0)next.push(a);
   if((da<0&&db>0)||(da>0&&db<0)){const t=da/(da-db);next.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}
  }
  poly=next;if(poly.length<3)return null;
 }
 return changed?poly:null;
}
// Conservative concave projection for a closed triangular shell. Every vertical
// ray through an enclosed solid meets its boundary, so covering ALL projected
// triangles also covers its interior. Open/non-manifold or costly meshes keep
// the previous convex envelope. Exact vertex welding avoids inventing closure.
function sharedProjectedCells(mesh,matrix,box,Three){
 const geometry=mesh.geometry,attr=geometry?.attributes?.position,index=geometry?.index;
 const count=index?.count??attr?.count??0;
 if(!attr||attr.itemSize<3||!count||count%3||count>36000||attr.count>20000)return null;
 const center=box.getCenter(new Three.Vector3()),size=box.getSize(new Three.Vector3()),grid=16;
 if(size.x<.001||size.y<.001||size.z<.001)return null;
 const vertices=[],welded=new Map(),edges=new Map(),v=new Three.Vector3();
 for(let i=0;i<attr.count;i++){
  v.fromBufferAttribute(attr,i);
  if(![v.x,v.y,v.z].every(Number.isFinite))return null;
  const key=v.x+','+v.y+','+v.z;
  if(!welded.has(key))welded.set(key,welded.size);
  const id=welded.get(key);
  v.applyMatrix4(matrix).sub(center);
  const x=(v.x/size.x+.5)*grid,y=(v.y/size.y+.5)*grid,z=(v.z/size.z+.5)*grid;
  if(![x,y,z].every(n=>Number.isFinite(n)&&n>=-.00001&&n<=grid+.00001))return null;
  vertices.push({id,x,y,z});
 }
 const triangles=[];
 for(let i=0;i<count;i+=3){
  const tri=[0,1,2].map(j=>vertices[index?index.getX(i+j):i+j]);
  if(tri.some(p=>!p)||new Set(tri.map(p=>p.id)).size!==3)return null;
  for(let j=0;j<3;j++){
   const a=tri[j].id,b=tri[(j+1)%3].id,k=Math.min(a,b)+':'+Math.max(a,b),edge=edges.get(k)||[0,0];
   edge[0]++;edge[1]+=a<b?1:-1;if(edge[0]>2)return null;edges.set(k,edge);
  }
  triangles.push(tri);
 }
 if([...edges.values()].some(e=>e[0]!==2||e[1]!==0))return null;
 const volumes=sharedVoxelVolumes(triangles,size,grid);
 const occupied=new Uint8Array(grid*grid),eps=1e-8,cell=n=>Math.min(grid-1,Math.max(0,Math.floor(n)));
 let work=0;
 for(const tri of triangles){
  const minX=cell(Math.min(...tri.map(v=>v.x))-eps),maxX=cell(Math.max(...tri.map(v=>v.x))+eps);
  const minZ=cell(Math.min(...tri.map(v=>v.z))-eps),maxZ=cell(Math.max(...tri.map(v=>v.z))+eps);
  const axes=tri.map((a,i)=>{
   const b=tri[(i+1)%3],nx=b.z-a.z,nz=a.x-b.x,values=tri.map(t=>t.x*nx+t.z*nz);
   return {nx,nz,lo:Math.min(...values),hi:Math.max(...values),half:(Math.abs(nx)+Math.abs(nz))/2,tol:eps*(Math.abs(nx)+Math.abs(nz)+1)};
  });
  for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++){
   if(++work>500000)return {volumes,cells:null};
   const k=z*grid+x;if(occupied[k])continue;
   if(axes.every(a=>{const p=(x+.5)*a.nx+(z+.5)*a.nz;return p+a.half+a.tol>=a.lo&&p-a.half-a.tol<=a.hi}))occupied[k]=1;
  }
 }
 if(!occupied.includes(0)||!occupied.includes(1))return {volumes,cells:null};
 // Merge equal horizontal runs vertically. Keep only a small bounded set of
 // prisms; every occupied cell is retained, no sampling or simplification loss.
 const rects=[];let previous=new Map();
 for(let z=0;z<grid;z++){
  const next=new Map();
  for(let x=0;x<grid;){
   if(!occupied[z*grid+x]){x++;continue}
   const start=x;while(x<grid&&occupied[z*grid+x])x++;
   const key=start+':'+x,r=previous.get(key)||{x0:start,x1:x,z0:z,z1:z};
   r.z1=z+1;if(!previous.has(key))rects.push(r);next.set(key,r);
  }
  previous=next;
 }
 if(rects.length>16)return {volumes,cells:null};
 return {volumes,cells:rects.map(r=>[(r.x0+r.x1-grid)*size.x/(2*grid),(r.z0+r.z1-grid)*size.z/(2*grid),(r.x1-r.x0)*size.x/grid,(r.z1-r.z0)*size.z/grid])};
}
// Rasterize every triangle against closed voxel boxes using the triangle/box
// separating axes. Flood-fill exterior through face-adjacent unmarked cells;
// interior and boundary cells are both retained. An empty cell can only be
// omitted if connected to the outside without crossing the closed shell.
function sharedVoxelVolumes(triangles,size,grid){
 const side=grid+2,area=side*side,occupancy=new Uint8Array(side*area),eps=1e-8;
 const at=(x,y,z)=>(y+1)*area+(z+1)*side+(x+1),clamp=n=>Math.min(grid-1,Math.max(0,Math.floor(n)));
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],basis=[[1,0,0],[0,1,0],[0,0,1]];
 let work=0;
 for(const tri of triangles){
  const ps=tri.map(t=>[t.x,t.y,t.z]),edges=ps.map((p,i)=>sub(ps[(i+1)%3],p));
  const min=basis.map((_,i)=>clamp(Math.min(...ps.map(p=>p[i]))-eps)),max=basis.map((_,i)=>clamp(Math.max(...ps.map(p=>p[i]))+eps));
  const axes=[cross(edges[0],edges[1]),...edges.flatMap(e=>basis.map(a=>cross(e,a)))].filter(n=>n.some(v=>v!==0)).map(n=>{
   const values=ps.map(p=>dot(p,n)),scale=n.reduce((sum,v)=>sum+Math.abs(v),0);
   return {n,lo:Math.min(...values),hi:Math.max(...values),half:scale/2,tol:eps*(scale+1)};
  });
  for(let y=min[1];y<=max[1];y++)for(let z=min[2];z<=max[2];z++)for(let x=min[0];x<=max[0];x++){
   if(++work>300000)return null;
   const k=at(x,y,z);if(occupancy[k])continue;
   if(axes.every(a=>{const p=dot([x+.5,y+.5,z+.5],a.n);return p+a.half+a.tol>=a.lo&&p-a.half-a.tol<=a.hi}))occupancy[k]=1;
  }
 }
 const queue=[0];occupancy[0]=2;
 for(let i=0;i<queue.length;i++){
  const k=queue[i],x=k%side,z=Math.floor(k/side)%side,y=Math.floor(k/area);
  for(const [delta,allowed] of [[-1,x>0],[1,x<side-1],[-side,z>0],[side,z<side-1],[-area,y>0],[area,y<side-1]]){
   const next=k+delta;if(allowed&&occupancy[next]===0){occupancy[next]=2;queue.push(next)}
  }
 }
 // No vertical distinction? The existing projected envelope is sufficient.
 let verticalDifference=false;
 for(let z=0;z<grid&&!verticalDifference;z++)for(let x=0;x<grid&&!verticalDifference;x++){
  const first=occupancy[at(x,0,z)]!==2;
  for(let y=1;y<grid;y++)if((occupancy[at(x,y,z)]!==2)!==first){verticalDifference=true;break}
 }
 if(!verticalDifference)return null;
 const volumes=[];let previousSlice=new Map();
 for(let y=0;y<grid;y++){
  const rects=[];let previousRow=new Map();
  for(let z=0;z<grid;z++){
   const nextRow=new Map();
   for(let x=0;x<grid;){
    if(occupancy[at(x,y,z)]===2){x++;continue}
    const start=x;while(x<grid&&occupancy[at(x,y,z)]!==2)x++;
    const key=start+':'+x,r=previousRow.get(key)||{x0:start,x1:x,z0:z,z1:z};
    r.z1=z+1;if(!previousRow.has(key))rects.push(r);nextRow.set(key,r);
   }
   previousRow=nextRow;
  }
  const nextSlice=new Map();
  for(const r of rects){
   const key=[r.x0,r.x1,r.z0,r.z1].join(':'),v=previousSlice.get(key)||{...r,y0:y,y1:y};
   v.y1=y+1;if(!previousSlice.has(key))volumes.push(v);nextSlice.set(key,v);
  }
  if(volumes.length>24)return null;previousSlice=nextSlice;
 }
 return volumes.length?volumes.map(v=>[(v.x0+v.x1-grid)*size.x/(2*grid),(v.y0+v.y1-grid)*size.y/(2*grid),(v.z0+v.z1-grid)*size.z/(2*grid),(v.x1-v.x0)*size.x/grid,(v.y1-v.y0)*size.y/grid,(v.z1-v.z0)*size.z/grid]):null;
}
function sharedCellPose(p,cell){
 const t=N(p.ry)*Math.PI/180,c=Math.cos(t),s=Math.sin(t),[x,z,w,d]=cell;
 return {x:p.x+x*c+z*s,y:p.y,z:p.z-x*s+z*c,w,h:p.h,d,ry:p.ry};
}
function sharedVolumePose(p,volume){
 const [x,y,z,w,h,d]=volume;
 return {...sharedCellPose(p,[x,z,w,d]),y:p.y+y,h};
}
function sharedOverlap(a,b,padding,clearance=0){
 const nearY=(p,q)=>Math.abs(p.y-q.y)<(p.h+q.h)/2+clearance;
 const overlap=(p,q)=>nearY(p,q)&&sharedConvexOverlap(p,q,padding+clearance);
 if(!overlap(a,b))return false;
 if(!a.cells&&!b.cells&&!a.volumes&&!b.volumes)return true;
 const parts=p=>p.volumes?p.volumes.map(v=>sharedVolumePose(p,v)):p.cells?p.cells.map(c=>sharedCellPose(p,c)):[p];
 const aa=parts(a),bb=parts(b);return aa.some(p=>bb.some(q=>overlap(p,q)));
}
function sharedConvexOverlap(a,b,padding){
 const axes=p=>{const t=N(p.ry)*Math.PI/180;return [[Math.cos(t),-Math.sin(t)],[Math.sin(t),Math.cos(t)]]};
 const aa=axes(a),bb=axes(b),dot=(u,v)=>u[0]*v[0]+u[1]*v[1],delta=[b.x-a.x,b.z-a.z];
 const extent=(p,basis,n)=>p.w/2*Math.abs(dot(basis[0],n))+p.d/2*Math.abs(dot(basis[1],n));
 const base=[...aa,...bb];
 if(!base.every(n=>extent(a,aa,n)+extent(b,bb,n)+padding-Math.abs(dot(delta,n))>1e-8))return false;
 if(!a.footprint&&!b.footprint)return true;
 const extra=(p,basis)=>{
  if(!p.footprint)return [];
  return p.footprint.flatMap((v,i)=>{const u=p.footprint[(i+1)%p.footprint.length],x=u[1]-v[1],z=v[0]-u[0],len=Math.hypot(x,z);
   return len>1e-9?[[ (x*basis[0][0]+z*basis[1][0])/len,(x*basis[0][1]+z*basis[1][1])/len ]]:[]});
 };
 const interval=(p,basis,n)=>{
  if(!p.footprint){const e=extent(p,basis,n);return [-e,e]}
  const x=dot(basis[0],n),z=dot(basis[1],n);let lo=Infinity,hi=-Infinity;
  for(const v of p.footprint){const t=v[0]*x+v[1]*z;lo=Math.min(lo,t);hi=Math.max(hi,t)}
  return [lo,hi];
 };
 return [...base,...extra(a,aa),...extra(b,bb)].every(n=>{
  const [al,ah]=interval(a,aa,n),[bl,bh]=interval(b,bb,n),shift=dot(delta,n);
  return ah+padding-(bl+shift)>1e-8&&bh+shift+padding-al>1e-8;
 });
}
function sharedCollisionRef(box){return {id:box.id,meshIndex:Number.isInteger(box.meshIndex)?box.meshIndex:null,name:box.name||box.id}}
// Preview-only diagnostics: scene overlays must never enter the model group,
// autosave, exports, picking, or the next envelope measurement.
let sharedCollisionReport=null;
function sharedCollisionTarget(ref){
 const root=ref&&renderMeshes.get(ref.id);
 if(!root||ref.meshIndex===null||ref.meshIndex===undefined)return root||null;
 let i=0,found=null;root.traverse(mesh=>{if(mesh.isMesh&&i++===ref.meshIndex)found=mesh});
 return found;
}
function clearSharedCollisionReport(){
 if(!sharedCollisionReport)return;
 for(const helper of sharedCollisionReport.helpers){helper.parent?.remove(helper);helper.geometry.dispose();helper.material.dispose()}
 sharedCollisionReport=null;
 if(typeof V!=='undefined'&&V?.studio)requestStudioRender();
}
function showSharedCollisionReport(limit,panelIds){
 clearSharedCollisionReport();
 if(!limit.movingRef||!limit.blockerRef)return;
 sharedCollisionReport={limit,panelIds:[...panelIds],helpers:[]};
 if(typeof V==='undefined'||!V?.studio||!T())return;
 const Three=T();
 for(const [ref,color] of [[limit.movingRef,0xf59e0b],[limit.blockerRef,0xff354b]]){
  const target=sharedCollisionTarget(ref);if(!target)continue;
  const helper=new Three.BoxHelper(target,color);
  helper.material.depthTest=false;helper.material.depthWrite=false;helper.material.transparent=true;helper.material.opacity=.95;
  helper.renderOrder=100;helper.frustumCulled=false;helper.userData.sharedCollisionOverlay=true;
  V.scene.add(helper);sharedCollisionReport.helpers.push(helper);
 }
 requestStudioRender();
}
function updateSharedCollisionOverlay(){
 if(!sharedCollisionReport)return;
 for(const helper of sharedCollisionReport.helpers){helper.object?.updateWorldMatrix(true,true);helper.update()}
}
function dismissSharedCollision(){clearSharedCollisionReport();renderProps()}
function frameSharedCollision(){
 if(!sharedCollisionReport||typeof V==='undefined'||!V?.studio)return;
 const Three=T(),bounds=new Three.Box3();
 for(const ref of [sharedCollisionReport.limit.movingRef,sharedCollisionReport.limit.blockerRef]){
  const target=sharedCollisionTarget(ref);if(target)bounds.union(new Three.Box3().setFromObject(target));
 }
 if(bounds.isEmpty())return;
 orbit.target=bounds.getCenter(new Three.Vector3());orbit.dist=Math.max(160,bounds.getSize(new Three.Vector3()).length()*2.2);positionCamera();
}
// A rendered hardware envelope is sampled only while the scene is in its closed pose.
// Per-mesh boxes preserve handle gaps where possible; very complex assets use their union.
function sharedRenderedBounds(o){
 const root=renderMeshes.get(o.id),Three=T();
 if(!root||!Three)return {error:'Modello 3D non disponibile'};
 if(['loading','shared-loading'].includes(root.userData.assetStatus))return {pending:true};
 root.updateWorldMatrix(true,true);
 const yaw=N(o.ry)*Math.PI/180,frame=new Three.Matrix4().makeRotationY(-yaw),boxes=[],union=new Three.Box3();
 const split=o.sharedMount&&root.userData.assetStatus==='shared-original',parts=[],details=new Map(),original=['original','shared-original'].includes(root.userData.assetStatus);
 let budget=300000,triangleBudget=30000;
 let invalid=false,count=0;
 root.traverse(mesh=>{
  if(!mesh.isMesh)return;
  if(mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.morphTargetInfluences?.some(v=>v!==0)||!mesh.geometry){invalid=true;return}
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const matrix=frame.clone().multiply(mesh.matrixWorld),box=mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
  if(box.isEmpty()||![...box.min.toArray(),...box.max.toArray()].every(Number.isFinite)){invalid=true;return}
  const indexInRoot=count;union.union(box);count++;if(boxes.length<24)boxes.push(box);
  if(count<=(split?64:24)){
   const vertices=mesh.geometry.attributes?.position?.count||0;
   let footprint=null,cells=null,volumes=null;
   if(original&&vertices>0&&vertices<=50000&&vertices<=budget){budget-=vertices;footprint=sharedProjectedFootprint(mesh,matrix,box,Three)}
   const triangles=(mesh.geometry.index?.count??vertices)/3;
   if(original&&triangles>0&&triangles<=12000&&triangles<=triangleBudget){triangleBudget-=triangles;const refined=sharedProjectedCells(mesh,matrix,box,Three);cells=refined?.cells;volumes=refined?.volumes}
   details.set(box,{meshIndex:indexInRoot,footprint,cells,volumes,name:mesh.name});
  }
  if(split){
   const index=mesh.userData.sharedPartIndex,role=mesh.userData.sharedPartRole;
   if(!Number.isInteger(index)||index<0||!['A','B','pin'].includes(role)||parts.some(p=>p.index===index)){invalid=true;return}
   if(parts.length<64)parts.push({box,index,role,name:mesh.name||'Componente '+(index+1)});
  }
 });
 if(invalid||!boxes.length)return {error:'Ingombro del modello non verificabile'};
 if(split&&count>64)return {error:'Oltre 64 componenti: verifica la ferramenta separatamente'};
 const complex=!split&&count>24;
 const result=(split?parts.map(p=>p.box):complex?[union]:boxes).map((box,i)=>{
  const center=box.getCenter(new Three.Vector3()).applyAxisAngle(new Three.Vector3(0,1,0),yaw),size=box.getSize(new Three.Vector3());
  const part=split?parts[i]:null,detail=details.get(box);
  return {id:o.id,...(detail?{meshIndex:detail.meshIndex,...(detail.footprint?{footprint:detail.footprint}:{}),...(detail.cells?{cells:detail.cells}:{}),...(detail.volumes?{volumes:detail.volumes}:{})}:{}),name:part?(o.name||o.id)+' · '+part.name:detail?.name?(o.name||o.id)+' · '+detail.name:o.name,...(part?{hingePart:{index:part.index,role:part.role,panelId:part.role==='A'?o.attachTo:part.role==='B'?o.sharedMount.panelId:null,panels:[o.attachTo,o.sharedMount.panelId],reviewed:root.userData.sharedCollisionReviewed===true,contacts:root.userData.sharedContacts||[]}}:{}),x:center.x,y:center.y,z:center.z,w:Math.max(.001,size.x),h:Math.max(.001,size.y),d:Math.max(.001,size.z),ry:N(o.ry)};
 });
 const approximate=o.kind==='accessory'&&(!['original','shared-original'].includes(root.userData.assetStatus)||complex);
 return {boxes:result,approximate,split:!!split};
}
// Ignore only the joint's mounting panes and declared internal contacts. For
// legacy originals, internal contacts remain unreviewed, not certified.
function sharedContactExcluded(a,b){
 const pa=a.hingePart,pb=b.hingePart;
 if(pa&&!pb&&pa.panels.includes(b.id)||pb&&!pa&&pb.panels.includes(a.id))return true;
 if(pa&&pb&&a.id===b.id){
  if(pa.role===pb.role)return true;
  if(!pa.reviewed||!pb.reviewed)return true;
  return pa.contacts.some(([i,j])=>i===Math.min(pa.index,pb.index)&&j===Math.max(pa.index,pb.index));
 }
 return false;
}
// The saved nominal size may be rounded or based on sampled arcs. Never
// shrink a collision envelope below the complete exact contour.
function glassCollisionBounds(o){
 try{
  let minX=0,maxX=o.w,minY=0,maxY=o.h;
  const extend=b=>{minX=Math.min(minX,b.minX);maxX=Math.max(maxX,b.maxX);minY=Math.min(minY,b.minY);maxY=Math.max(maxY,b.maxY)};
  const original=o.shape||[[0,0],[o.w,0],[o.w,o.h],[0,o.h]];
  if(o.shape)extend(window.VSGeometry.profileBounds({points:original}));
  if(o.cadProfile){
   if(!window.VSGeometry.profileConsistency(original,o.cadProfile).ok)return null;
   extend(window.VSGeometry.profileBounds(o.cadProfile));
  }
  return {minX,maxX,minY,maxY};
 }catch(e){return null}
}
function sharedMotionEnvelopes(entries,objects,renderedBounds){
 const ignored=new Set(),owners=new Map(),moving=new Map(),blockers=[],approximate=[],calibrated=new Map(),internalUnreviewed=[];
 const error=(message)=>({angle:0,unsupported:true,blocker:message});
 const validBox=o=>['x','y','z','w','h','d'].every(k=>Number.isFinite(o[k])&&(!['w','h','d'].includes(k)||o[k]>0));
 for(const {panel,plan} of entries){
  if(!validBox(panel))return error(panel.name);
  const tree=attachmentTree(objects,panel.id);if(tree.error)return error(tree.error);
  for(const id of tree.ids){if(owners.has(id))return error('Assemblaggi mobili sovrapposti');owners.set(id,panel.id)}
  for(const o of plan.hinges){
   if(renderedBounds&&renderMeshes.get(o.id)?.userData.assetStatus==='shared-loading')return {angle:0,pending:true,blocker:o.name||o.id};
   if(renderedBounds&&renderMeshes.get(o.id)?.userData.assetStatus==='shared-original'){
    const bounds=renderedBounds(o);
    if(!bounds?.split||!bounds.boxes?.length||bounds.boxes.some(b=>!validBox(b)||!b.hingePart))return error((o.name||o.id)+' · '+(bounds?.error||'Componenti non verificabili'));
    if(calibrated.has(o.id))return error('Cerniera assegnata a più ante mobili');
    calibrated.set(o.id,bounds.boxes);
    if(!bounds.boxes.every(b=>b.hingePart.reviewed))internalUnreviewed.push(o.name||o.id);
   }else ignored.add(o.id); // Schematic joint: no meaningful component geometry.
  }
  moving.set(panel.id,[]);
 }
 for(const boxes of calibrated.values())for(const box of boxes){
  const owner=owners.get(box.hingePart.panelId);
  (owner?moving.get(owner):blockers).push(box);
 }
 const relevant=['glass','mirror','wall','profile','accessory','floor','stair','balcony'];
 for(const o of objects){
  if(ignored.has(o.id)||calibrated.has(o.id)||!relevant.includes(o.kind))continue;
  const target=owners.has(o.id)?moving.get(owners.get(o.id)):blockers;
  if(['glass','mirror'].includes(o.kind)||!renderedBounds&&['wall','profile'].includes(o.kind)){
   if(o.curve||N(o.rx)||N(o.rz)||!validBox(o))return error(o.name||o.id);
   if(['glass','mirror'].includes(o.kind)){
    const b=glassCollisionBounds(o);if(!b)return error((o.name||o.id)+' · Sagoma non verificabile');
    const [dx,dy,dz]=panelVector(o,(b.minX+b.maxX-o.w)/2,(b.minY+b.maxY-o.h)/2,0);
    target.push({...o,x:o.x+dx,y:o.y+dy,z:o.z+dz,w:b.maxX-b.minX,h:b.maxY-b.minY});
    if(o.shape||o.cadProfile)approximate.push(o.name||o.id);
   }else target.push(o);
   continue;
  }
  if(!renderedBounds)return error(o.name||o.id);
  const bounds=renderedBounds(o);
  if(bounds?.pending)return {angle:0,pending:true,blocker:o.name||o.id};
  if(bounds?.error||!bounds?.boxes?.length||bounds.boxes.some(b=>!validBox(b)))return error((o.name||o.id)+(bounds?.error?' · '+bounds.error:''));
  if(bounds.approximate)approximate.push(o.name||o.id);
  target.push(...bounds.boxes);
 }
 if(entries.some(({panel})=>!moving.get(panel.id)?.some(o=>o.id===panel.id)))return error('Ingombro anta mancante');
 const all=[...moving.values()].flat().concat(blockers);
 const weight=boxes=>boxes.reduce((sum,b)=>sum+(b.volumes?.length||b.cells?.length||1),0);
 const weightedPairs=()=>{const weights=[...moving.values()].map(weight);return weights.reduce((sum,n,i)=>sum+n*(weight(blockers)+weights.slice(i+1).reduce((a,b)=>a+b,0)),0)};
 const remap=coarse=>{for(const [id,boxes] of moving)moving.set(id,boxes.map(coarse));blockers.splice(0,blockers.length,...blockers.map(coarse))};
 const volumeFallback=all.some(b=>b.volumes)&&weightedPairs()>5000;
 if(volumeFallback)remap(b=>{if(!b.volumes)return b;const {volumes,...rest}=b;return rest});
 const concaveFallback=all.some(b=>b.cells)&&weightedPairs()>5000;
 if(concaveFallback)remap(b=>{if(!b.cells)return b;const {cells,...rest}=b;return rest});
 const used=[...moving.values()].flat().concat(blockers);
 return {moving,blockers,approximate,matingHingesExcluded:ignored.size,calibratedHinges:calibrated.size,internalUnreviewed,refinedFootprints:used.filter(b=>b.footprint).length,concaveCount:used.filter(b=>b.cells&&!b.volumes).length,concaveFallback,volumeCount:used.filter(b=>b.volumes).length,volumeFallback};
}
function sharedSwingLimit(panel,plan,objects=model().objects,renderedBounds=null){
 const envelopes=sharedMotionEnvelopes([{panel,plan}],objects,renderedBounds);
 if(!envelopes.moving)return envelopes;
 const {moving,blockers,approximate,matingHingesExcluded,calibratedHinges,internalUnreviewed,refinedFootprints,concaveCount,concaveFallback,volumeCount,volumeFallback}=envelopes;
 let limit={angle:plan.config.maxAngle*Math.PI/180,initial:false};
 const maxAngle=limit.angle;
 if(moving.get(panel.id).length*blockers.length>2500)return {angle:0,unsupported:true,blocker:'Troppi ingombri: semplifica la scena per la simulazione'};
 for(const part of moving.get(panel.id)){
  const result=sharedSweep(part,blockers.filter(b=>!sharedContactExcluded(part,b)),plan.pivot,plan.config.direction,maxAngle,plan.config.clearanceMm??0);
  if(result.initial||result.angle<limit.angle)limit={...result,moving:part.name||part.id,movingRef:sharedCollisionRef(part)};
  if(limit.initial)break;
 }
 return {...limit,approximate,matingHingesExcluded,calibratedHinges,internalUnreviewed,refinedFootprints,concaveCount,concaveFallback,volumeCount,volumeFallback};
}
// Every leaf follows the same normalized progress, but has its own measured pivot,
// direction and angle. For each pair the displacement bounds of BOTH bodies are added.
function sharedMotionPair(a,b,maxFraction=1){
 const radius=m=>Math.hypot(m.box.x-m.pivot.x,m.box.z-m.pivot.z)+Math.hypot(m.box.w,m.box.d)/2;
 const ra=radius(a),rb=radius(b),clearance=Math.max(a.clearanceMm??0,b.clearanceMm??0);
 const pose=(m,t)=>{const angle=m.angle*t,c=Math.cos(angle),s=Math.sin(angle),x=m.box.x-m.pivot.x,z=m.box.z-m.pivot.z;
  return {...m.box,x:m.pivot.x+x*c+z*s,z:m.pivot.z-x*s+z*c,ry:N(m.box.ry)+angle*180/Math.PI}};
 if(Math.abs(a.box.y-b.box.y)>=(a.box.h+b.box.h)/2+clearance||Math.hypot(a.pivot.x-b.pivot.x,a.pivot.z-b.pivot.z)>ra+rb+clearance)return {fraction:maxFraction};
 if(sharedOverlap(a.box,b.box,0,clearance))return {fraction:0,initial:true,clearanceMm:clearance};
 const speed=ra*Math.abs(a.angle)+rb*Math.abs(b.angle);
 const steps=Math.max(1,Math.min(1800,Math.ceil(speed*maxFraction)));
 for(let i=0;i<steps;i++){
  const lo=maxFraction*i/steps,hi=maxFraction*(i+1)/steps,mid=(lo+hi)/2;
  if(sharedOverlap(pose(a,mid),pose(b,mid),speed*(hi-lo)/2,clearance))return {fraction:lo,initial:false,clearanceMm:clearance};
 }
 return {fraction:maxFraction,initial:false};
}
function sharedGroupSweep(groups,blockers){
 const moving=groups.map(g=>g.boxes.map(box=>({box,pivot:g.pivot,angle:g.angle,clearanceMm:g.clearanceMm})));
 const fixed=blockers.map(box=>({box,pivot:{x:box.x,z:box.z},angle:0}));
 let limit={fraction:1,initial:false};
 const check=(a,b)=>{
  if(sharedContactExcluded(a.box,b.box))return;
  const result=sharedMotionPair(a,b,limit.fraction);
  if(result.initial||result.fraction<limit.fraction)limit={...result,moving:a.box.name||a.box.id,blocker:b.box.name||b.box.id,movingRef:sharedCollisionRef(a.box),blockerRef:sharedCollisionRef(b.box)};
 };
 for(let i=0;i<moving.length;i++)for(const a of moving[i]){
  for(const b of fixed){check(a,b);if(limit.fraction===0)return limit}
  for(let j=i+1;j<moving.length;j++)for(const b of moving[j]){check(a,b);if(limit.fraction===0)return limit}
 }
 return limit;
}
function sharedGroupLimit(entries,objects=model().objects,renderedBounds=null){
 const envelopes=sharedMotionEnvelopes(entries,objects,renderedBounds);
 if(!envelopes.moving)return {...envelopes,fraction:0};
 const {moving,blockers,approximate,matingHingesExcluded,calibratedHinges,internalUnreviewed,refinedFootprints,concaveCount,concaveFallback,volumeCount,volumeFallback}=envelopes;
 const groups=entries.map(({panel,plan})=>({id:panel.id,pivot:plan.pivot,angle:plan.config.direction*plan.config.maxAngle*Math.PI/180,clearanceMm:plan.config.clearanceMm??0,boxes:moving.get(panel.id)}));
 const counts=groups.map(g=>g.boxes.length),total=counts.reduce((sum,n)=>sum+n,0);
 const pairs=total*blockers.length+counts.reduce((sum,n,i)=>sum+n*counts.slice(i+1).reduce((s,v)=>s+v,0),0);
 if(pairs>2500)return {fraction:0,unsupported:true,blocker:'Troppi ingombri per la simulazione simultanea: verifica le ante singolarmente'};
 return {...sharedGroupSweep(groups,blockers),approximate,matingHingesExcluded,calibratedHinges,internalUnreviewed,refinedFootprints,concaveCount,concaveFallback,volumeCount,volumeFallback};
}
function openSharedSwing(id){if(!commercialFeature('simulation'))return toast('Funzionalità non inclusa nel piano attivo');
 const panel=glassPanels().find(p=>p.id===id);
 if(!panel)return;
 const existing=sharedSwingConfig(panel)?.sharedMotion;
 openModal(`<div class="vsAssembly"><h3>Simulazione anta con cerniere condivise</h3><p class="small">Asse verticale: offset X dal bordo dell’anta (positivo verso destra locale), Z dal piano medio (positivo verso la faccia anteriore locale). Usa le quote reali di tutte le cerniere.</p><form id="vsSharedSwingForm"><div class="vsFieldGrid"><label>Offset asse X (mm)<input name="axisX" class="field" type="number" step="0.1" min="-100" max="100" required value="${existing?.axisX??''}"></label><label>Offset asse Z (mm)<input name="axisZ" class="field" type="number" step="0.1" min="-100" max="100" required value="${existing?.axisZ??''}"></label><label>Verso (rotazione Y)<select name="direction" class="field"><option value="1">Positivo</option><option value="-1" ${existing?.direction===-1?'selected':''}>Negativo</option></select></label><label>Angolo massimo (°)<input name="maxAngle" class="field" type="number" step="0.1" min="0.1" max="180" required value="${existing?.maxAngle??''}"></label><label>Margine di simulazione (mm)<input name="clearanceMm" class="field" type="number" step="0.1" min="0" max="20" required value="${existing?.clearanceMm??0}"></label></div><label><input name="confirmed" type="checkbox" required> Ho verificato l’asse comune e il limite di apertura di tutte le cerniere.</label><p class="small">Controllo indicativo degli ingombri di vetri, pareti, profili, maniglie e accessori 3D, senza sottrarre fori o scassi. I GLB originali con mesh chiuse compatibili utilizzano volumi 3D conservativi o proiezioni concave; negli altri casi restano le sagome convesse o rettangolari. Il margine di simulazione è indicativo, non una tolleranza produttiva; tra ante mobili si applica il maggiore dei due margini. Non è una verifica 3D esatta delle superfici. Le cerniere con GLB calibrato sono controllate per componente; i contatti con le proprie lastre e le coppie interne dichiarate sono esclusi. Le cerniere schematiche e i contatti interni non revisionati non sono verificati. Con più ante configurate puoi simulare l’apertura simultanea dal 3D: tutte vengono limitate insieme. Non verifica portata o montaggio reale.</p><p id="vsSharedSwingError" role="status" class="danger"></p><button class="btn primary" type="submit">Salva simulazione</button>${existing?'<button type="button" class="btn" id="vsSharedSwingRemove">Disattiva simulazione</button>':''}</form></div>`);
 const form=$id('vsSharedSwingForm');
 form.onsubmit=e=>{e.preventDefault();const f=form.elements,r=setSharedSwing(id,{axisX:f.axisX.valueAsNumber,axisZ:f.axisZ.valueAsNumber,direction:Number(f.direction.value),maxAngle:f.maxAngle.valueAsNumber,clearanceMm:f.clearanceMm.valueAsNumber,confirmed:f.confirmed.checked});if(!r.ok){$id('vsSharedSwingError').textContent=r.error;return}closeModal();toast('Simulazione configurata')};
 if(existing)$id('vsSharedSwingRemove').onclick=()=>{setSharedSwing(id,null);closeModal()};
}
function sharedSideSheet(item){
 if(!item||item.status!=='approved'||item.category!=='cerniera'||!item.id)throw Error('Secondo lato: seleziona una scheda cerniera approvata');
 const min=Number(item.glass_min),max=Number(item.glass_max),spec=typeof item.cut_spec==='string'?JSON.parse(item.cut_spec):item.cut_spec;
 if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min||!spec||!Array.isArray(spec.holes)||!Array.isArray(spec.cutouts)||!spec.holes.length&&!spec.cutouts.length)throw Error('Scheda del secondo lato incompleta');
 if(spec.holes.some(h=>![h.x,h.y,h.r].every(Number.isFinite)||h.r<=0)||spec.cutouts.some(poly=>!Array.isArray(poly)||poly.length<3||poly.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))))throw Error('Quote della seconda scheda non valide');
 return {id:String(item.id),code:String(item.code||''),category:'cerniera',status:'approved',glass_min:min,glass_max:max,cut_spec:structuredClone(spec),updated_at:item.updated_at||null};
}
function sharedMountPlan(part,targetId,gap,confirmed,y=part?.localY,objects=model().objects,config=part?.sharedMount?.config||null){
 const fail=error=>({ok:false,error});
 if(!confirmed)return fail('Conferma da scheda tecnica lavorazioni, spessori, angolo e giunto');
 if(!part?.technicalSpec||(!part.technicalSpec.holes?.length&&!part.technicalSpec.cutouts?.length)||part.accessoryType!=='cerniera'||!['left','right'].includes(part.mountEdge))return fail('Seleziona una cerniera tecnica montata su un bordo verticale');
 if(!Number.isFinite(gap)||gap<0||gap>100||!Number.isFinite(y))return fail('Inserisci giunto e quota validi (mm)');
 const a=objects.find(o=>o.id===part.attachTo),b=objects.find(o=>o.id===targetId);
 if(a===b||!sharedPanelEligible(a)||!sharedPanelEligible(b)||model().studio.category!=='libero')return fail('Supportate due lastre fisse, piane e libere, nello stesso progetto libero');
 if(![a,b].every(p=>['x','y','z','w','h','d'].every(k=>Number.isFinite(p[k]))&&(p.ry===undefined||Number.isFinite(p.ry))&&p.w>0&&p.h>0&&p.d>0))return fail('Posizione o dimensioni delle lastre non valide');
 const angle=config?.angle??0,offsetY=config?.offsetY??0;
 if(![0,45,90,135].includes(angle)||!Number.isFinite(offsetY)||Math.abs(offsetY)>1000)return fail('Angolo o dislivello del secondo datum non valido');
 let sheet=null;
 if(config?.sheet)try{sheet=sharedSideSheet(config.sheet)}catch(e){return fail(e.message)}
 if(sheet){if(b.d<sheet.glass_min||b.d>sheet.glass_max)return fail('Spessore della seconda lastra incompatibile con la sua scheda')}
 else if(Math.abs(a.d-b.d)>.01)return fail('Spessori differenti: seleziona la scheda approvata per il secondo lato');
 const rotation=((N(b.ry)-N(a.ry)+180)%360+360)%360-180;
 const [dx,dy,dz]=panelVector(a,b.x-a.x,b.y-a.y,b.z-a.z,true);
 if(Math.abs(Math.abs(rotation)-angle)>.05)return fail('Rotazione effettiva '+mm(Math.abs(rotation))+'° diversa dall’angolo indicato');
 const side=part.mountEdge==='right'?1:-1,opposite=side===1?'left':'right';
 const edge=config?.edge||opposite;
 if(!['left','right'].includes(edge)||angle===0&&edge!==opposite)return fail('Bordo secondario non compatibile');
 if(angle>0&&!config?.edge)return fail('Per una cerniera angolare scegli il bordo secondario');
 if(angle===0){
  if(Math.abs(dz)>.1)return fail('Lastre non complanari');
  const actualGap=side*dx-(a.w+b.w)/2;
  if(Math.abs(actualGap-gap)>.1)return fail('Giunto effettivo '+mm(actualGap)+' mm diverso dalla quota indicata');
 }else{
  const ea=sharedEdgePoint(a,part.mountEdge),eb=sharedEdgePoint(b,edge),vx=eb[0]-ea[0],vz=eb[2]-ea[2];
  const distance=Math.hypot(vx,vz);
  if(Math.abs(distance-gap)>.1)return fail('Distanza tra assi dei bordi '+mm(distance)+' mm diversa dalla quota indicata');
  const va=panelVector(a,side,0,0),vb=panelVector(b,edge==='right'?1:-1,0,0);
  if(va[0]*vx+va[2]*vz<-.1||vb[0]*vx+vb[2]*vz>.1)return fail('I bordi selezionati non si fronteggiano');
 }
 if(sharedGlassOverlap(a,b))return fail('Interferenza: gli spessori delle lastre si sovrappongono');
 const spec=sheet?orientTechnicalItem(sheet,edge).cut_spec:edge===part.mountEdge?structuredClone(part.technicalSpec):orientTechnicalItem({cut_spec:part.technicalSpec},'right').cut_spec;
 const aX=part.localX;
 const coords=(spec.cutouts||[]).flat().map(p=>p[0]),extent=coords.length?(edge==='right'?Math.max(...coords):Math.min(...coords)):0;
 const mirroredOffset=edge===part.mountEdge?aX-(part.mountEdge==='right'?a.w:0):(part.mountEdge==='right'?a.w:0)-aX;
 const bX=cutCoordinate((edge==='right'?b.w:0)+(sheet?-extent:mirroredOffset));
 const bY=cutCoordinate(y-a.h/2-dy+b.h/2+offsetY);
 if(![aX,bX,bY].every(Number.isFinite)||y<0||y>a.h||bY<0||bY>b.h)return fail('Quota di fissaggio fuori dall’ingombro delle lastre');
 const bottom=Math.max(a.y-a.h/2,b.y-b.h/2),top=Math.min(a.y+a.h/2,b.y+b.h/2),ya=a.y-a.h/2+y,yb=b.y-b.h/2+bY;
 if(top<=bottom||Math.min(ya,yb)<bottom-.01||Math.max(ya,yb)>top+.01)return fail('I datum della cerniera devono rientrare nella zona verticale comune');
 for(const [panel,pattern,x,localY] of [[a,part.technicalSpec,aX,y],[b,spec,bX,bY]]){
  const error=technicalPatternValid(panel,pattern,x,localY,part.id,[],objects);
  if(error)return fail(panel.name+' · '+error);
  const added=(pattern.cutouts||[]).map(poly=>poly.map(([px,py])=>[x+px,localY+py]));
  const existing=technicalCutouts(panel,part.id,[],objects);
  if(added.length&&existing.length){
   try{for(const a of added)for(const b of existing){const overlap=window.polygonClipping.intersection([a],[b]);if(overlap.some(poly=>poly.some(ring=>Math.abs(window.VSGeometry.signedArea(ring))>.0001)))return fail(panel.name+' · Scasso sovrapposto a un’altra lavorazione')}}catch(e){return fail(panel.name+' · Impossibile verificare gli scassi sovrapposti')}
  }
 }
 const mount={panelId:b.id,localX:bX,localY:bY,technicalSpec:structuredClone(spec),mountEdge:edge,gap,confirmed:true};
 // Legacy straight symmetric mounts retain their original serialized representation.
 if(config)mount.config={angle,edge,offsetY,sheet};
 return {ok:true,mount};
}
function linkSharedFitting(id,targetId,gap,confirmed,config=null){
 const issue=projectAssemblyIssue();if(issue)return {ok:false,error:issue};
 const part=model().objects.find(o=>o.id===id);
 if(part?.sharedMount)return {ok:false,error:'Accessorio già collegato a due lastre'};
 const plan=sharedMountPlan(part,targetId,gap,confirmed,part?.localY,model().objects,config);
 if(!plan.ok)return plan;
 remember();part.sharedMount=plan.mount;doorPreviews.clear();refresh(true);return {ok:true};
}
function unlinkSharedFitting(id){
 const part=model().objects.find(o=>o.id===id&&o.sharedMount);
 if(!part)return {ok:false,error:'Accessorio condiviso non disponibile'};
 remember();delete part.sharedMount;delete part.sharedMotion;doorPreviews.clear();refresh(true);return {ok:true};
}
function moveSharedFitting(part,panelId,x,y){
 const mount=mountOnPanel(part,panelId);
 if(!mount||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-mount.localX)>.01)return 'Il fissaggio condiviso si sposta solo lungo il bordo verticale';
 const primaryY=cutCoordinate(part.localY+y-mount.localY);
 const plan=sharedMountPlan(part,part.sharedMount.panelId,part.sharedMount.gap,part.sharedMount.confirmed,primaryY);
 if(!plan.ok)return plan.error;
 remember();part.localY=primaryY;part.verticalAnchor=null;part.sharedMount=plan.mount;linkedAccessoryPosition(part);return null;
}
function duplicateSharedAssembly(panelId){
 const objects=model().objects,panels=glassPanels(),ids=new Set([panelId]),queue=[panelId];
 const integrity=projectAssemblyIssue(objects);if(integrity)return {ok:false,error:integrity};
 if(!sharedFittings(panelId).length)return {ok:false,error:'Nessuna cerniera condivisa sulla lastra'};
 for(let i=0;i<queue.length;i++)for(const part of sharedFittings(queue[i])){
  const other=part.attachTo===queue[i]?part.sharedMount.panelId:part.attachTo;
  if(!ids.has(other)){ids.add(other);queue.push(other)}
 }
 const members=panels.filter(p=>ids.has(p.id));
 if(members.length!==ids.size)return {ok:false,error:'Collegamento a lastra mancante'};
 for(const id of queue){const issue=panelDeliveryIssue(objects.find(o=>o.id===id));if(issue)return {ok:false,error:issue};const tree=attachmentTree(objects,id);if(tree.error)return {ok:false,error:tree.error};for(const childId of tree.ids)ids.add(childId)}
 // Explicitly refuse unknown cross-group references rather than making dangling copies.
 const originals=objects.filter(o=>ids.has(o.id));
 if(originals.some(o=>o.sharedMotion&&(!Array.isArray(o.sharedMotion.hingeIds)||o.sharedMotion.hingeIds.some(id=>!ids.has(id)))))return {ok:false,error:'Riconferma la simulazione prima di duplicare il gruppo'};
 if(originals.some(o=>o.attachTo&&!ids.has(o.attachTo)||o.sharedMount&&!ids.has(o.sharedMount.panelId)||o.foldRoot||o.foldPartner||o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding))return {ok:false,error:'Gruppo con vincoli esterni: impossibile duplicare in sicurezza'};
 const radius=p=>Math.hypot(p.w,p.d)/2,offset=Math.max(...panels.map(p=>p.x+radius(p)))+100-Math.min(...members.map(p=>p.x-radius(p)));
 const map=new Map(originals.map(o=>[o.id,uid()]));
 const copies=originals.map(o=>{
  const c=structuredClone(o),patternIds=new Map();c.id=map.get(o.id);c.x=Math.round((o.x+offset)*1e8)/1e8;c.name=o.name+' (copia)';
  if(c.attachTo)c.attachTo=map.get(c.attachTo);
  if(c.sharedMount)c.sharedMount.panelId=map.get(c.sharedMount.panelId);
  if(c.sharedMotion)c.sharedMotion.hingeIds=c.sharedMotion.hingeIds.map(id=>map.get(id)).sort();
  for(const h of c.holes||[]){if(h.patternId){if(!patternIds.has(h.patternId))patternIds.set(h.patternId,uid());h.patternId=patternIds.get(h.patternId)}if(map.has(h.stairBoltId))h.stairBoltId=map.get(h.stairBoltId)}
  delete c.doorMotion;delete c.doorGroup;delete c.motionGroup;return c;
 });
 if(copies.some(o=>!assemblyValidPose(o)))return {ok:false,error:'Coordinate non valide nel gruppo'};
 const candidate=[...objects,...copies],issue=projectAssemblyIssue(candidate);
 if(issue)return {ok:false,error:issue};
 for(const part of copies.filter(o=>o.sharedMount)){
  const mount=part.sharedMount,check=sharedMountPlan(part,mount.panelId,mount.gap,mount.confirmed,part.localY,candidate);
  if(!check.ok)return {ok:false,error:part.name+' · '+check.error};
  if(JSON.stringify(check.mount)!==JSON.stringify(mount))return {ok:false,error:part.name+' · La copia cambierebbe il datum della seconda lastra'};
 }
 remember();model().objects.push(...copies);U.selected=map.get(panelId);refresh(true);return {ok:true,id:U.selected};
}
function openSharedFitting(id,panelId=null){
 const part=model().objects.find(o=>o.id===id&&o.technicalSpec);
 if(!part)return toast('Accessorio non disponibile');
 const reopen=()=>{if(panelId){window.VSCAD2D.close();window.VS.openCad(panelId,id)}else refresh(true)};
 if(part.sharedMount){
  if(!confirm('Scollegare la seconda lastra? Verranno rimosse solo le lavorazioni del secondo lato.'))return;
  const r=unlinkSharedFitting(id);if(!r.ok)return toast(r.error);reopen();return;
 }
 if(model().studio.category!=='libero'||!sharedPanelEligible(glassPanels().find(p=>p.id===part.attachTo)))return toast('Disponibile per lastre rettangolari fisse nel progetto libero');
 const candidates=glassPanels().filter(p=>p.id!==part.attachTo&&sharedPanelEligible(p));
 if(!candidates.length)return toast('Aggiungi una seconda lastra fissa');
 openModal(`<div class="vsAssembly"><h3>Collega seconda lastra</h3><p class="small">Posiziona prima le lastre nel 3D. Per un angolo misura il giunto tra gli assi dei due bordi verticali (a metà spessore), non tra le facce.</p><form id="vsSharedForm"><label>Seconda lastra<select class="field" name="panel">${candidates.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><div class="vsFieldGrid"><label>Rotazione relativa<select class="field" name="angle"><option value="0">0° · in linea</option><option value="45">45°</option><option value="90">90°</option><option value="135">135°</option></select></label><label>Bordo seconda lastra<select class="field" name="edge"><option value="">Automatico in linea</option><option value="left">Sinistro</option><option value="right">Destro</option></select></label><label>Giunto da scheda tecnica (mm)<input class="field" name="gap" type="number" step="0.1" min="0" max="100" required></label></div><label>Lavorazioni lato B<select class="field" name="sheet"><option value="">Stesso schema orientato (spessore uguale)</option></select></label><p class="small" id="vsSharedLibrary">Caricamento schede approvate…</p><label>Dislivello datum B (mm)<input class="field" name="offsetY" type="number" value="0" step="0.1" min="-1000" max="1000" required></label><label><input name="confirmed" type="checkbox" required> Ho verificato la scheda del componente reale: lavorazioni di entrambi i lati, spessori, rotazione e giunto corrispondono alla ferramenta.</label><p class="small">Il GLB originale viene mostrato solo se calibrato per entrambi i lati nella libreria tecnica. L’anteprima non certifica portata o montaggio.</p><p id="vsSharedError" role="status" class="danger"></p><button class="btn primary" type="submit">Collega lastra</button></form></div>`);
 const form=$id('vsSharedForm'),sheets=new Map();
 api('/technical-accessories').then(r=>{
  if($id('vsSharedForm')!==form)return;
  for(const item of r.items||[]){try{const sheet=sharedSideSheet(item);sheets.set(sheet.id,sheet);form.elements.sheet.add(new Option(sheet.code+' · '+item.name+' ('+sheet.glass_min+'–'+sheet.glass_max+' mm)',sheet.id))}catch(e){/* Other categories or draft sheets are not valid side templates. */}}
  $id('vsSharedLibrary').textContent=sheets.size?'Se diverso, seleziona lo schema approvato del secondo lato dello stesso componente.':'Nessuna scheda cerniera approvata disponibile per il secondo lato.';
 }).catch(()=>{if($id('vsSharedForm')===form)$id('vsSharedLibrary').textContent='Libreria non disponibile: resta utilizzabile lo schema simmetrico.'});
 form.onsubmit=e=>{e.preventDefault();const f=e.currentTarget.elements,angle=Number(f.angle.value),edge=f.edge.value,offsetY=f.offsetY.valueAsNumber,sheet=sheets.get(f.sheet.value)||null,config=angle||edge||offsetY||sheet?{angle,edge:edge||null,offsetY,sheet}:null;
  const r=linkSharedFitting(id,f.panel.value,f.gap.valueAsNumber,f.confirmed.checked,config);
  if(!r.ok){$id('vsSharedError').textContent=r.error;return}closeModal();reopen();toast('Accessorio condiviso collegato')};

}
function technicalHoles(o,excludedId=null,pending=[],objects=model().objects){
 const result=(o.holes||[]).map(h=>({...h}));
 if(o.kind!=='glass'&&o.kind!=='mirror')return result;
 for(const a of panelMounts(o.id,pending.length?[...objects,...pending]:objects)){if(excludedId instanceof Set?excludedId.has(a.id):a.id===excludedId)continue;
  for(const h of a.technicalSpec.holes||[])result.push({type:'circle',x:cutCoordinate(a.localX+N(h.x)),y:cutCoordinate(a.localY+N(h.y)),r:N(h.r),technicalInstanceId:a.id});
 }
 return result;
}
function technicalCutouts(o,excludedId=null,pending=[],objects=model().objects){const result=[];
 for(const a of panelMounts(o.id,pending.length?[...objects,...pending]:objects)){if(excludedId instanceof Set?excludedId.has(a.id):a.id===excludedId)continue;
  for(const poly of a.technicalSpec.cutouts||[])result.push(poly.map(p=>[cutCoordinate(a.localX+N(p[0])),cutCoordinate(a.localY+N(p[1]))]));
 }return result;
}
function panelVector(owner,x,y,z,inverse=false){
 const [ax,ay,az]=['rx','ry','rz'].map(key=>N(owner[key])*Math.PI/180*(inverse?-1:1));
 const rotateX=()=>{[y,z]=[y*Math.cos(ax)-z*Math.sin(ax),y*Math.sin(ax)+z*Math.cos(ax)];};
 const rotateY=()=>{[x,z]=[x*Math.cos(ay)+z*Math.sin(ay),-x*Math.sin(ay)+z*Math.cos(ay)];};
 const rotateZ=()=>{[x,y]=[x*Math.cos(az)-y*Math.sin(az),x*Math.sin(az)+y*Math.cos(az)];};
 if(inverse){rotateX();rotateY();rotateZ();}else{rotateZ();rotateY();rotateX();}
 return [x,y,z];
}
function linkedAccessoryPosition(o){
 const owner=model().objects.find(p=>p.id===o.attachTo);
 if(!owner)return;
 const [x,y,z]=panelVector(owner,o.localX-owner.w/2,o.localY-owner.h/2,owner.d/2);
 o.x=mm(owner.x+x);o.y=mm(owner.y+y);o.z=mm(owner.z+z);
 o.rx=N(owner.rx);o.ry=N(owner.ry);o.rz=N(owner.rz);
}
function moveTechnicalAccessory(o,position,preview=false){
 const owner=model().objects.find(p=>p.id===o.attachTo);
 if(!owner)return 'Lastra di riferimento non disponibile';
 const [x,y]=panelVector(owner,position.x-owner.x,position.y-owner.y,position.z-owner.z,true);
 const edge=o.mountEdge;
 const localX=['left','right'].includes(edge)?o.localX:mm(owner.w/2+x);
 const localY=['bottom','top'].includes(edge)?o.localY:mm(owner.h/2+y);
 if(o.sharedMount){if(preview)return null;return moveSharedFitting(o,owner.id,localX,localY)}
 const candidate={...o,localX,localY,verticalAnchor:o.localY===localY?o.verticalAnchor:null};
 linkedAccessoryPosition(candidate);
 if(preview){
  const mesh=renderMeshes.get(o.id);
  mesh?.position.set(candidate.x,candidate.y,candidate.z+closedTrackOffset(o));
  return null;
 }
 const error=technicalPatternValid(owner,o.technicalSpec,localX,localY,o.id);
 if(error)return error;
 remember();
 Object.assign(o,candidate);
 return null;
}
function insidePanel(owner,x,y,r=0){const poly=owner.shape||[[0,0],[owner.w,0],[owner.w,owner.h],[0,owner.h]];
 if(x-r<0||x+r>owner.w||y-r<0||y+r>owner.h)return false;
 const inside=(px,py)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>py)!==(b[1]>py)&&px<(b[0]-a[0])*(py-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
 return [[x-r,y],[x+r,y],[x,y-r],[x,y+r],[x,y]].every(p=>inside(...p));
}
function technicalGlassShape(o,additional=[],excludedId=null,pending=[],objects=model().objects){
 const outer=o.shape?.length>=3?o.shape:[[0,0],[o.w,0],[o.w,o.h],[0,o.h]];
 const all=[...technicalCutouts(o,excludedId,pending,objects),...additional];
 if(!all.length)return {outline:outer,voids:[],edgeNotch:false,removedArea:0};
 if(!window.VSGlassCut?.difference)throw Error('Motore di sottrazione dei tagli non caricato');
 return window.VSGlassCut.difference(outer,all);
}
function technicalContourProfile(panel,outline){
 const arcs=[];
 for(const part of panelMounts(panel.id)){
  for(const path of part.technicalSpec?.exactPaths||[]){
   if(!Array.isArray(path?.points)||!Array.isArray(path.bulges)||path.points.length!==path.bulges.length)continue;
   const points=path.points.map(p=>[cutCoordinate(part.localX+N(p?.[0])),cutCoordinate(part.localY+N(p?.[1]))]);
   for(const [i,bulge] of path.bulges.entries()){
    if(Number.isFinite(bulge)&&Math.abs(bulge)>1e-9)arcs.push({a:points[i],b:points[(i+1)%points.length],bulge});
   }
  }
 }
 return window.VSGeometry.restoreContourArcs(outline,arcs);
}
function technicalPatternValid(owner,spec,x,y,excludedId=null,pending=[],objects=model().objects){
 if(!owner)return 'Lastra di riferimento non disponibile';
 if(!Number.isFinite(x)||!Number.isFinite(y))return 'Coordinate non valide';
 if(!spec.holes?.length&&!spec.cutouts?.length&&(x<0||x>owner.w||y<0||y>owner.h))return 'Il punto di fissaggio deve essere entro l’ingombro della lastra';
 const added=(spec.cutouts||[]).map(poly=>poly.map(p=>[cutCoordinate(x+N(p[0])),cutCoordinate(y+N(p[1]))]));
 const existing=technicalHoles(owner,excludedId,pending,objects),newHoles=(spec.holes||[]).map(h=>({x:cutCoordinate(x+N(h.x)),y:cutCoordinate(y+N(h.y)),r:N(h.r)}));
 for(const h of newHoles)if(!(h.r>0)||!insidePanel(owner,h.x,h.y,h.r))return 'Una foratura esce dal vetro: sposta l’accessorio';
 let result;
 try{
  if(spec.edgeNotch){
   const outer=owner.shape?.length>=3?owner.shape:[[0,0],[owner.w,0],[owner.w,owner.h],[0,owner.h]];
   if(!added.length||!window.VSGlassCut.difference(outer,added).edgeNotch)return 'Lo scasso deve aprirsi sul bordo della lastra';
  }
  result=technicalGlassShape(owner,added,excludedId,pending,objects);
 }
 catch(err){return 'Taglio non applicabile: '+err.message}

 const verified=window.VSGeometry.validate(result.outline,[...existing,...newHoles],result.voids);
 if(!verified.ok)return 'Conflitto fra le lavorazioni: '+verified.error;
 // The boolean engine rejects disconnected pieces. The CAD 2D and 3D render from this same derived outline.
 return null;
}
function technicalPlacement(item,x,y,pending=[],excluded=null){
 const owner=model().objects.find(o=>o.id===U.selected&&['glass','mirror'].includes(o.kind));
 if(!owner)return {ok:false,error:'Seleziona prima una lastra'};
 if(owner.curve)return {ok:false,error:'Le lavorazioni su vetro curvo richiedono una scheda dedicata'};
 if(item.status!=='approved')return {ok:false,error:'La scheda tecnica non è stata approvata'};
 if(owner.d<N(item.glass_min)||owner.d>N(item.glass_max))return {ok:false,error:'Spessore vetro non compatibile con la scheda accessorio'};
 const spec=item.cut_spec||{holes:[],cutouts:[]};
 const error=technicalPatternValid(owner,spec,x,y,excluded,pending);
 return error?{ok:false,error}:{ok:true,owner,spec};
}
function orientTechnicalItem(item,edge){
 const transforms={right:([x,y])=>[-x,y],bottom:([x,y])=>[-y,x],top:([x,y])=>[y,-x]};
 const transform=transforms[edge];
 if(!transform)return {...item,mountEdge:edge};
 const spec=item.cut_spec;
 return {...item,mountEdge:edge,cut_spec:{...spec,
  holes:(spec.holes||[]).map(h=>{const [x,y]=transform([N(h.x),N(h.y)]);return {...h,x,y};}),
  cutouts:(spec.cutouts||[]).map(poly=>poly.map(point=>transform(point.map(Number)))),
  exactPaths:spec.exactPaths?.map(path=>({points:path.points.map(point=>transform(point.map(Number))),bulges:path.bulges.map(b=>edge==='right'?-b:b)}))
 }};
}
function orientHardware(T,edge,model){
 const mount=new T.Group();
 mount.add(model);
 if(edge==='right')mount.scale.x=-1;
 if(edge==='bottom')mount.rotation.z=Math.PI/2;
 if(edge==='top')mount.rotation.z=-Math.PI/2;
 return mount;
}
function prepareTechnicalBatch(placements){
 const pending=[];
 const excluded=new Set(placements.map(p=>p.existingId).filter(Boolean));
 if(!placements.length)return {ok:false,error:'Aggiungi almeno una posizione'};
 for(const [index,{item,x,y,existingId,anchor,upgrade}] of placements.entries()){
  const placement=technicalPlacement(item,x,y,pending,excluded);
  if(!placement.ok)return {ok:false,error:'Accessorio '+(index+1)+' · '+placement.error};
  const {owner,spec}=placement;
  const original=existingId?model().objects.find(o=>o.id===existingId&&o.attachTo===owner.id&&o.technicalId===item.id):null;
  if(original?.sharedMount)return {ok:false,error:'Scollega la seconda lastra prima di modificare la scheda tecnica'};
  if(existingId&&(!original||pending.some(o=>o.existingId===existingId)))return {ok:false,error:'Accessorio da spostare non disponibile'};
  if([...model().objects.filter(o=>!excluded.has(o.id)),...pending].some(o=>o.attachTo===owner.id&&o.technicalId===item.id&&Math.hypot(o.localX-x,o.localY-y)<.1))
   return {ok:false,error:'Accessorio '+(index+1)+' · già presente in questa posizione'};
  pending.push({kind:'accessory',attachTo:owner.id,technicalId:item.id,technicalSpec:spec,localX:x,localY:y,verticalAnchor:anchor||null,item,existingId,upgrade});
 }
 return {ok:true,pending};
}
function placeTechnicalBatch(placements){
 const result=prepareTechnicalBatch(placements);
 if(!result.ok)return result;
 remember();
 const added=result.pending.map(({item,kind,existingId,upgrade,...position})=>{
  const data={
   ...position,accessoryType:item.category,technicalCode:item.code,
   technicalSpec:structuredClone(position.technicalSpec),technicalUpdatedAt:item.updated_at,mountEdge:item.mountEdge,
   technicalUnitPrice:Math.max(0,N(item.price)),standardAccessory:!!item.standard||String(item.id).startsWith('standard:')
  };
  const o=existingId?model().objects.find(o=>o.id===existingId):object(kind,item.name,0,0,0,N(item.dimensions?.w,50),N(item.dimensions?.h,65),N(item.dimensions?.d,35),data);
  if(existingId)Object.assign(o,upgrade?data:{...position,technicalSpec:data.technicalSpec,mountEdge:item.mountEdge});
  if(data.standardAccessory){
   if(['satin','chrome','black','brass'].includes(item.metalFinish))o.metalFinish=item.metalFinish;
   if(['borchia','pomolo','morsetto'].includes(item.category)&&item.dimensions){
    const {w,h,d}=item.dimensions;
    if(Number.isFinite(w)&&w>=22&&w<=72&&Number.isFinite(h)&&h>=22&&h<=100&&Number.isFinite(d)&&d>=8&&d<=100){o.w=w;o.h=h;o.d=d}
   }
   if(['cerniera','morsetto'].includes(item.category)&&item.hardware){
    const {plateThickness,wingWidth}=item.hardware;
    if(Number.isFinite(plateThickness)&&plateThickness>=3&&plateThickness<=12&&(item.category==='morsetto'||Number.isFinite(wingWidth)&&wingWidth>=20&&wingWidth<=80))o.hardware={plateThickness,...(item.category==='cerniera'?{wingWidth}:{})};
   }

   if(item.category==='maniglia'&&item.hardware){
    const {gripWidth,gripDepth,variant}=item.hardware;
    if(Number.isFinite(gripWidth)&&gripWidth>=12&&gripWidth<=40&&Number.isFinite(gripDepth)&&gripDepth>=35&&gripDepth<=100&&gripDepth>=gripWidth+15&&['round','square'].includes(variant)){
     o.hardware={gripWidth,gripDepth,variant};o.d=gripDepth;
    }
   }
  }
  if(data.standardAccessory&&item.category==='maniglia'&&data.technicalSpec.holes?.length===2){
   const [a,b]=data.technicalSpec.holes,span=Math.hypot(b.x-a.x,b.y-a.y)+30;
   const width=Math.max(25,N(o.hardware?.gripWidth,20));o.w=Math.abs(b.x-a.x)>Math.abs(b.y-a.y)?span:width;o.h=Math.abs(b.x-a.x)>Math.abs(b.y-a.y)?width:span;
  }
  linkedAccessoryPosition(o);
  return o;
 });
 model().objects.push(...added.filter(o=>!model().objects.includes(o)));
 refresh(true);
 return {ok:true,id:added[0].id};
}
function placeTechnicalAccessory(item,x,y){return placeTechnicalBatch([{item,x,y}]);}
function curvedShowerGeometry(Three,o){
 const curve=o.curve||{x:-o.w/2,z:-o.d/2,radius:o.trayRadius,start:0,end:90};
 const start=curve.start*Math.PI/180,end=curve.end*Math.PI/180;
 const [cx,,cz]=o.curve?panelVector(o,curve.x-o.x,0,curve.z-o.z,true):[curve.x,0,curve.z];
 const angle=N(o.ry)*Math.PI/180;
 const outer=curve.radius+(o.curve?o.d/2:0),inner=o.curve?curve.radius-o.d/2:0;
 const shape=new Three.Shape();
 for(const [radius,from,to] of [[outer,start,end],[inner,end,start]]){
  for(let i=0;i<=24;i++){
   const theta=from+(to-from)*i/24+angle;
   const x=cx+Math.cos(theta)*radius,y=-(cz+Math.sin(theta)*radius);
   if(radius===outer&&i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
   if(!radius)break;
  }
 }
 shape.closePath();
 const mesh=new Three.ExtrudeGeometry(shape,{depth:o.h,bevelEnabled:false});
 mesh.rotateX(-Math.PI/2);
 mesh.translate(0,-o.h/2,0);
 return mesh;
}
const metalFinishes={
 satin:{label:'Acciaio satinato',color:0x8a9196,metalness:.91,roughness:.32},
 chrome:{label:'Cromato',color:0xb6b9be,metalness:1,roughness:.16},
 black:{label:'Nero opaco',color:0x242629,metalness:.68,roughness:.43},
 brass:{label:'Ottone satinato',color:0xb69a60,metalness:.9,roughness:.35}
};
let brushedRoughness;
function hardwareMaterial(Three,o){
 const {color,metalness,roughness}=metalFinishes[o.metalFinish]||metalFinishes.satin;
 const material=new Three.MeshStandardMaterial({color,metalness,roughness,envMapIntensity:1.15});
 if((o.metalFinish||'satin')==='satin'){
  if(!brushedRoughness){
   const width=16,height=128,data=new Uint8Array(width*height*4);
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const offset=(y*width+x)*4;
    const value=210+Math.round(35*Math.sin(y*2.37)+8*Math.cos(x*.7+y*.12));
    data.set([value,value,value,255],offset);
   }
   brushedRoughness=new Three.DataTexture(data,width,height,Three.RGBAFormat);
   brushedRoughness.wrapS=brushedRoughness.wrapT=Three.RepeatWrapping;
   brushedRoughness.magFilter=Three.LinearFilter;
   brushedRoughness.minFilter=Three.LinearFilter;
   brushedRoughness.needsUpdate=true;
  }
  material.roughnessMap=brushedRoughness;
 }
 return material;
}
function roundedSection(Three,length,height,depth,radius){
 const u=depth/2,v=height/2,r=Math.min(radius,u*.8,v*.8);
 const shape=new Three.Shape();
 shape.moveTo(-u+r,-v);shape.lineTo(u-r,-v);
 shape.quadraticCurveTo(u,-v,u,-v+r);shape.lineTo(u,v-r);
 shape.quadraticCurveTo(u,v,u-r,v);shape.lineTo(-u+r,v);
 shape.quadraticCurveTo(-u,v,-u,v-r);shape.lineTo(-u,-v+r);
 shape.quadraticCurveTo(-u,-v,-u+r,-v);
 const mesh=new Three.ExtrudeGeometry(shape,{depth:length,bevelEnabled:false,curveSegments:4});
 mesh.rotateY(Math.PI/2);mesh.translate(-length/2,0,0);
 return mesh;
}
function profileMesh(Three,o){
 const group=new Three.Group();
 group.position.set(N(o.x),N(o.y),N(o.z));
 group.rotation.set(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(o[key]))));
 group.userData.studioId=o.id;
 const metal=hardwareMaterial(Three,o);
 const inset=new Three.MeshStandardMaterial({color:0x303438,metalness:.4,roughness:.56});
 const polymer=new Three.MeshStandardMaterial({color:0x25292a,roughness:.82});
 const unused=new Set([metal,inset,polymer]);
 const w=Math.max(1,N(o.w)),h=Math.max(1,N(o.h)),d=Math.max(1,N(o.d));
 const add=(name,length,height,depth,x,y,z,r,material=metal)=>{
  const mesh=new Three.Mesh(roundedSection(Three,length,height,depth,r),material);
  unused.delete(material);
  mesh.name=name;mesh.userData.studioId=o.id;mesh.userData.hardwareFinish=true;
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
 };
 const name=String(o.name||'');
 const upperRail=/binario|guida superiore/i.test(name);
 const handrail=/corrimano/i.test(name);
 const base=/profilo base/i.test(name)||o.profileRole==='shoe';
 if(o.profileRole==='stairPost'){
  const round=o.postShape==='round';
  const cylinder=(name,diameter,height,x,y,z)=>{
   const mesh=new Three.Mesh(new Three.CylinderGeometry(diameter/2,diameter/2,height,32),metal);
   mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;
   mesh.userData.studioId=o.id;mesh.userData.hardwareFinish=true;group.add(mesh);unused.delete(metal);
   return mesh;
  };
  if(round){
   cylinder('Tubolare tondo',w,h-5,0,2.5,0);
   cylinder('Rosone tondo',68,7,0,-h/2+3.5,0);
   cylinder('Tappo tondo',w+.7,3,0,h/2-1.5,0);
  }else{
   add('Tubolare quadro',w,h-5,d,0,2.5,0,1.7);
   add('Piastra quadra',68,7,68,0,-h/2+3.5,0,3);
   add('Tappo quadro',w+.7,3,d+.7,0,h/2-1.5,0,1.3);
  }
  for(const [x,z] of [[-22,-22],[-22,22],[22,-22],[22,22]])cylinder('Vite della piastra',7,3,x,-h/2+8,z);
  const glass=N(o.glassThickness,12);
  for(const {sign,y} of o.jaws||[]){
   add('Attacco morsetto',12,36,27,sign*21,y,0,3);
   for(const face of [-1,1]){
    add('Ganascia arrotondata',37,34,5,sign*35,y,face*(glass/2+3.5),7.5);
    add('Guarnizione a contatto col vetro',32,30,1,sign*37,y,face*(glass/2+.5),5,polymer);
   }
   for(const dy of [-8,8]){
    const screw=cylinder('Vite della ganascia',5,1.8,sign*42,y+dy,glass/2+6.5);
    screw.rotation.x=Math.PI/2;
   }
  }
 }else if(o.profileRole==='stairRecess'){
  const glass=Math.max(6,N(o.glassThickness,12));
  const lip=(d-glass)/2;
  add('Fondo della canalina',w,6,d,0,-h/2+3,0,1.8);
  for(const side of [-1,1]){
   add('Parete portante in alluminio',w,h-6,4,0,3,side*(d-4)/2,1);
   add('Coperchio a filo',w,3,lip-1,0,h/2-1.5,side*(d+glass+2)/4,.8);
   add('Guarnizione contro la lastra',w,9,2.3,0,h/2-4.5,side*(glass+2.2)/2,.6,polymer);
   add('Cuneo di serraggio',w,12,7,0,-7,side*(glass/2+4.2),1,inset);
  }
  add('Appoggio della lastra',w,4,glass+8,0,-h/2+7,0,1,polymer);
 }else if(o.profileRole==='stairShoe'){
  const side=5,glass=N(o.glassThickness,12);
  add('Fondo del profilo portavetro',w,6,d,0,-h/2+3,0,2);
  for(const sign of [-1,1]){
   add('Fianco portante estruso',w,h-6,side,0,3,sign*(d-side)/2,2);
   add('Guarnizione continua portavetro',w,8,3,0,11,sign*(glass/2+1.5),.8,polymer);
   add('Cuneo di serraggio',w,12,6,0,-15,sign*(glass/2+3),1.2,inset);
  }
  for(const x of o.fasten||[]){
   add('Piastrina di fissaggio',41,28,3,x,-8,-d/2+.6,2);
   add('Testa fissaggio incassata',9,9,2,x,-8,-d/2+2,2,inset);
  }
  for(const sign of [-1,1])add('Tappo sagomato di estremità',2,h,d,sign*(w/2-1),0,0,2,polymer);
 }else if(upperRail||base){
  const side=Math.min(4,d/7,h/5),cap=Math.min(2,w/12),sign=upperRail?1:-1;
  add('Anima del profilo',w,side,d,0,sign*(h-side)/2,0,.9);
  for(const z of [-1,1]){
   add('Fianco estruso',w,h-side,side,0,-sign*side/2,z*(d-side)/2,1.1);
   if(w>20)add('Battuta interna',w-cap*2,Math.min(2,h/8),side,0,-sign*(h/2-side),z*(d-3*side)/2,.45,inset);
  }
  if(w>20)for(const x of [-1,1])add('Terminale',cap,h,d,x*(w-cap)/2,0,0,1.4,polymer);
 }else if(o.profileRole==='post'||o.profileRole==='glazingPost'){
  add('Corpo montante',w,h,d,0,0,0,1.6);
  if(o.profileRole==='post'){
   const baseW=w+36,baseD=d+32,y=-h/2+3;
   add('Piastra di fissaggio',baseW,6,baseD,0,y,0,1.2);
   for(const x of [-1,1])for(const z of [-1,1]){
    const bolt=new Three.Mesh(new Three.CylinderGeometry(4.1,4.8,3,6),metal);
    bolt.position.set(x*(baseW/2-10),y+4.5,z*(baseD/2-10));
    bolt.name='Testa vite';bolt.userData.studioId=o.id;bolt.castShadow=true;
    group.add(bolt);
   }
  }else{
   for(const side of [-1,1]){
    add('Fermavetro',5,h-12,11,side*(w/2-2),0,d/2-7,1.1);
    add('Guarnizione verticale',2,h-20,4,side*(w/2+.3),0,d/2-11,.45,polymer);
   }
  }
 }else if(o.profileRole==='jamb'||o.profileRole==='header'){
  add('Corpo telaio',w,h,d,0,0,0,1.3);
  if(o.profileRole==='jamb'){
   add('Battuta verticale',Math.min(6,w/3),h-8,7,-w*.17,0,d/2-5,.7);
   add('Guarnizione verticale',2,h-8,3,-w*.17,0,d/2-1,.4,polymer);
  }else{
   add('Battuta traverso',w-8,Math.min(6,h/3),7,0,-h*.2,d/2-5,.8);
   add('Guarnizione traverso',w-8,2,3,0,-h*.2,d/2-1,.4,polymer);
  }
 }else if(o.profileRole==='brace'){
  const tube=new Three.Mesh(new Three.CylinderGeometry(h/2,h/2,w,28),metal);
  tube.rotation.z=Math.PI/2;
  tube.name='Tubo tirante';tube.userData.studioId=o.id;tube.castShadow=true;
  group.add(tube);unused.delete(metal);
  for(const dir of [-1,1])add('Attacco tirante',12,h+8,d+8,dir*(w/2-6),0,0,2);
 }else if(handrail){
  const radius=Math.min(h,d)*.32;
  add('Impugnatura',w,h,d,0,0,0,radius);
  if(w>18)for(const x of [-1,1])add('Chiusura corrimano',1.2,h*.93,d*.93,x*(w-.6)/2,0,0,radius, inset);
 }else{
  add('Profilo metallico',w,h,d,0,0,0,Math.min(2.5,w/4,h/4,d/4));
 }
 for(const material of unused)material.dispose();
 return group;
}
const porcelainMaterials=new Map();
function porcelainMaps(Three,finish){
 if(porcelainMaterials.has(finish))return porcelainMaterials.get(finish);
 const size=512,diffuse=document.createElement('canvas'),relief=document.createElement('canvas');
 diffuse.width=diffuse.height=relief.width=relief.height=size;
 const color=diffuse.getContext('2d'),height=relief.getContext('2d');
 const palette={tile:[177,166,152],tileSage:[138,151,134],tileSlate:[96,103,108]};
 const base=palette[finish]||palette.tile;
 let seed=1999;
 const next=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 const rgb=(offset,alpha)=>`rgba(${base.map(v=>v+offset).join(',')},${alpha})`;
 for(let y=0;y<2;y++)for(let x=0;x<2;x++){
  const px=x*256,py=y*256,tone=Math.round((next()-.5)*15);
  color.fillStyle=rgb(-37,1);color.fillRect(px,py,256,256);
  height.fillStyle='#454545';height.fillRect(px,py,256,256);
  const surface=color.createLinearGradient(px,py,px+256,py+256);
  surface.addColorStop(0,rgb(tone+6,1));surface.addColorStop(1,rgb(tone-4,1));
  color.fillStyle=surface;color.fillRect(px+.55,py+1,254.9,254);
  height.fillStyle='#999';height.fillRect(px+.5,py+.9,255,254.2);
  height.fillStyle='#c2c2c2';height.fillRect(px+1.4,py+1.6,253.2,252.8);
  for(let i=0;i<400;i++){
   const xx=px+4+next()*246,yy=py+4+next()*246;
   color.fillStyle=i%2?'rgba(255,255,255,.075)':'rgba(40,32,27,.05)';
   color.fillRect(xx,yy,next()*4+1,next()*3+1);
  }
 }
 const map=new Three.CanvasTexture(diffuse),bump=new Three.CanvasTexture(relief);
 map.encoding=Three.sRGBEncoding;
 for(const texture of [map,bump]){texture.wrapS=texture.wrapT=Three.RepeatWrapping;texture.anisotropy=8;}
 const result={map,bump};
 porcelainMaterials.set(finish,result);
 return result;
}
function porcelainFace(Three,finish,width,height){
 const source=porcelainMaps(Three,finish),map=source.map.clone(),bumpMap=source.bump.clone();
 for(const texture of [map,bumpMap]){texture.repeat.set(width/1200,height/600);texture.needsUpdate=true;}
 const material=new Three.MeshStandardMaterial({map,bumpMap,bumpScale:.85,roughness:.52,envMapIntensity:.64});
 material.userData.porcelain=true;
 return material;
}
function showerTraySurface(Three,o){
 const outline=[];
 if(o.trayRadius){
  const left=-o.w/2,back=-o.d/2,radius=o.trayRadius;
  for(let i=0;i<=32;i++){
   const angle=i*Math.PI/64;
   outline.push([left+radius*Math.cos(angle),back+radius*Math.sin(angle)]);
  }
  outline.push([left,back]);
 }else{
  const r=Math.min(18,o.w/8,o.d/8);
  for(const [sx,sz,angle] of [[1,1,0],[-1,1,Math.PI/2],[-1,-1,Math.PI],[1,-1,3*Math.PI/2]]){
   const cx=sx*(o.w/2-r),cz=sz*(o.d/2-r);
   for(let j=0;j<=6;j++){const t=angle+j*Math.PI/12;outline.push([cx+Math.cos(t)*r,cz+Math.sin(t)*r]);}
  }
 }
 const points=outline.flatMap(([x,z],i)=>{
  const [nextX,nextZ]=outline[(i+1)%outline.length],steps=Math.max(1,Math.ceil(Math.hypot(nextX-x,nextZ-z)/45));
  return Array.from({length:steps},(_,j)=>[x+(nextX-x)*j/steps,z+(nextZ-z)*j/steps]);
 });
 const drainZ=-o.d*.3,opening=35,top=o.h/2;
 const positions=[],indices=[];
 const levels=[0,.81,.91,.97,1,1],profile=[top-17,top-12,top-2,top,top-1,-top];
 const count=points.length;
 for(const [i,ratio] of levels.entries()){
  for(const [x,z] of points){
   const dx=x,dz=z-drainZ,len=Math.hypot(dx,dz);
   const t=opening/len+(1-opening/len)*ratio;
   positions.push(dx*t,profile[i],drainZ+dz*t);
  }
 }
 for(let ring=0;ring<levels.length-1;ring++)for(let i=0;i<count;i++){
  const a=ring*count+i,b=ring*count+(i+1)%count,c=a+count,d=b+count;
  indices.push(a,b,c,b,d,c);
 }
 const geometry=new Three.BufferGeometry();
 geometry.setAttribute('position',new Three.Float32BufferAttribute(positions,3));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 return geometry;
}
function beveledFinishGeometry(Three,o){
 const w=N(o.w),h=N(o.h),d=N(o.d);
 const bevel=Math.min(2.5,h/5,d/5);
 const x=w/2-bevel,y=h/2-bevel,depth=d-2*bevel;
 const shape=new Three.Shape();
 shape.moveTo(-x,-y);shape.lineTo(x,-y);shape.lineTo(x,y);shape.lineTo(-x,y);shape.closePath();
 const geometry=new Three.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3});
 geometry.translate(0,0,-depth/2);
 // Reuse the box surface materials by assigning UVs and faces from their normals.
 geometry.clearGroups();
 const position=geometry.attributes.position,normal=geometry.attributes.normal,uv=geometry.attributes.uv;
 let previous=-1,start=0;
 for(let i=0;i<position.count;i+=3){
  const axes=[normal.getX(i),normal.getY(i),normal.getZ(i)];
  const axis=axes.reduce((best,value,index)=>Math.abs(value)>Math.abs(axes[best])?index:best,0);
  const material=axis*2+(axes[axis]<0?1:0);
  if(material!==previous){
   if(previous>=0)geometry.addGroup(start,i-start,previous);
   previous=material;start=i;
  }
  for(let j=i;j<i+3;j++){
   const u=axis===0?position.getZ(j)/d:position.getX(j)/w;
   const v=axis===1?position.getZ(j)/d:position.getY(j)/h;
   uv.setXY(j,u+.5,v+.5);
  }
 }
 geometry.addGroup(start,position.count-start,previous);
 return geometry;
}
// Keep Three.js shader locals namespaced: its lighting chunk already declares
// a ReflectedLight struct named reflectedLight. A conflicting local prevents
// the whole transparent glass material from compiling.
function studioGlassShader(shader){
 shader.fragmentShader=shader.fragmentShader.replace(
  'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
  `vec3 vsTowardViewer = normalize(vViewPosition);
  float vsAngle = abs(dot(normal, vsTowardViewer));
  float vsFresnel = 0.04 + 0.96 * pow(1.0 - vsAngle, 5.0);
  vec3 vsReflected = inverseTransformDirection(reflect(-vsTowardViewer, normal), viewMatrix);
  float vsKey = pow(max(dot(vsReflected, normalize(vec3(-3.0, 4.0, 3.0))), 0.0), 10.0);
  float vsRim = pow(max(dot(vsReflected, normalize(vec3(4.0, 2.0, -3.0))), 0.0), 22.0);
  float vsStudioLight = 0.25 * vsKey + 0.32 * vsRim;
  vec3 vsStudioReflectedLight = vec3(0.84, 0.92, 0.96) * vsStudioLight;
  gl_FragColor = vec4( outgoingLight * 0.54 + vsStudioReflectedLight, clamp(diffuseColor.a * 0.60 + vsFresnel * 0.56 + vsStudioLight * 0.34, 0.075, 0.68) );`
 );
}
// ExtrudeGeometry groups both caps together. A mirror reflects only its
// front (+Z); keep the rear coating and the polished perimeter distinct.
function splitMirrorFaces(geometry){
 const normal=geometry.attributes.normal;
 geometry.clearGroups();
 let previous=-1,start=0;
 for(let i=0;i<normal.count;i+=3){
  const z=normal.getZ(i),index=z>.9?0:z<-.9?2:1;
  if(index!==previous){if(previous>=0)geometry.addGroup(start,i-start,previous);start=i;previous=index;}
 }
 if(previous>=0)geometry.addGroup(start,normal.count-start,previous);
}
function createMesh(o){
 const Three=T();
 if(o.profileRole==='stairRail'||o.profileRole==='stairRailJoint'){
  const joint=o.profileRole==='stairRailJoint';
  const geometry=joint?new Three.SphereGeometry(16,24,12):new Three.CylinderGeometry(16,16,o.w,28);
  if(!joint)geometry.rotateZ(Math.PI/2);
  const mesh=new Three.Mesh(geometry,hardwareMaterial(Three,o));
  mesh.position.set(o.x,o.y,o.z);mesh.rotation.set(0,N(o.ry)*Math.PI/180,N(o.rz)*Math.PI/180);
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.studioId=o.id;
  return mesh;
 }
 if(o.kind==='profile'){
  if(!o.curve)return profileMesh(Three,o);
  const rail=new Three.Mesh(curvedShowerGeometry(Three,o),hardwareMaterial(Three,o));
  rail.position.set(o.x,o.y,o.z);rail.castShadow=true;rail.receiveShadow=true;rail.userData.studioId=o.id;
  return rail;
 }
 const glass=['glass','mirror'].includes(o.kind),building=['wall','floor','stair','balcony'].includes(o.kind);let geo;
 if(o.stairSection){
  const section=o.stairSection,outline=new Three.Shape();
  for(const [i,[x,y]] of section.polygon.entries())outline[i?'lineTo':'moveTo'](x-section.span/2,y-o.h/2);
  outline.closePath();
  geo=new Three.ExtrudeGeometry(outline,{depth:section.width,bevelEnabled:false});
  geo.translate(0,0,-section.width/2);
  geo.rotateY(section.angle);
 }
 else if(o.drainDetail)geo=showerTraySurface(Three,o);
 else if(o.curve||o.trayRadius)geo=curvedShowerGeometry(Three,o);
 else if(glass){
  // Use the same manufactured outline and machining as CAD 2D and DXF.
  const derived=technicalGlassShape(o),profile=new Three.Shape();
  const path=(target,points)=>{for(const [i,[x,y]] of points.entries())target[i?'lineTo':'moveTo'](x-o.w/2,y-o.h/2);target.closePath()};
  path(profile,derived.outline);
  for(const polygon of derived.voids){const cut=new Three.Path();path(cut,polygon);profile.holes.push(cut)}
  for(const h of technicalHoles(o)){
   const cut=new Three.Path();
   if(h.type==='slot'&&h.length>2*h.r)path(cut,window.VSGeometry.slotOutline(h,32));
   else cut.absarc(h.x-o.w/2,h.y-o.h/2,h.r,0,Math.PI*2,true);
   profile.holes.push(cut);
  }
  geo=new Three.ExtrudeGeometry(profile,{depth:Math.max(1,o.d),bevelEnabled:false,curveSegments:32});
  geo.translate(0,0,-o.d/2);
 }
 else if(o.beveled)geo=beveledFinishGeometry(Three,o);
 else geo=new Three.BoxGeometry(Math.max(1,o.w),Math.max(1,o.h),Math.max(1,o.d));
 let material;
 if(glass){
  const mirror=o.kind==='mirror',studio=viewMode==='studio';
  material=new Three.MeshPhysicalMaterial({
   color:mirror?0xdde6e8:studio?0xf6fffd:0xb5dfd8,
   metalness:mirror?1:0,roughness:mirror?.095:studio?.026:.045,
   transmission:mirror||studio?0:.96,transparent:studio&&!mirror,opacity:studio&&!mirror?.10:1,
   ior:1.52,thickness:Math.max(1,o.d),side:Three.FrontSide,
   envMapIntensity:studio?.8:1.15,depthWrite:!studio||mirror
  });
  if(!mirror&&cadMaterial(o)!=='clear'){const type=cadMaterial(o);material.color.setHex(cadGlassMaterials[type].color);if(type==='frosted'){material.roughness=.65;material.transmission=studio?0:.65;material.opacity=studio?.55:1}else if(type==='smoked'||type==='bronze'){material.opacity=studio?.32:1;material.transmission=studio?0:.78}}
  if(viewMode==='technical'){material.transmission=0;material.transparent=!mirror;material.opacity=mirror?1:.55;material.depthWrite=mirror;if(mirror)material.roughness=.45;}
  if(studio&&!mirror){
   material.clearcoat=1;
   material.clearcoatRoughness=.045;
   material.onBeforeCompile=studioGlassShader;
  }
  if(mirror){
   const rim=new Three.MeshStandardMaterial({color:0x487064,metalness:.63,roughness:.2});
   const back=new Three.MeshStandardMaterial({color:0x303739,roughness:.7});
   if(geo.type==='ExtrudeGeometry'){splitMirrorFaces(geo);material=[material,rim,back];}
   else material=[rim,rim,rim,rim,material,back];
  }
  if(studio&&!mirror&&!o.curve){
   const polishedEdge=material.clone();
   // Neutral green edge for clear glass; retain the tint of colored glass.
   polishedEdge.color.setHex(0x8cb8a6);
   const finish=cadMaterial(o);
   if(finish!=='clear')polishedEdge.color.lerp(new Three.Color(cadGlassMaterials[finish].color),.72);
   polishedEdge.opacity=.54;
   polishedEdge.clearcoat=1;
   polishedEdge.roughness=.085;
   polishedEdge.thickness=o.d*1.5;
   material=geo.type==='ExtrudeGeometry'?[material,polishedEdge]:[polishedEdge,polishedEdge,polishedEdge,polishedEdge,material,material];
  }
 }else if(o.drainDetail){
  material=new Three.MeshPhysicalMaterial({color:0xe5e0d6,roughness:.32,clearcoat:.45,clearcoatRoughness:.32,envMapIntensity:.62,side:Three.DoubleSide});
 }else if(building){
  const source=makeSurfaceTexture(Three,o.finish||'concrete');const surface=o.finish||'concrete';
  const makeFace=(a,b)=>{if(o.kind==='wall'&&surface.startsWith('tile'))return porcelainFace(Three,surface,a,b);const t=source.clone();t.needsUpdate=true;t.repeat.set(Math.max(.2,a/650),Math.max(.2,b/650));return new Three.MeshStandardMaterial({map:t,roughness:surface==='marble'?.32:surface==='limestone'?.56:surface==='deckWood'?.67:.8,metalness:0,color:o.environmentColor|| (surface==='deckWood'?0xb9a58b:0xffffff)})};
  material=[makeFace(o.d,o.h),makeFace(o.d,o.h),makeFace(o.w,o.d),makeFace(o.w,o.d),makeFace(o.w,o.h),makeFace(o.w,o.h)];
 }else material=hardwareMaterial(Three,o);
 const mesh=new Three.Mesh(geo,material);mesh.position.set(N(o.x),N(o.y),N(o.z));mesh.rotation.set(N(o.rx)*Math.PI/180,N(o.ry)*Math.PI/180,N(o.rz)*Math.PI/180);mesh.castShadow=!glass;mesh.receiveShadow=true;mesh.userData.studioId=o.id;
 if(glass){
  const roomGlass=['doccia','porta','vetrina'].includes(model().studio.category);
  const edgeColor=viewMode==='technical'?0x217fa1:viewMode==='studio'&&!roomGlass?0xadc5bd:0x32645e;
  const opacity=viewMode==='technical'?1:viewMode==='studio'&&!roomGlass?.22:.48;
  const edges=new Three.LineSegments(new Three.EdgesGeometry(geo,12),new Three.LineBasicMaterial({color:edgeColor,transparent:true,opacity,depthTest:true}));
  mesh.add(edges);
 }
 if(o.kind==='floor'&&o.name==='Piatto doccia'){
  const steel=hardwareMaterial(Three,{metalFinish:'satin'});
  const z=-o.d*.3,y=o.h/2-(o.drainDetail?17:0);
  const drain=new Three.Mesh(new Three.CylinderGeometry(31,31,2,40),steel);
  drain.position.set(0,y-.15,z);
  mesh.add(drain);
  if(o.drainDetail){
   const seal=new Three.MeshStandardMaterial({color:0xb9b2a6,roughness:.48});
   for(const side of o.sealedSides||[]){
    const rear=side==='rear',length=rear?o.w:o.d;
    const strip=new Three.Mesh(new Three.CylinderGeometry(2.4,2.4,length-18,12),seal);
    if(rear)strip.rotation.z=Math.PI/2;else strip.rotation.x=Math.PI/2;
    strip.position.set(rear?0:(side==='left'?-1:1)*(o.w/2-2.5),o.h/2-.6,rear?-o.d/2+2.5:0);
    mesh.add(strip);
   }
   if(!o.sealedSides?.length)seal.dispose();
   const socket=new Three.MeshStandardMaterial({color:0x2b3237,roughness:.8});
   const inset=new Three.Mesh(new Three.CylinderGeometry(35,35,4,48),socket);
   inset.position.set(0,y-2.7,z);mesh.add(inset);
   const edge=new Three.Mesh(new Three.TorusGeometry(33,1,10,48),steel);
   edge.rotateX(Math.PI/2);edge.position.set(0,y-.15,z);mesh.add(edge);
   for(const x of [-17,-8.5,0,8.5,17]){
    const slot=new Three.Mesh(new Three.BoxGeometry(2.6,.5,42-20*Math.abs(x)/17),socket);
    slot.position.set(x,y+.98,z);mesh.add(slot);
   }
  }
 }
 if(o.showerFixture){
  const metal=hardwareMaterial(Three,{metalFinish:'chrome'}),surface=o.d/2;
  const pipe=(r,length,x,y,z)=>{
   const part=new Three.Mesh(new Three.CylinderGeometry(r,r,length,24),metal);
   part.position.set(x,y,z);part.castShadow=true;part.receiveShadow=true;mesh.add(part);return part;
  };
  const x=-o.w*.15,lower=1020-o.h/2,upper=2050-o.h/2;
  const studioFixture=V?.bathroom?.visible;
  if(!studioFixture)pipe(10,upper-lower,x,(upper+lower)/2,surface+56);
  const reach=studioFixture?290:154;
  pipe(21,12,x,upper,surface+6).rotation.x=Math.PI/2;
  pipe(10,reach-13,x,upper,surface+reach/2).rotation.x=Math.PI/2;
  pipe(12,23,x,upper-8,surface+reach);
  pipe(98,10,x,upper-22,surface+reach);
  const sprayMaterial=new Three.MeshStandardMaterial({color:0x333735,roughness:.58});
  const spray=new Three.Mesh(new Three.CylinderGeometry(92,92,2,48),sprayMaterial);
  spray.position.set(x,upper-27,surface+reach);mesh.add(spray);
  for(const side of [-1,1]){
   pipe(26,12,x+side*68,lower,surface+6).rotation.x=Math.PI/2;
   pipe(10,38,x+side*68,lower,surface+24).rotation.x=Math.PI/2;
  }
  pipe(18,170,x,lower,surface+44).rotation.z=Math.PI/2;
  if(studioFixture){
   const handShower=new Three.Mesh(roundedSection(Three,20,170,21,3),sprayMaterial);
   handShower.rotation.z=-.10;handShower.position.set(x+190,lower+115,surface+39);mesh.add(handShower);
   pipe(11,23,x+182,lower+32,surface+39);
   const hosePath=[
    [x+31,lower-19,surface+45],[x+41,lower-185,surface+64],
    [x+104,lower-476,surface+77],[x+160,lower-421,surface+91],
    [x+178,lower-188,surface+73],[x+182,lower+20,surface+39]
   ].map(([a,b,c])=>new Three.Vector3(a,b,c));
   const hose=new Three.Mesh(new Three.TubeGeometry(new Three.CatmullRomCurve3(hosePath),42,3.3,8),metal);
   hose.castShadow=true;hose.receiveShadow=true;mesh.add(hose);
  }
 }
 if(o.kind==='stair'){
   const [dx,dz]=o.treadDirection||[0,-1];
   const alongX=Math.abs(dx)>.5;
   const nose=new Three.Mesh(roundedSection(Three,alongX?o.d-8:o.w-8,8,12,2),
    new Three.MeshStandardMaterial({color:0x927758,roughness:.54}));
   if(alongX)nose.rotation.y=Math.PI/2;
   nose.position.set(-dx*(o.w/2-4),o.h/2-6,-dz*(o.d/2-4));
   mesh.add(nose);
 }
 if(o.mirrorDetail){
  const back=new Three.Mesh(geo.clone(),new Three.MeshStandardMaterial({color:0x2d3439,roughness:.56}));
  back.geometry.clearGroups();
  back.scale.set(.977,.983,.37);
  back.position.z=-o.d*.63;
  mesh.add(back);
  const metal=hardwareMaterial(Three,{metalFinish:'satin'});
  for(const x of [-.27,.27])for(const y of [-.25,.25]){
   const mount=new Three.Mesh(new Three.CylinderGeometry(16,16,12,24),metal);
   mount.rotation.x=Math.PI/2;mount.position.set(x*o.w,y*o.h,-o.d/2-8);
   mesh.add(mount);
  }
 }
 if(o.kind==='accessory'){
   let usesBox=false;
   const type=o.accessoryType||'borchia';const group=new Three.Group();group.position.copy(mesh.position);group.rotation.copy(mesh.rotation);group.userData.studioId=o.id;
   const metal=material;
   const add=(g,x,y,z,surface=metal)=>{const m=new Three.Mesh(g,surface);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;m.userData.studioId=o.id;m.userData.hardwareFinish=true;group.add(m);return m};
   // Turned metal components with rounded shoulders and machined grooves.
   const turned=(profile,x,y,z,surface=metal,axis='z')=>{
    const g=new Three.LatheGeometry(profile.map(([r,h])=>new Three.Vector2(r,h)),48);
    const m=add(g,x,y,z,surface);if(axis==='z')m.rotation.x=Math.PI/2;return m;
   };
   const owner=glassPanels().find(panel=>panel.id===o.attachTo);
   const standard=String(o.technicalId||'').startsWith('standard:');
   const glassT=N(owner?.d,10);
   // All standard component datums are relative to the front face of the glass.
   const washer=(x,y,z,r,t=1.5,surface=metal)=>{
    const part=add(new Three.CylinderGeometry(r,r,t,48),x,y,z,surface);part.rotation.x=Math.PI/2;return part;
   };
   const screw=(x,y,z,r=3,side=1)=>{
    const dark=new Three.MeshStandardMaterial({color:0x303438,roughness:.48,metalness:.65});
    const head=turned([[0,-.8],[r*.83,-.8],[r,-.3],[r,.3],[r*.83,.8],[0,.8]],x,y,z);
    head.name='Testa vite lavorata';
    add(new Three.CylinderGeometry(r*.43,r*.43,.24,6),x,y,z+side*.84,dark).rotation.x=Math.PI/2;
   };
   if(type==='borchia'||type==='morsetto'){
     const glass=glassPanels().find(panel=>panel.id===o.attachTo);
     const thickness=N(glass?.d,10),diameter=Math.max(22,Math.min(72,N(o.w,50)));
     const gasket=new Three.MeshStandardMaterial({color:0x252728,roughness:.9});
     const ring=(rTop,rBottom,length,z,surface=metal)=>{
      const piece=add(new Three.CylinderGeometry(rTop,rBottom,length,36),0,0,z,surface);
      piece.rotation.x=Math.PI/2;
      return piece;
     };
     if(type==='borchia'&&standard){
      const h=o.technicalSpec?.holes?.[0]||{x:0,y:0,r:9},radius=diameter/2,stand=Math.max(8,N(o.d,28));
      const x=N(h.x),y=N(h.y),rear=-glassT;
      washer(x,y,1,radius*.92,2,gasket).name='Guarnizione frontale';
      washer(x,y,rear-1,radius*.92,2,gasket).name='Guarnizione posteriore';
      turned([[0,-3],[radius-1,-3],[radius,-2],[radius,2],[radius-1,3],[0,3]],x,y,5).name='Disco frontale';
      washer(x,y,-glassT/2,Math.max(1,N(h.r,9)-.6),glassT).name='Perno passante';
      turned([[0,-stand/2],[radius*.78,-stand/2],[radius*.82,-stand/2+1],[radius*.82,stand/2-1],[radius*.78,stand/2],[0,stand/2]],x,y,rear-2-stand/2).name='Distanziale posteriore';
      washer(x,y,rear-stand-3,radius*.92,2).name='Rosetta di appoggio';
      screw(x,y,8.5,radius*.22);
     }else if(type==='borchia'){
      const radius=diameter/2,stem=Math.max(8,N(o.standOff,N(o.d,28)*.5));
      if(o.standOff){
       const sleeve=ring(radius*.63,radius*.69,stem,-stem/2-1);
       sleeve.name='Distanziale tornito';
       const washer=ring(radius*.86,radius*.86,2,-stem+1);
       washer.name='Rosetta lato soletta';
       ring(radius*.76,radius*.76,1.8,-2.2,gasket);
      }else ring(radius*.78,radius*.78,stem,-stem/2-1);
      ring(radius*.91,radius*.91,1.6,0,gasket);
      turned([[0,0],[radius*.92,0],[radius,.7],[radius,4],[radius*.96,4.8],[radius*.9,5.1],[0,5.1]],0,0,1.2).name='Testa borchia tornita';
      screw(0,0,6.35,radius*.23);
     }else{
      const height=Math.max(23,N(o.h,45));
      const face=thickness/2;
      const plate=standard?N(o.hardware?.plateThickness,5):5;
      if(o.stairClamp){
       const standoff=N(o.standOff),mount=-face-standoff;
       ring(diameter*.28,diameter*.28,Math.max(1,standoff-4),mount+(standoff-4)/2);
       ring(diameter*.38,diameter*.38,3,mount+1.5);
      }
      add(roundedSection(Three,diameter,height,plate,1.8),0,0,face+1+plate/2);
      add(roundedSection(Three,diameter,height,plate,1.8),0,0,-face-1-plate/2);
      add(roundedSection(Three,diameter*.9,height*.88,1,.35),0,0,face+.5,gasket);
      add(roundedSection(Three,diameter*.9,height*.88,1,.35),0,0,-face-.5,gasket);
      add(roundedSection(Three,6,height,thickness+2+2*plate,1),standard?-3:-diameter/2+3,0,0);
      for(const y of [-height*.26,height*.26]){
       screw(diameter*.28,y,face+plate+1.5,3);
      }
     }
   }else if(type==='maniglia'&&String(o.technicalId).startsWith('standard:')&&o.technicalSpec?.holes?.length===2&&(!o.mountEdge||o.mountEdge==='free')){
     const [a,b]=o.technicalSpec.holes;
     // Standard grips follow drilling centres. Legacy default shape stays unchanged.
     const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),radius=N(o.hardware?.gripWidth,20)/2;
     const gripDepth=o.hardware?N(o.hardware.gripDepth,45)-radius:32;
     const half=length/2+15;
     let grip;
     if(o.hardware?.variant==='square')grip=add(new Three.BoxGeometry(radius*2,half*2,radius*2),(a.x+b.x)/2,(a.y+b.y)/2,gripDepth,metal);
     else grip=turned([[0,-half],[radius-1.6,-half],[radius,-half+2],[radius,half-2],[radius-1.6,half],[0,half]],(a.x+b.x)/2,(a.y+b.y)/2,gripDepth,metal,'y');
     grip.rotation.z=-Math.atan2(dx,dy);
     const seal=new Three.MeshStandardMaterial({color:0x252728,roughness:.88});
     for(const h of [a,b]){
      add(new Three.CylinderGeometry(11,11,2,40),h.x,h.y,1,seal).rotation.x=Math.PI/2;
      turned([[0,-2],[11,-2],[13,-1],[13,1],[11,2],[0,2]],h.x,h.y,4);
      const postLength=Math.max(4,gripDepth-4),postHalf=postLength/2;
      turned([[0,-postHalf],[8,-postHalf],[7,-Math.max(0,postHalf-2)],[7,Math.max(0,postHalf-2)],[8,postHalf],[0,postHalf]],h.x,h.y,4+postHalf);
      washer(h.x,h.y,-glassT/2,Math.max(1,N(h.r,6)-.5),glassT).name='Perno passante';
      washer(h.x,h.y,-glassT-1,11,2,seal);washer(h.x,h.y,-glassT-4,13,4);screw(h.x,h.y,-glassT-7,4,-1);
     }
   }else if(type==='pomolo'){
     const seal=new Three.MeshStandardMaterial({color:0x252728,roughness:.88});
     const radius=standard?N(o.w,35)/2:17,depth=standard?N(o.d,40):40,head=Math.min(20,depth-10),neck=depth-head-6;
     washer(0,0,1,radius*.96,2,seal);washer(0,0,4,radius,4);
     add(new Three.CylinderGeometry(radius*.53,radius*.65,neck,40),0,0,6+neck/2).rotation.x=Math.PI/2;
     turned([[0,-head/2],[radius*.76,-head/2],[radius*.94,-head*.4],[radius,-head*.25],[radius,head*.25],[radius*.94,head*.4],[radius*.76,head/2],[0,head/2]],0,0,depth-head/2);
     if(standard){washer(0,0,-glassT/2,Math.max(1,N(o.technicalSpec?.holes?.[0]?.r,6)-.5),glassT);washer(0,0,-glassT-1,radius*.94,2,seal);washer(0,0,-glassT-4,radius,4);screw(0,0,-glassT-7,Math.min(4,radius*.25),-1);}
   }else if(type==='maniglia'){
     const owner=standardDoorHandleOwner(o);
     const length=Math.max(130,o.h||220);
     if(owner){
      const face=owner.d/2,grip=face+27;
      add(new Three.CylinderGeometry(9,9,length,28),0,0,grip);
      for(const y of [-length*.35,length*.35]){
       add(new Three.CylinderGeometry(6,6,grip+face,20),0,y,(grip-face)/2).rotation.x=Math.PI/2;
       add(new Three.CylinderGeometry(11,11,4,24),0,y,face+2).rotation.x=Math.PI/2;
       add(new Three.CylinderGeometry(10,10,4,24),0,y,-face-2).rotation.x=Math.PI/2;
      }
     }else{
      add(new Three.CylinderGeometry(10,10,length,20),0,0,28);
      for(const y of [-length*.35,length*.35]){
       add(new Three.CylinderGeometry(7,7,36,16),0,y,11).rotation.x=Math.PI/2;
       add(new Three.CylinderGeometry(12,12,5,20),0,y,-7).rotation.x=Math.PI/2;
      }
     }
   }else if(type==='foldJoint'){
     add(roundedSection(Three,14,48,7,1.2),-11,0,0);
     add(roundedSection(Three,14,48,7,1.2),11,0,0);
     add(new Three.CylinderGeometry(4.5,4.5,55,20),0,0,4);
   }else if(type==='roller'){
     add(new Three.BoxGeometry(26,22,18),0,0,0);
     const wheel=add(new Three.CylinderGeometry(8,8,12,16),0,14,0);
     wheel.rotation.x=Math.PI/2;
   }else if(type==='cerniera'&&o.technicalSpec){
     const glass=glassPanels().find(panel=>panel.id===o.attachTo);
     const thickness=N(glass?.d,8),standard=String(o.technicalId).startsWith('standard:');
     const pts=standard?(o.technicalSpec.cutouts||[]).flat():[];
     const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
     const horizontal=['top','bottom'].includes(o.mountEdge);
     const spanX=pts.length?Math.max(...xs)-Math.min(...xs):32,spanY=pts.length?Math.max(...ys)-Math.min(...ys):52;
     const depth=Math.max(15,horizontal?spanY:spanX);
     const height=Math.max(45,(horizontal?spanX:spanY)+20);
     const plate=standard?N(o.hardware?.plateThickness,5):5,wing=standard?N(o.hardware?.wingWidth,30):30;
     const gasket=new Three.MeshStandardMaterial({color:0x242728,roughness:.88});
     for(const side of [-1,1]){
      add(roundedSection(Three,depth+10,height,plate,2),depth/2,0,side*(thickness/2+1+plate/2));
      add(roundedSection(Three,depth+6,height-6,1,1),depth/2,0,side*(thickness/2+.5),gasket);
      for(const y of [-height*.29,height*.29])screw(depth*.65,y,side*(thickness/2+plate+1.6),3.2,side);
     }
     add(new Three.CylinderGeometry(6,6,height+4,32),-7,0,0);
     for(const y of [-height/2-2,height/2+2])add(new Three.CylinderGeometry(7,7,2,32),-7,y,0);
     add(roundedSection(Three,wing,height+10,plate,2),-10-wing/2,0,0);
   }else if(type==='cerniera'){
     add(new Three.BoxGeometry(35,70,9),-24,0,0);add(new Three.BoxGeometry(35,70,9),24,0,0);add(new Three.CylinderGeometry(6,6,76,20),0,0,9);
   }else if(type==='barra'){
    const length=Math.max(o.w,200),r=8;
    add(new Three.CylinderGeometry(r,r,length,32),0,0,0).rotation.z=Math.PI/2;
    for(const side of [-1,1]){
     add(new Three.CylinderGeometry(r+2,r+2,22,32),side*(length/2-10),0,0).rotation.z=Math.PI/2;
     add(new Three.CylinderGeometry(13,13,4,32),side*(length/2+2),0,0).rotation.z=Math.PI/2;
    }
   }
   else{usesBox=true;group.add(mesh);mesh.position.set(0,0,0);mesh.rotation.set(0,0,0);}
   if(o.technicalSpec){
    const bounds=new Three.Box3();
    for(const child of group.children){
     child.geometry.computeBoundingBox();
     child.updateMatrix();
     bounds.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrix));
    }
    const hardware=new Three.Group();
    hardware.add(...group.children);
    const owner=glassPanels().find(panel=>panel.id===o.attachTo);
    const clamped=['cerniera','morsetto'].includes(o.accessoryType)&&owner;
    const faceDatum=standard&&['borchia','maniglia','pomolo'].includes(o.accessoryType);
    for(const child of hardware.children)child.position.z-=faceDatum?0:clamped?owner.d/2:bounds.min.z;
    if(clamped&&o.accessoryType==='cerniera')group.userData.hingeFit='reference';
    const mount=orientHardware(Three,o.mountEdge,hardware);
    const [dx,dy]=standard?[0,0]:glassContactOffset(o);
    mount.position.set(dx+N(o.mountX),dy+N(o.mountY),N(o.mountZ));
    group.add(mount);
   }
   if(!usesBox)geo.dispose();
   return group;
 }
 return mesh;
}
const techGLBCache=new Map(),hingeSlotCache=new WeakMap();
function invalidateTechnicalAsset(id){
 if(!id)return;retireTechnicalGLB(id);
 if(V?.studio&&S.view==='designer')drawScene();
}

function hardwareContact(mount,box){
 const Three=T(),point=new Three.Vector3();
 const tolerance=Math.min(2,Math.max(.2,(box.max.z-box.min.z)*.04));
 mount.updateMatrixWorld(true);
 const scan=visit=>mount.traverse(mesh=>{
  const vertices=mesh.geometry?.attributes.position;
  if(!vertices)return;
  for(let i=0;i<vertices.count;i++){
   point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld);
   if(point.z<=box.min.z+tolerance)visit(point);
  }
 });
 const contact=new Three.Box3();
 scan(p=>contact.expandByPoint(p));
 if(contact.isEmpty())return box.getCenter(new Three.Vector3());
 // In the canonical orientation the glass is on the +X side of edge hardware.
 const midpoint=(contact.min.x+contact.max.x)/2;
 contact.makeEmpty();
 scan(p=>{if(p.x>=midpoint)contact.expandByPoint(p);});
 return contact.getCenter(new Three.Vector3());
}
function glassContactOffset(o){
 const owner=glassPanels().find(panel=>panel.id===o.attachTo);
 const directions={left:[1,0],right:[-1,0],bottom:[0,1],top:[0,-1]};
 const inward=directions[o.mountEdge];
 if(!owner||!inward)return [0,0];
 const outline=owner.shape?.length>=3?owner.shape:[[0,0],[owner.w,0],[owner.w,owner.h],[0,owner.h]];
 const inside=distance=>{
  const p=[o.localX+inward[0]*distance,o.localY+inward[1]*distance];
  return window.VSGeometry.pointInside(p,outline);
 };
 for(let distance=0;distance<=Math.min(160,Math.max(owner.w,owner.h));distance++){
  if(inside(distance)&&inside(distance+2))return inward.map(axis=>axis*(distance+2));
 }
 return [0,0];
}
function findHingeSlot(mount,thickness,autoOrient){
 const Three=T(),raycaster=new Three.Raycaster();
 const direction=new Three.Vector3(0,0,1);
 const materials=new Map();
 mount.traverse(node=>{
  if(!node.isMesh)return;
  for(const material of Array.isArray(node.material)?node.material:[node.material]){
   if(!materials.has(material))materials.set(material,material.side);
   material.side=Three.DoubleSide;
  }
 });
 const base=mount.rotation.y;
 let best=null;
 for(const turn of autoOrient?[0,Math.PI/2,-Math.PI/2,Math.PI]:[0]){
  mount.rotation.y=base+turn;
  mount.updateMatrixWorld(true);
  const box=new Three.Box3().setFromObject(mount),size=box.getSize(new Three.Vector3());
  const gaps=[];
  for(const fx of [.64,.77,.9])for(const fy of [.24,.42,.58,.76]){
   const x=box.min.x+size.x*fx,y=box.min.y+size.y*fy;
   raycaster.set(new Three.Vector3(x,y,box.min.z-1),direction);
   const cuts=[];
   for(const hit of raycaster.intersectObject(mount,true)){
    const z=hit.point.z;
    if(!cuts.length||Math.abs(z-cuts.at(-1))>.05)cuts.push(z);
   }
   for(let i=1;i+1<cuts.length;i+=2){
    const width=cuts[i+1]-cuts[i];
    if(width>=thickness-.2&&width<=thickness+Math.max(4,thickness*.45)){
     gaps.push({x,y,z:(cuts[i]+cuts[i+1])/2});
    }
   }
  }
  for(const sample of gaps){
   const group=gaps.filter(gap=>Math.abs(gap.z-sample.z)<=.8);
   if(group.length<3||group.length<=(best?.score||0))continue;
   const center=new Three.Vector3();
   for(const point of group)center.add(point);
   best={center:center.multiplyScalar(1/group.length),angle:mount.rotation.y,score:group.length};
  }
 }
 for(const [material,side] of materials)material.side=side;
 mount.rotation.y=best?.angle??base;
 return best?.center??null;
}
function cachedHingeSlot(asset,mount,thickness,autoOrient){
 let settings=hingeSlotCache.get(asset);
 if(!settings){settings=new Map();hingeSlotCache.set(asset,settings);}
 const key=[thickness,mount.scale.x,mount.rotation.y,mount.rotation.z,autoOrient].join('/');
 if(!settings.has(key)){
  const center=findHingeSlot(mount,thickness,autoOrient);
  settings.set(key,{center,angle:mount.rotation.y});
 }
 const {center,angle}=settings.get(key);
 mount.rotation.y=angle;
 return center;
}
function gasketHingeSlot(mount,thickness){
 const Three=T(),pads=[];
 const axisNames=['x','y','z'];
 mount.updateMatrixWorld(true);
 mount.traverse(node=>{
  if(!node.isMesh||!/tesnenie|gasket|guarnizione/i.test(node.name))return;
  const box=new Three.Box3().setFromObject(node);
  pads.push({box,size:box.getSize(new Three.Vector3()),center:box.getCenter(new Three.Vector3())});
 });
 if(pads.length!==2)return null;
 const [a,b]=pads;
 const normal=axisNames.reduce((best,axis)=>a.size[axis]<a.size[best]?axis:best);
 const tangents=axisNames.filter(axis=>axis!==normal);
 if(a.size[normal]>5||b.size[normal]>5||tangents.some(axis=>
  Math.abs(a.center[axis]-b.center[axis])>1||Math.abs(a.size[axis]-b.size[axis])>2))return null;
 const vertical=tangents.reduce((best,axis)=>a.size[axis]>a.size[best]?axis:best);
 const inward=tangents.find(axis=>axis!==vertical);
 const [rear,front]=a.center[normal]<b.center[normal]?[a,b]:[b,a];
 const gap=front.box.min[normal]-rear.box.max[normal];
 if(gap<=0)return null;
 const midpoint=a.center.clone().lerp(b.center,.5);
 midpoint[normal]=(front.box.min[normal]+rear.box.max[normal])/2;
 const assembly=new Three.Box3().setFromObject(mount).getCenter(new Three.Vector3());
 const x=new Three.Vector3(),y=new Three.Vector3();
 x[inward]=midpoint[inward]>=assembly[inward]?1:-1;
 y[vertical]=1;
 const z=new Three.Vector3().crossVectors(x,y);
 const rotation=new Three.Matrix4().makeBasis(x,y,z).transpose();
 mount.quaternion.setFromRotationMatrix(rotation);
 return {center:midpoint.applyMatrix4(rotation),fits:Math.abs(gap-thickness)<=.5};
}
function gs304Mount(mount,fitting){
 const Three=T();
 let wallPlate;
 const names=[];
 mount.traverse(node=>{
  if(!node.isMesh)return;
  names.push(node.name);
  if(/GS[-_]304[-_]D[-_]B[-_]990[-_]1[-_]S[-_]B[ _-]+P2$/i.test(node.name))wallPlate=node;
 });
 if(!wallPlate||names.length!==8||!['left','right'].includes(fitting.mountEdge))return null;
 mount.updateMatrixWorld(true);
 const glassStart=new Three.Vector3(0,-5,0).applyMatrix4(mount.matrixWorld);
 return {wallPlate,glassStart};
}
function finishGS304(model){
 const Three=T();
 model.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const name=String(mesh.name||mesh.parent?.name||'').replace(/_\d+$/,'');
  const plate=/GS[-_ ]304.*P[123]$/i.test(name),screw=/DIN/i.test(name);
  const gasket=/tesnenie/i.test(name),insert=/plast/i.test(name);
  if(!plate&&!screw&&!gasket&&!insert)return;
  if((Array.isArray(mesh.material)?mesh.material:[mesh.material]).some(m=>m?.userData?.vsManualFinish))return;
  for(const original of Array.isArray(mesh.material)?mesh.material:[mesh.material])original.dispose();
  if(plate){
   mesh.material=hardwareMaterial(Three,{metalFinish:'satin'});
   mesh.material.roughness=.28;
   mesh.material.envMapIntensity=.9;
  }else if(screw)mesh.material=new Three.MeshStandardMaterial({color:0x74787b,metalness:.91,roughness:.26,envMapIntensity:.85});
  else mesh.material=new Three.MeshStandardMaterial({color:gasket?0x263e49:0x242728,metalness:0,roughness:.82,envMapIntensity:.45});
  // These finish swatches are authored in display sRGB; Three r128 shades in
  // linear space. Convert just the calibrated preset, not user-authored GLB materials.
  mesh.material.color.convertSRGBToLinear();
  mesh.userData.calibratedHardware=true;
 });
}
function stationaryPartAtRest(node,root){
 root.updateWorldMatrix(true,true);
 return {node,matrix:node.matrixWorld.clone()};
}
function updateStationaryHardware(mesh){
 const fixed=mesh.userData.fixedHingePart;
 if(!fixed)return;
 fixed.node.parent.updateWorldMatrix(true,false);
 fixed.node.parent.matrixWorld.clone().invert().multiply(fixed.matrix).
  decompose(fixed.node.position,fixed.node.quaternion,fixed.node.scale);
}
function calibratedDoorPivot(panel,parts,defaultPivot){
 const Three=T(),axes=[];
 for(const part of parts){
  const pivot=renderMeshes.get(part.id)?.userData.hingeAxis;
  if(pivot)axes.push(pivot);
 }
 if(!axes.length)return defaultPivot;
 const axis=new Three.Vector3(0,1,0).applyEuler(new Three.Euler(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(panel[key])))));
 const origin=axes[0];
 // A rigid leaf must have one common axis. Do not combine hinges installed on distinct axes.
 if(axes.some(point=>point.clone().sub(origin).cross(axis).length()>1))return defaultPivot;
 return origin.clone();
}
function retireTechnicalGLB(key){
 const pending=techGLBCache.get(key);if(!pending)return;
 techGLBCache.delete(key);
 // Existing clones retain shared texture maps until the synchronous scene
 // rebuild/disposal finishes. Late parses are discarded without being mounted.
 pending.then(source=>disposeStudioResources([source],true),()=>{});
}
function pruneTechnicalGLB(activeKeys){
 for(const key of techGLBCache.keys())if(!activeKeys.has(key))retireTechnicalGLB(key);
}
function cachedTechnicalGLB(key){
 if(!techGLBCache.has(key)){
 const pending=(async()=>{
  const r=await fetch('/api/technical-accessories/'+encodeURIComponent(key)+'/files/glb',{credentials:'same-origin',cache:'no-cache'});
  if(!r.ok)throw Error('GLB HTTP '+r.status);
  const bytes=await r.arrayBuffer();
  return await new Promise((resolve,reject)=>new THREE.GLTFLoader().parse(bytes,'',v=>{
   v.scene.userData.vsMountCalibration=v.asset?.extras?.vsMountCalibration;
   v.scene.userData.vsSharedHingeCalibration=v.asset?.extras?.vsSharedHingeCalibration;
   resolve(v.scene);
  },reject));
 })();
 techGLBCache.set(key,pending);
 // An obsolete request must never evict a newer request for the same key.
 pending.catch(()=>{if(techGLBCache.get(key)===pending)techGLBCache.delete(key)});
 }
 return techGLBCache.get(key);
}
async function loadTechnicalGLB(o,placeholder){
 if(!window.THREE?.GLTFLoader||!V?.studio||!(o.technicalId||o.stairLibraryItem))return;
 const key=o.technicalId||o.stairLibraryItem;
 try{
  placeholder.userData.assetStatus='loading';
  const pendingAsset=cachedTechnicalGLB(key);const obj=await pendingAsset;if(techGLBCache.get(key)!==pendingAsset||!obj||!placeholder.parent||!V?.studio)return;
  const child=obj.clone(true);
  const mount=new THREE.Group();
  mount.add(child);
  mount.rotation.set(0,THREE.MathUtils.degToRad(N(o.mountYaw)),THREE.MathUtils.degToRad(N(o.mountSpin)));
  mount.scale.setScalar(N(o.mountScale,100)/100);
  const raw=obj.userData.vsMountCalibration;
  const manual=raw?.version===1&&Array.isArray(raw.anchor)&&raw.anchor.length===3&&raw.anchor.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000)&&Array.isArray(raw.rotation)&&raw.rotation.length===3&&raw.rotation.every(n=>Number.isFinite(n)&&Math.abs(n)<=360)&&['front','center','back'].includes(raw.plane)?raw:null;
  if(manual){
   const calibration=new THREE.Quaternion().setFromEuler(new THREE.Euler(...manual.rotation.map(n=>THREE.MathUtils.degToRad(n)),'XYZ'));
   mount.quaternion.multiply(calibration);
  }

  child.traverse(mesh=>{
   if(!mesh.isMesh)return;
   mesh.geometry=mesh.geometry.clone();
   mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>m.clone()):mesh.material.clone();
   mesh.userData.sharedStudioMaps=true;
   mesh.castShadow=true;
   mesh.receiveShadow=true;
  });
  const owner=glassPanels().find(panel=>panel.id===o.attachTo);
  const hinge=o.accessoryType==='cerniera'&&owner;
  const autoOrient=!Object.hasOwn(o,'mountYaw')&&!Object.hasOwn(o,'mountSpin');
  const gasket=hinge&&autoOrient&&!manual?gasketHingeSlot(mount,owner.d):null;
  const slot=hinge&&!gasket&&!manual?cachedHingeSlot(obj,mount,owner.d,autoOrient):null;
  const box=new THREE.Box3().setFromObject(mount);
  const edgeMounted=['left','right','top','bottom'].includes(o.mountEdge);
  const center=manual?mount.localToWorld(new THREE.Vector3(...manual.anchor)):gasket?.center||slot||(edgeMounted?hardwareContact(mount,box):box.getCenter(new THREE.Vector3()));
  const calibrated=gasket?.fits?gs304Mount(mount,o):null;
  const depth=manual?-center.z-(manual.plane==='center'?N(owner?.d)/2:manual.plane==='back'?N(owner?.d):0):hinge?-center.z-owner.d/2:-box.min.z;
  mount.position.set(-center.x,-center.y,depth);
  if(hinge)placeholder.userData.hingeFit=manual?'manual':slot||gasket?.fits?'glb':'glb-review';
  finishGS304(child);
  const oriented=orientHardware(THREE,o.mountEdge,mount);
  let [dx,dy]=manual?[0,0]:glassContactOffset(o);
  if(calibrated){
   const sign=o.mountEdge==='left'?1:-1;
   const edge=o.mountEdge==='left'?0:owner.w;
   dx=edge-o.localX-sign*(calibrated.glassStart.x-center.x);
  }
  oriented.position.set(dx+N(o.mountX),dy+N(o.mountY),N(o.mountZ));
  disposeStudioResources([placeholder]);
  placeholder.clear();placeholder.add(oriented);placeholder.userData.assetStatus='original';
  placeholder.traverse(n=>{if(n.isMesh)n.userData.studioId=o.id});
  if(calibrated&&doorOpening(owner)?.type==='swing'){
   placeholder.position.set(N(o.x),N(o.y),N(o.z));
   placeholder.rotation.set(...['rx','ry','rz'].map(key=>THREE.MathUtils.degToRad(N(o[key]))));
   placeholder.userData.fixedHingePart=stationaryPartAtRest(calibrated.wallPlate,placeholder);
   placeholder.userData.hingeAxis=mount.localToWorld(new THREE.Vector3(0,-22.75,0));
   placeholder.userData.hingeFit='gs304';
  }
  updateSlideLimits();highlight();if(U.selected===o.id)renderProps();
 }catch(e){if(!placeholder.parent||!V?.studio)return;placeholder.userData.assetStatus='fallback';console.warn('GLB accessorio non disponibile:',e);if(U.selected===o.id)renderProps()}
}
function disposeStudioResources(roots,source=false){
 const geometries=new Set(),materials=new Set(),textures=new Set(),borrowed=new Set();
 const textureKeys=['map','alphaMap','aoMap','bumpMap','displacementMap','emissiveMap','envMap','lightMap','metalnessMap','normalMap','roughnessMap','specularMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','sheenColorMap','sheenRoughnessMap','transmissionMap','thicknessMap'];
 for(const root of roots)root?.traverse(node=>{
  if(node.geometry)geometries.add(node.geometry);
  for(const material of Array.isArray(node.material)?node.material:[node.material]){
   if(!material)continue;materials.add(material);
   for(const key of textureKeys){
    const texture=material[key];if(!texture?.isTexture)continue;
    if(!source&&(node.userData?.sharedStudioMaps||key==='envMap'))borrowed.add(texture);else textures.add(texture);
   }
  }
 });
 if(typeof brushedRoughness!=='undefined'&&brushedRoughness)borrowed.add(brushedRoughness);
 for(const texture of materialCache.values())borrowed.add(texture);
 for(const maps of porcelainMaterials.values()){borrowed.add(maps.map);borrowed.add(maps.bump)}
 for(const geometry of geometries)geometry.dispose();
 for(const material of materials)material.dispose();
 for(const texture of textures)if(!borrowed.has(texture))texture.dispose();
}
function disposeModel(group){
 const children=[...group.children];for(const child of children)group.remove(child);
 disposeStudioResources(children);
 renderMeshes.clear();
}
function showerTrackOffset(panel){
 const {category,template}=model().studio;
 if(category!=='doccia'||!['D02','D04'].includes(template)||panel.interiorTrack||!panel.name?.startsWith('Anta'))return 0;
 const fixed=glassPanels().find(o=>o.name==='Lato fisso');
 return fixed?fixed.z-panel.z-(fixed.d+panel.d)/2-6:0;
}
function closedTrackOffset(object){
 const panel=object.kind==='glass'?object:model().objects.find(o=>o.id===object.attachTo)||
  (object.kind==='accessory'&&object.name==='Maniglia'?glassPanels().find(o=>o.name?.startsWith('Anta')&&Math.abs(o.x-object.x)<o.w/2):null);
 return panel?showerTrackOffset(panel):0;
}
const slideLimits=new Map(),hingePlates=new Map();
function legacyHandle(o,panel){
 return ['D02','D03','D04','D05'].includes(model().studio.template)&&o.kind==='accessory'&&o.name==='Maniglia'&&!o.attachTo&&Math.abs(o.x-panel.x)<panel.w/2;
}
function standardDoorHandleOwner(o){
 if(o.accessoryType!=='maniglia'||o.technicalSpec||!['doccia','porta','vetrina'].includes(model().studio.category))return null;
 return glassPanels().find(panel=>panel.id===o.attachTo||legacyHandle(o,panel));
}
function seatDoorHandle(o){
 const owner=standardDoorHandleOwner(o);
 if(!owner)return;
 const [x,y]=panelVector(owner,o.x-owner.x,o.y-owner.y,o.z-owner.z,true);
 const maxX=Math.max(0,owner.w/2-13),maxY=Math.max(0,owner.h/2-Math.max(130,o.h||220)/2);
 const [px,py,pz]=panelVector(owner,Math.max(-maxX,Math.min(maxX,x)),Math.max(-maxY,Math.min(maxY,y)),0);
 o.x=mm(owner.x+px);o.y=mm(owner.y+py);o.z=mm(owner.z+pz);
 o.rx=N(owner.rx);o.ry=N(owner.ry);o.rz=N(owner.rz);
}
function seatStandardFastener(o){
 if(o.technicalSpec||!['borchia','morsetto'].includes(o.accessoryType))return;
 const glass=glassPanels().find(panel=>panel.id===o.attachTo);
 if(!glass)return;
 const [x,y]=panelVector(glass,o.x-glass.x,o.y-glass.y,o.z-glass.z,true);
 const depth=o.accessoryType==='borchia'?glass.d/2+.8:0;
 const [dx,dy,dz]=panelVector(glass,x,y,depth);
 o.x=mm(glass.x+dx);o.y=mm(glass.y+dy);o.z=mm(glass.z+dz);
 o.rx=N(glass.rx);o.ry=N(glass.ry);o.rz=N(glass.rz);
}
function doorParts(panel){
 return model().objects.filter(o=>o.id===panel.id||o.attachTo===panel.id||legacyHandle(o,panel));
}
function slideDirection(panel,opening){
 return !panel.openingType&&['D02','D04'].includes(model().studio.template)?-1:opening.side;
}
function doorBounds(object,frame){
 const root=renderMeshes.get(object.id);
 if(!root)return [];
 const Three=T(),boxes=[];
 root.updateWorldMatrix(true,true);
 const inverseRoot=root.matrixWorld.clone().invert();
 const pose=new Three.Matrix4().compose(
  new Three.Vector3(object.x,object.y,object.z+closedTrackOffset(object)),
  new Three.Quaternion().setFromEuler(new Three.Euler(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(object[key]))))),
  root.scale
 );
 const local=frame.clone().multiply(pose).multiply(inverseRoot);
 root.traverse(mesh=>{
  if(!mesh.isMesh)return;
  mesh.geometry.computeBoundingBox();
  boxes.push(mesh.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(mesh.matrixWorld)));
 });
 return boxes;
}
function curveTravel(panel,opening){
 const curve=panel.curve;
 let limit=curve.end-curve.start-1;
 const clearanceAngle=3/curve.radius*180/Math.PI;
 const bounds=doorParts(panel).filter(o=>o.id!==panel.id).flatMap(o=>doorBounds(o,new (T().Matrix4)()));
 for(const fixed of glassPanels()){
  const arc=fixed.curve;
  if(!arc||arc.x!==curve.x||arc.z!==curve.z||doorOpening(fixed))continue;
  const inner=arc.radius-fixed.d/2,outer=arc.radius+fixed.d/2;
  for(const box of bounds){
   if(box.min.y>=fixed.y+fixed.h/2||box.max.y<=fixed.y-fixed.h/2)continue;
   const x0=box.min.x-arc.x,x1=box.max.x-arc.x,z0=box.min.z-arc.z,z1=box.max.z-arc.z;
   const near=Math.hypot(Math.max(0,x0,-x1),Math.max(0,z0,-z1));
   const far=Math.hypot(Math.max(Math.abs(x0),Math.abs(x1)),Math.max(Math.abs(z0),Math.abs(z1)));
   if(near>=outer||far<=inner)continue;
   const angles=[x0,x1].flatMap(x=>[z0,z1].map(z=>Math.atan2(z,x)*180/Math.PI));
   const gap=opening.side>0?arc.start-Math.max(...angles):Math.min(...angles)-arc.end;
   if(gap>=0)limit=Math.min(limit,Math.max(0,gap-clearanceAngle));
  }
 }
 return limit;
}
// Conservative swept bounding-box test for upright parametric swing leaves.
const swingLimits=new Map();
function swingClearance(moving,blockers,pivot,side,maxAngle=Math.PI*.43){
 const intersects=(a,b)=>['x','y','z'].every(k=>Math.min(a.max[k],b.max[k])-Math.max(a.min[k],b.min[k])>.5);
 const rotated=(box,angle)=>{
  const cs=Math.cos(angle),sn=Math.sin(angle),xs=[],zs=[];
  for(const x of [box.min.x,box.max.x])for(const z of [box.min.z,box.max.z]){
   const dx=x-pivot.x,dz=z-pivot.z;xs.push(pivot.x+dx*cs+dz*sn);zs.push(pivot.z-dx*sn+dz*cs);
  }
  return {min:{x:Math.min(...xs),y:box.min.y,z:Math.min(...zs)},max:{x:Math.max(...xs),y:box.max.y,z:Math.max(...zs)}};
 };
 // Existing contacts are reported separately; they cannot establish a safe sweep.
 if(moving.some(a=>blockers.some(b=>intersects(a,b))))return {angle:0,initial:true};
 const radius=Math.max(1,...moving.flatMap(b=>[b.min.x,b.max.x].flatMap(x=>[b.min.z,b.max.z].map(z=>Math.hypot(x-pivot.x,z-pivot.z)))));
 const steps=Math.max(80,Math.min(2000,Math.ceil(radius*maxAngle/2)));
 const collides=t=>moving.some(a=>blockers.some(b=>intersects(rotated(a,side*t),b)));
 let last=0;
 for(let i=1;i<=steps;i++){const t=maxAngle*i/steps;if(collides(t)){let lo=last,hi=t;for(let j=0;j<12;j++){const mid=(lo+hi)/2;if(collides(mid))hi=mid;else lo=mid}return {angle:Math.max(0,lo-2/radius),initial:false}}last=t}
 return {angle:maxAngle,initial:false};
}
function updateSwingLimits(){
 swingLimits.clear();const Three=T(),objects=model().objects;
 for(const panel of glassPanels()){
  const opening=doorOpening(panel);
  if(opening?.type!=='swing'||!(panel.doorBinding||panel.showerBinding||panel.storefrontBinding)||Math.abs(N(panel.rx))>.01||Math.abs(N(panel.rz))>.01)continue;
  const frame=new Three.Matrix4(),parts=doorParts(panel);
  const pivot=calibratedDoorPivot(panel,parts,hingePlates.has(panel.id)?doorHingePivot(panel,opening.side):new Three.Vector3(panel.x,panel.y,panel.z).add(new Three.Vector3(...panelVector(panel,opening.side*panel.w/2,0,0))));
  // Hinges have stationary mating surfaces; do not treat their entire mesh as a moving obstacle.
  const moving=parts.filter(o=>o.accessoryType!=='cerniera').flatMap(o=>doorBounds(o,frame));
  const blockers=objects.filter(o=>!parts.includes(o)&&['wall','glass','mirror','profile','accessory'].includes(o.kind)).flatMap(o=>doorBounds(o,frame));
  if(moving.length)swingLimits.set(panel.id,swingClearance(moving,blockers,pivot,opening.side));
 }
}
function updateSlideLimits(){
 slideLimits.clear();
 const Three=T(),objects=model().objects;
 for(const panel of glassPanels()){
  const opening=doorOpening(panel);
  if(opening?.type==='curve'){slideLimits.set(panel.id,curveTravel(panel,opening));continue;}
  if(opening?.type!=='slide')continue;
  const direction=slideDirection(panel,opening),clearance=3;
  let limit=panel.slideTravel??panel.w*.92;
  const frame=new Three.Matrix4().makeRotationFromEuler(new Three.Euler(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(panel[key])))));
  frame.setPosition(panel.x,panel.y,panel.z+closedTrackOffset(panel)).invert();
  const parts=doorParts(panel);
  const moving=parts.flatMap(o=>doorBounds(o,frame));
  const blockers=objects.filter(o=>!parts.includes(o)&&['wall','glass','mirror','profile','accessory'].includes(o.kind)).flatMap(o=>doorBounds(o,frame));
  for(const part of moving)for(const fixed of blockers){
   if(part.min.y>=fixed.max.y||part.max.y<=fixed.min.y||part.min.z>=fixed.max.z||part.max.z<=fixed.min.z)continue;
   const gap=direction>0?fixed.min.x-part.max.x:part.min.x-fixed.max.x;
   if(gap>=-.1)limit=Math.min(limit,Math.max(0,gap-clearance));
  }
  slideLimits.set(panel.id,limit);
 }
}
function doorHingePivot(panel,side){
 const [x,y,z]=panelVector(panel,side*panel.w/2,0,panel.d/2+5);
 return new (T().Vector3)(panel.x+x,panel.y+y,panel.z+z);
}
function addDoorHinges(panel,side,group){
 const Three=T(),plates=[];
 const finish=new Three.MeshStandardMaterial({color:0x68777b,metalness:.88,roughness:.25});
 const o=doorHingePivot(panel,side);
 const returnGlass=glassPanels().some(other=>{
  if(other.id===panel.id||other.curve)return false;
  const perpendicular=Math.abs(Math.sin((N(other.ry)-N(panel.ry))*Math.PI/180))>.95;
  if(!perpendicular)return false;
  const [x,,z]=panelVector(other,o.x-other.x,0,o.z-other.z,true);
  return Math.abs(z)<25&&Math.abs(x)<other.w/2+28;
 });
 for(const y of [-panel.h*.34,panel.h*.34]){
  const hinge=new Three.Group();
  const [dx,dy,dz]=panelVector(panel,0,y,0);
  hinge.position.set(o.x+dx,o.y+dy,o.z+dz);
  hinge.rotation.set(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(panel[key]))));
  const box=(w,h,d,x,z)=>{
   const part=new Three.Mesh(new Three.BoxGeometry(w,h,d),finish);
   part.position.set(x,0,z);part.castShadow=true;hinge.add(part);return part;
  };
  const fixed=returnGlass?box(31,52,8,side*6,-17):box(25,52,10,side*17,-3);
  if(returnGlass)fixed.rotation.y=Math.PI/2;
  const mobile=box(31,52,8,-side*20,-3);
  const pin=new Three.Mesh(new Three.CylinderGeometry(6,6,60,20),finish);
  hinge.add(pin);
  plates.push({hinge,mobile,x:mobile.position.x,z:mobile.position.z});
  group.add(hinge);
 }
 hingePlates.set(panel.id,plates);
}
function sharedHingeReference(o){
 const Three=T(),a=model().objects.find(p=>p.id===o.attachTo),b=model().objects.find(p=>p.id===o.sharedMount?.panelId);
 if(!a||!b)return createMesh(o);
 const group=new Three.Group();group.position.set(o.x,o.y,o.z);group.userData.studioId=o.id;group.userData.hingeFit='shared-reference';group.userData.assetStatus='shared-reference';
 const metal=hardwareMaterial(Three,o);
 const add=(geometry,point,angle=0)=>{
  const mesh=new Three.Mesh(geometry,metal);mesh.position.set(point[0]-o.x,point[1]-o.y,point[2]-o.z);mesh.rotation.y=angle*Math.PI/180;mesh.userData.studioId=o.id;mesh.userData.hardwareFinish=true;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
 };
 const mounts=[[a,o],[b,o.sharedMount]],height=Math.max(30,Math.min(100,N(o.h,65))),width=32,plate=5,centers=[];
 for(const [panel,mount] of mounts){
  const edge=mount.mountEdge,sign=edge==='left'?1:-1,anchor=sharedEdgePoint(panel,edge,mount.localY);
  centers.push(anchor);
  for(const face of [-1,1]){
   const [x,y,z]=panelVector(panel,sign*width/2,0,face*(panel.d/2+plate/2));
   const pad=add(roundedSection(Three,width,height,plate,2),[anchor[0]+x,anchor[1]+y,anchor[2]+z],N(panel.ry));
   pad.userData.sharedPanel=panel.id;pad.userData.closedPosition=pad.position.clone();pad.userData.closedYaw=pad.rotation.y;
  }
 }
 const midpoint=centers[0].map((v,i)=>(v+centers[1][i])/2);
 for(const panel of [a,b]){const anchor=sharedSwingConfig(panel);if(anchor){const plan=sharedSwingPlan(panel,anchor.sharedMotion);if(plan.ok&&plan.hinges.includes(o)){midpoint[0]=plan.pivot.x;midpoint[2]=plan.pivot.z}}}
 add(new Three.CylinderGeometry(5,5,height,24),midpoint);
 return group;
}
function sharedInstallation(o,objects=model().objects){
 const a=objects.find(p=>p.id===o.attachTo),b=objects.find(p=>p.id===o.sharedMount?.panelId);
 if(!sharedPanelEligible(a)||!sharedPanelEligible(b))throw Error('Lastre del giunto non disponibili');
 const side=(panel,mount)=>{
  const d=panelVector(panel,mount.localX-panel.w/2,mount.localY-panel.h/2,0);
  return {id:panel.id,datum:[panel.x+d[0],panel.y+d[1],panel.z+d[2]],edge:mount.mountEdge,yaw:N(panel.ry),thickness:panel.d};
 };
 let pivot=null;
 for(const panel of [a,b]){
  const anchor=sharedSwingConfig(panel,objects);if(!anchor)continue;
  const plan=sharedSwingPlan(panel,anchor.sharedMotion,objects);if(!plan.ok)throw Error(plan.error);
  if(plan.hinges.includes(o))pivot=plan.pivot;
 }
 return {id:o.id,a:side(a,o),b:side(b,o.sharedMount),pivot};
}
async function loadSharedTechnicalGLB(o,placeholder){
 if(!window.THREE?.GLTFLoader||!window.VSSharedHinge||!V?.studio||!o.technicalId||o.standardAccessory||String(o.technicalId).startsWith('standard:'))return;
 const key=o.technicalId;let pending;
 try{
  placeholder.userData.assetStatus='shared-loading';
  pending=cachedTechnicalGLB(key);const source=await pending;
  if(techGLBCache.get(key)!==pending||!placeholder.parent||!V?.studio)return;
  const raw=source.userData.vsSharedHingeCalibration;
  if(!raw)throw Error('GLB senza calibrazione condivisa: assegna datum e componenti A/B nella libreria tecnica');
  const installation=sharedInstallation(o);
  const result=window.VSSharedHinge.build(T(),source,raw,installation,placeholder.position.toArray());
  // Only swap the reference after every check succeeds; the project itself is untouched.
  disposeStudioResources([placeholder]);
  placeholder.clear();placeholder.add(...result.group.children);
  placeholder.userData.assetStatus='shared-original';placeholder.userData.hingeFit='shared-original';
  placeholder.userData.sharedVerification=result.verification;placeholder.userData.sharedAxis=result.axis;placeholder.userData.sharedCollisionReviewed=result.collisionReviewed;placeholder.userData.sharedContacts=result.contacts;delete placeholder.userData.sharedReason;
  highlight();if(U.selected===o.id)renderProps();
 }catch(e){
  if(!placeholder.parent||!V?.studio)return;
  // Keep the correct schematic instead of showing an uncalibrated original in the wrong position.
  placeholder.userData.assetStatus='shared-review';placeholder.userData.sharedReason=e.message;
  if(U.selected===o.id)renderProps();
 }
}
function drawScene(){
 clearSharedCollisionReport();
 if(!V?.studio)return;
 if(V.contextLost){V.sceneRebuildPending=true;return;}
 V.sceneRebuildPending=false;
 // Rebuilt shared references start in the closed pose.
 for(const [id,state] of doorPreviews)if(state.shared)doorPreviews.delete(id);
 applyStudioLighting();
 const group=V.group;
 disposeModel(group);
 hingePlates.clear();
 const objects=model().objects;
 return withPanelMountIndex(objects,()=>{
 pruneTechnicalGLB(new Set(objects.map(o=>o.technicalId||o.stairLibraryItem).filter(Boolean)));
 for(const o of objects){
  if(o.technicalSpec)linkedAccessoryPosition(o);
  if(o.accessoryType==='maniglia'&&!o.technicalSpec)seatDoorHandle(o);
  if(o.kind==='accessory')seatStandardFastener(o);
  let mesh;
  if(V.bathroom?.visible&&o.kind==='wall'&&['Parete sinistra','Parete destra'].includes(o.name)&&!N(o.rx)&&!N(o.rz)){
   // Continue the wall to the room floor while keeping its mounting datum.
   const drop=Math.max(0,N(o.y)-N(o.h)/2-V.bathroom.position.y);
   mesh=createMesh({...o,h:N(o.h)+drop});
   mesh.geometry.translate(0,-drop/2,0);
  }else mesh=o.sharedMount?sharedHingeReference(o):createMesh(o);
  mesh.position.z+=closedTrackOffset(o);
  group.add(mesh);renderMeshes.set(o.id,mesh);
  if(o.sharedMount)loadSharedTechnicalGLB(o,mesh);
  else if((o.technicalId&&!o.standardAccessory&&!String(o.technicalId).startsWith('standard:'))||o.stairLibraryItem)loadTechnicalGLB(o,mesh);
 }
 if(['doccia','porta','vetrina'].includes(model().studio.category)){
  for(const panel of glassPanels()){
   const opening=doorOpening(panel);
   if(['swing','fold'].includes(opening?.type)&&!objects.some(o=>o.attachTo===panel.id&&o.accessoryType==='cerniera'))
    addDoorHinges(panel,opening.side,group);
  }
 }
 updateSlideLimits();updateSwingLimits();
 highlight();
 });
}
function doorOpening(panel){
 if(panel.kind!=='glass')return null;
 if(panel.openingType==='fixed')return null;
 if(['swing','slide','fold','curve'].includes(panel.openingType))return {type:panel.openingType,side:panel.openingSide===1?1:-1};
 const {category,template}=model().studio;
 const door=panel.name?.startsWith('Anta');
 if(!door)return null;
 if(category==='doccia'&&['D02','D03','D04','D05'].includes(template))
  return {type:['D02','D04'].includes(template)?'slide':'swing',side:panel.openingSide??1};
 if(category==='porta'&&['O01','O02','O03','O04'].includes(template))
  return {type:['O03','O04'].includes(template)?'slide':'swing',side:panel.openingSide??(['O02','O04'].includes(template)&&panel.x>0?1:-1)};
 return null;
}
function toggleSharedGroup(){
 requestStudioRender();
 const current=[...doorPreviews.values()].filter(state=>state.group);
 if(current.length){
  const target=current.some(state=>state.target)?0:1;
  for(const state of current)state.target=target;
  renderProps();return;
 }
 if([...doorPreviews.values()].some(state=>state.value>0||state.target))return toast('Chiudi la simulazione singola prima di aprire il gruppo');
 clearSharedCollisionReport();renderProps();
 const group=sharedGroupPlans();if(!group.ok)return toast(group.error);
 const checked=new Set();
 for(const {panel,plan} of group.entries)for(const pane of [panel,plan.fixed]){
  if(checked.has(pane.id))continue;checked.add(pane.id);
  const issue=panelDeliveryIssue(pane);if(issue)return toast(pane.name+' · '+issue);
 }
 const limit=sharedGroupLimit(group.entries,model().objects,sharedRenderedBounds);
 if(limit.pending)return toast('Attendi il caricamento del modello 3D: '+limit.blocker);
 if(limit.unsupported)return toast('Simulazione bloccata: '+limit.blocker);
 showSharedCollisionReport(limit,group.entries.map(e=>e.panel.id));renderProps();
 if(limit.fraction<.0001)return toast('Apertura simultanea bloccata: '+(limit.moving||'anta')+' / '+(limit.blocker||'possibile interferenza'));
 if(limit.fraction<1)toast('Gruppo limitato al '+Math.floor(limit.fraction*100)+'%: '+limit.moving+' / '+limit.blocker);
 else if(limit.matingHingesExcluded||limit.internalUnreviewed?.length||limit.approximate.length)toast('Simulazione parziale: verifica contatti e ingombri non controllati nel riepilogo');
 for(const {panel,plan} of group.entries)doorPreviews.set(panel.id,{value:0,target:1,shared:true,group:true,plan,limit:{...limit,angle:limit.fraction*plan.config.maxAngle*Math.PI/180}});
 renderProps();
}
function requestStudioRender(){if(typeof V!=='undefined'&&V?.studio)V.frameScheduler?.invalidate()}
// A rigid preview is safe only for independent objects in free design.
function studioDragPreview(o,objects,category,mesh){
 if(category!=='libero'||!o||!['glass','mirror','profile'].includes(o.kind)||!mesh?.position||typeof mesh.position.set!=='function')return null;
 if(o.attachTo||o.sharedMount||o.technicalSpec||o.technicalId||o.stairLibraryItem||o.curve||o.trayRadius||o.foldRoot||o.foldPartner||o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding||o.stairGenerated||o.openingType&&o.openingType!=='fixed')return null;
 if(objects.some(p=>p.attachTo===o.id||p.sharedMount?.panelId===o.id||p.foldRoot===o.id||p.foldPartner===o.id))return null;
 const {x,y,z}=mesh.position;
 return [x,y,z,o.x,o.y,o.z].every(Number.isFinite)?{mesh,origin:{x,y,z}}:null;
}
function applyStudioDragPreview(preview,o,start,currentMesh){
 if(!preview||preview.mesh!==currentMesh||!o||!start)return false;
 const position=['x','y','z'].map(axis=>preview.origin[axis]+o[axis]-start[axis]);
 if(!position.every(Number.isFinite))return false;
 currentMesh.position.set(...position);return true;
}
// The free panel drag must use the same atomic positioning transaction as
// the numeric and 2D editors. Its preview never mutates the saved assembly.
function prepareLinkedPanelDrag(o,objects,category,meshes){
 if(!o||!['glass','mirror'].includes(o.kind))return null;
 if(!o.attachTo&&!objects.some(p=>p.attachTo===o.id||p.sharedMount?.panelId===o.id))return null;
 const fail=error=>({error});
 if(category!=='libero'||o.attachTo)return fail('Usa Assembla sul pannello di riferimento per spostare gli elementi collegati');
 const integrity=projectAssemblyIssue(objects);if(integrity)return fail(integrity);
 const tree=attachmentTree(objects,o.id);if(tree.error)return fail(tree.error);
 const members=[o,...tree.descendants];
 if(members.some(p=>!assemblyValidPose(p)||p.sharedMount||p.stairBinding||p.stairAuto||p.balustradeBinding||p.storefrontBinding||p.showerBinding||p.doorBinding||p.curve||p.foldRoot||p.foldPartner||p.openingType==='fold'||p.openingType==='curve')||objects.some(p=>p.sharedMount&&tree.ids.has(p.sharedMount.panelId)))return fail('Assemblaggio vincolato o non valido: usa il comando Assembla');
 const start={x:o.x,y:o.y,z:o.z,rx:N(o.rx),ry:N(o.ry),rz:N(o.rz)};
 const entries=members.map(part=>{
  const mesh=meshes.get(part.id),position=mesh?.position;
  return {id:part.id,mesh,origin:position&&{x:position.x,y:position.y,z:position.z}};
 });
 return {id:o.id,start,ids:tree.ids,entries,objects,members};
}
function previewLinkedPanelDrag(plan,position,meshes){
 if(!plan||plan.error||!assemblyValidPose({...plan.start,...position},true))return false;
 const delta=['x','y','z'].map(k=>position[k]-plan.start[k]);
 if(!delta.every(Number.isFinite)||plan.entries.some(e=>!e.origin||e.mesh!==meshes.get(e.id)||typeof e.mesh?.position?.set!=='function'||![e.origin.x,e.origin.y,e.origin.z].every(Number.isFinite)))return false;
 for(const {mesh,origin} of plan.entries)mesh.position.set(origin.x+delta[0],origin.y+delta[1],origin.z+delta[2]);
 return true;
}
function commitLinkedPanelDrag(plan,position,objects,snap){
 if(!plan||plan.error)return {ok:false,error:plan?.error||'Assemblaggio non disponibile'};
 const panel=objects.find(o=>o.id===plan.id);
 if(!panel||objects!==plan.objects||plan.members.some(part=>!objects.includes(part)))return {ok:false,error:'Assemblaggio cambiato durante il trascinamento'};
 if(!assemblyValidPose({...plan.start,...position},true))return {ok:false,error:'Posizione non valida'};
 // Snapping is calculated on a candidate only, excluding its own hardware.
 const target={...panel,...position};
 snap(target,plan.ids);
 return assemblyTransform(plan.id,{...plan.start,x:target.x,y:target.y,z:target.z});
}
function toggleDoor(id){
 requestStudioRender();
 let panel=model().objects.find(o=>o.id===id);
 if(panel?.foldRoot)panel=model().objects.find(o=>o.id===panel.foldRoot);
 if(!panel)return;
 id=panel.id;
 const anchor=sharedSwingConfig(panel);
 if(anchor){
  const preview=doorPreviews.get(id);
  if(preview?.group)return toggleSharedGroup();
  if(preview?.target){preview.target=0;renderProps();return}
  if(preview?.shared&&preview.value>0){preview.target=1;renderProps();return}
  if([...doorPreviews].some(([other,state])=>other!==id&&(state.value>0||state.target)))return toast('Chiudi l’altra anta prima di verificare questa apertura');
  clearSharedCollisionReport();renderProps();
  const plan=sharedSwingPlan(panel,anchor.sharedMotion);if(!plan.ok)return toast(plan.error);
  for(const pane of [panel,plan.fixed]){const issue=panelDeliveryIssue(pane);if(issue)return toast(pane.name+' · '+issue)}
  const limit=sharedSwingLimit(panel,plan,model().objects,sharedRenderedBounds);
  if(limit.pending)return toast('Attendi il caricamento del modello 3D: '+limit.blocker);
  showSharedCollisionReport(limit,[id]);renderProps();
  if(limit.angle<.001)return toast(limit.unsupported?'Simulazione bloccata: ingombro non verificabile · '+(limit.blocker||''): 'Apertura bloccata: '+(limit.moving||'anta')+' / '+(limit.blocker||'possibile interferenza'));
  if(limit.angle<plan.config.maxAngle*Math.PI/180-.001)toast('Apertura limitata a '+Math.floor(limit.angle*180/Math.PI)+'°: '+(limit.moving||'anta')+' / '+(limit.blocker||'possibile interferenza'));
  else if(limit.matingHingesExcluded||limit.internalUnreviewed?.length||limit.approximate.length)toast('Simulazione parziale: verifica contatti e ingombri non controllati nel riepilogo');
  doorPreviews.set(id,{value:preview?.value||0,target:1,shared:true,plan,limit});renderProps();return;
 }
 if(!doorOpening(panel))return;
 const preview=doorPreviews.get(id)||{value:0,target:0};
 if(!preview.target){const limit=swingLimits.get(id);if(limit&&limit.angle<.001)return toast('Apertura bloccata: possibile interferenza geometrica');if(limit&&limit.angle<Math.PI*.43-.001)toast('Apertura limitata a circa '+Math.floor(limit.angle*180/Math.PI)+'°: possibile interferenza');if(doorOpening(panel)?.type==='slide'&&slideLimits.get(id)<=0)return toast('Scorrimento bloccato: corsa disponibile nulla');if([...doorPreviews].some(([other,s])=>other!==id&&(s.value>0||s.target)))return toast('Chiudi l’altra anta prima di verificare questa apertura');}
 preview.target=preview.target?0:1;
 doorPreviews.set(id,preview);
 renderProps();
}
function setHingeSide(id,side){
 const panel=glassPanels().find(o=>o.id===id);
 const opening=panel&&doorOpening(panel);
 if(panel?.showerBinding||panel?.storefrontBinding||panel?.doorBinding)return toast('Modifica il lato cerniere dai parametri del CAD guidato');
 if(opening?.type!=='swing'||![-1,1].includes(side)||side===opening.side)return;
 const hardware=doorParts(panel).filter(o=>o.id!==id&&['cerniera','maniglia'].includes(o.accessoryType));
 const before=hardware.map(o=>structuredClone(o));
 for(const o of hardware){
  if(o.technicalSpec){
   o.localX=mm(panel.w-o.localX);
   o.technicalSpec=orientTechnicalItem({cut_spec:o.technicalSpec},'right').cut_spec;
   o.mountEdge=o.mountEdge==='right'?'left':'right';
   o.mountX=-N(o.mountX);
   linkedAccessoryPosition(o);
  }else{
   const [x,y,z]=panelVector(panel,o.x-panel.x,o.y-panel.y,o.z-panel.z,true);
   const [dx,dy,dz]=panelVector(panel,-x,y,z);
   o.x=mm(panel.x+dx);o.y=mm(panel.y+dy);o.z=mm(panel.z+dz);
  }
 }
 const conflict=hardware.find(o=>o.technicalSpec&&technicalPatternValid(panel,o.technicalSpec,o.localX,o.localY,o.id));
 const after=hardware.map(o=>structuredClone(o));
 hardware.forEach((o,i)=>{for(const key of Object.keys(o))if(!Object.hasOwn(before[i],key))delete o[key];Object.assign(o,before[i]);});
 if(conflict){
  renderProps();
  return toast('Cambio lato bloccato: le lavorazioni della ferramenta specchiata entrano in conflitto');
 }
 remember();
 hardware.forEach((o,i)=>Object.assign(o,after[i]));
 panel.openingSide=side;
 doorPreviews.delete(id);
 refresh(true);
}
function setOpening(id,key,value){
 const panel=model().objects.find(o=>o.id===id&&o.kind==='glass');
 if(!panel)return;
 if(sharedFittings(id).length)return toast('Scollega la cerniera condivisa prima di modificare l’apertura');
 if(panel.showerBinding||panel.storefrontBinding||panel.doorBinding)return toast('Modifica il tipo di apertura dai parametri del CAD guidato');
 remember();
 panel[key]=value;
 doorPreviews.delete(id);
 refresh(true);
}
function previewDoors(dt){
 if(!doorPreviews.size)return;
 const Three=T(),objects=model().objects;
 for(const [id,state] of doorPreviews){
  const panel=objects.find(o=>o.id===id);
  if(state.shared){
   if(!panel){doorPreviews.delete(id);continue}
   state.value=state.target?Math.min(1,state.value+dt):Math.max(0,state.value-dt);
   const progress=state.value*state.value*(3-2*state.value),angle=state.plan.config.direction*progress*state.limit.angle;
   const pivot=new Three.Vector3(state.plan.pivot.x,panel.y,state.plan.pivot.z),rotation=new Three.Quaternion().setFromAxisAngle(new Three.Vector3(0,1,0),angle);
   const tree=attachmentTree(objects,id);
   for(const o of objects){
    const mesh=renderMeshes.get(o.id);if(!mesh)continue;
    if(o.sharedMount){
     for(const pad of mesh.children){if(pad.userData.sharedPanel!==id)continue;pad.position.copy(pad.userData.closedPosition).add(mesh.position).sub(pivot).applyQuaternion(rotation).add(pivot).sub(mesh.position);pad.rotation.y=pad.userData.closedYaw+angle}
     continue;
    }
    if(!tree.ids?.has(o.id)&&!legacyHandle(o,panel))continue;
    mesh.position.set(o.x,o.y,o.z+closedTrackOffset(o)).sub(pivot).applyQuaternion(rotation).add(pivot);
    mesh.rotation.set(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(o[key]))));mesh.quaternion.premultiply(rotation);
   }
   if(!state.value&&!state.target){doorPreviews.delete(id);if(![...doorPreviews.values()].some(o=>o.shared))clearSharedCollisionReport();if(U.selected===id||state.group&&![...doorPreviews.values()].some(o=>o.group))renderProps()}
   continue;
  }
  const opening=panel&&doorOpening(panel);
  if(!opening){doorPreviews.delete(id);continue;}
  state.value=state.target===1?Math.min(1,state.value+dt):Math.max(0,state.value-dt);
  const progress=state.value*state.value*(3-2*state.value);
  const position=new Three.Vector3(panel.x,panel.y,panel.z);
  const angle=new Three.Euler(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(panel[key]))));
  const side=new Three.Vector3(1,0,0).applyEuler(angle);
  const nominalPivot=hingePlates.has(id)?doorHingePivot(panel,opening.side):position.clone().addScaledVector(side,opening.side*panel.w/2);
  const pivot=opening.type==='swing'?calibratedDoorPivot(panel,doorParts(panel),nominalPivot):nominalPivot;
  const swingAngle=opening.type==='swing'?(swingLimits.get(id)?.angle??Math.PI*.43):Math.PI*.43;
  const rotation=new Three.Quaternion().setFromAxisAngle(new Three.Vector3(0,1,0).applyEuler(angle),opening.side*progress*swingAngle);
  const shift=side.clone().multiplyScalar(slideDirection(panel,opening)*(slideLimits.get(id)??panel.slideTravel??panel.w*.92)*progress);
  const hingeAngle=opening.side*progress*swingAngle;
  for(const {mobile,x,z} of hingePlates.get(id)||[]){
   mobile.position.set(x*Math.cos(hingeAngle)+z*Math.sin(hingeAngle),0,-x*Math.sin(hingeAngle)+z*Math.cos(hingeAngle));
   mobile.rotation.y=hingeAngle;
  }
  if(opening.type==='curve'){
   pivot.set(panel.curve.x,panel.y,panel.curve.z);
   rotation.setFromAxisAngle(new Three.Vector3(0,1,0),-opening.side*progress*Three.MathUtils.degToRad(slideLimits.get(id)??panel.curve.end-panel.curve.start-1));
  }
  const partner=opening.type==='fold'?objects.find(o=>o.id===panel.foldPartner):null;
  const foldRotation=new Three.Quaternion().setFromAxisAngle(new Three.Vector3(0,1,0).applyEuler(angle),-opening.side*progress*Math.PI*.43);
  const joint=pivot.clone().addScaledVector(side,panel.foldSpan||0);
  const foldedJoint=joint.clone().sub(pivot).applyQuaternion(rotation).add(pivot);
  for(const o of objects){
   const oldShowerHandle=legacyHandle(o,panel);
   const secondary=partner&&(o.id===partner.id||o.attachTo===partner.id);
   if(o.id!==id&&o.attachTo!==id&&!oldShowerHandle&&!secondary)continue;
   const mesh=renderMeshes.get(o.id);
   if(!mesh)continue;
   mesh.position.set(N(o.x),N(o.y),N(o.z)+closedTrackOffset(o));
   mesh.rotation.set(...['rx','ry','rz'].map(key=>Three.MathUtils.degToRad(N(o[key]))));
   if(opening.type==='slide')mesh.position.add(shift);
   else if(secondary){
    mesh.position.sub(joint).applyQuaternion(foldRotation).add(foldedJoint);
    mesh.quaternion.premultiply(foldRotation);
   }else{
    mesh.position.sub(pivot).applyQuaternion(rotation).add(pivot);
    mesh.quaternion.premultiply(rotation);
   }
   if(opening.type==='swing')updateStationaryHardware(mesh);
  }
  if(!state.value&&!state.target)doorPreviews.delete(id);
 }
}
// Preserve material appearance: a selected mesh can contain multiple materials,
// and imported GLBs can have their own emissive maps/colors.
const selectionEmissive=new WeakMap();
function highlight(){
 const strengths=new Map();
 for(const [id,node] of renderMeshes)node.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const strength=id===U.selected&&!mesh.userData.calibratedHardware?(mesh.userData.hardwareFinish?.065:.24):0;
  for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   if(!material?.emissive)continue;
   strengths.set(material,Math.max(strengths.get(material)||0,strength));
  }
 });
 for(const [material,strength] of strengths){
  let base=selectionEmissive.get(material);
  if(!strength){
   if(base){material.emissive.copy(base.color);material.emissiveIntensity=base.intensity;selectionEmissive.delete(material);}
   continue;
  }
  if(!base){base={color:material.emissive.clone(),intensity:material.emissiveIntensity};selectionEmissive.set(material,base);}
  const light=base.color.clone().multiplyScalar(base.intensity);
  light.add(new (T().Color)(0x13798b).multiplyScalar(strength));
  const intensity=Math.max(1,light.r,light.g,light.b);
  material.emissive.copy(light.multiplyScalar(1/intensity));material.emissiveIntensity=intensity;
 }
 requestStudioRender();
}
function positionCamera(){if(!V?.studio)return;const target=orbit.target||new (T().Vector3)(0,1000,0);let camera=V.camera;camera.position.set(target.x+orbit.dist*Math.sin(orbit.az)*Math.cos(orbit.el),target.y+orbit.dist*Math.sin(orbit.el),target.z+orbit.dist*Math.cos(orbit.az)*Math.cos(orbit.el));camera.lookAt(target);camera.updateMatrixWorld();
 const ceiling=V.stairRoom?.userData.ceilingDetails;
 if(ceiling)ceiling.visible=camera.position.y<V.stairRoom.userData.ceilingY-210;
 requestStudioRender();
}
function frameFitting(){
 const mesh=renderMeshes.get(U.selected);
 if(!V?.studio||!mesh)return;
 const Three=T(),bounds=new Three.Box3().setFromObject(mesh);
 if(bounds.isEmpty())return;
 orbit.target=bounds.getCenter(new Three.Vector3());
 const fitting=model().objects.find(o=>o.id===U.selected);
 orbit.az=Three.MathUtils.degToRad(N(fitting?.ry))+(fitting?.mountEdge==='right'?.48:-.48);
 orbit.el=.22;
 const diameter=bounds.getSize(new Three.Vector3()).length();
 orbit.dist=Math.max(160,diameter*2.8);
 positionCamera();
}
function frameModel(){
 if(!V?.studio)return;
 const Three=T(),bounds=new Three.Box3().setFromObject(V.group);
 if(bounds.isEmpty())return;
 orbit.target=bounds.getCenter(new Three.Vector3());
 const sphere=bounds.getBoundingSphere(new Three.Sphere());
 const vertical=Math.tan(Three.MathUtils.degToRad(V.camera.fov/2));
 const rect=V.renderer.domElement.getBoundingClientRect();
 const aspect=rect.width&&rect.height?rect.width/rect.height:V.camera.aspect;
 V.camera.aspect=Math.max(.15,aspect);
 V.camera.updateProjectionMatrix();
 const backwards=new Three.Vector3(Math.sin(orbit.az)*Math.cos(orbit.el),Math.sin(orbit.el),Math.cos(orbit.az)*Math.cos(orbit.el));
 const right=new Three.Vector3().crossVectors(V.camera.up,backwards).normalize();
 const up=new Three.Vector3().crossVectors(backwards,right);
 const point=new Three.Vector3();
 let distance=0;
 V.group.traverse(mesh=>{
  if(!mesh.isMesh)return;
  mesh.geometry.computeBoundingBox();
  const {min,max}=mesh.geometry.boundingBox;
  for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
   point.set(x,y,z).applyMatrix4(mesh.matrixWorld).sub(orbit.target);
   const depth=point.dot(backwards);
   const projected=Math.max(Math.abs(point.dot(right))/(vertical*V.camera.aspect*.82),Math.abs(point.dot(up))/(vertical*.79));
   distance=Math.max(distance,depth+projected);
  }
 });
 orbit.dist=Math.max(300,distance);
 const span=Math.max(sphere.radius,750);
 V.floor.position.set(orbit.target.x,bounds.min.y-.3,orbit.target.z);
 V.floor.scale.setScalar(Math.max(span*30,30000));
 V.backdrop.position.set(orbit.target.x,bounds.min.y+span*3,orbit.target.z-span*3);
 V.backdrop.scale.set(12*span,6*span,1);
 V.sun.target.position.copy(orbit.target);
 V.lightSpan=span;
 positionStudioSun();
 const shadowSpan=span*(V.bathroom?.visible||V.stairRoom?.visible?2.5:1.5);
 Object.assign(V.sun.shadow.camera,{left:-shadowSpan,right:shadowSpan,top:shadowSpan,bottom:-shadowSpan,far:span*9});
 V.sun.shadow.camera.updateProjectionMatrix();
 V.windowFill.target.position.copy(orbit.target);
 V.windowFill.position.copy(orbit.target).add(new Three.Vector3(2.5,1.5,-.35).multiplyScalar(span));
 positionCamera();
}
function disposeStudio(){
 clearSharedCollisionReport();
 doorPreviews.clear();
 hingePlates.clear();slideLimits.clear();
 if(!V?.studio)return;
 V.frameScheduler?.stop();V.resizeObserver?.disconnect();V.removeResizeListener?.();V.removeContextListeners?.();
 disposeModel(V.group);
 pruneTechnicalGLB(new Set());
 V.environment.dispose();
 V.presentationEnvironment?.dispose();
 disposeStudioRoom(V.bathroom);
 disposeStudioRoom(V.stairRoom);
 V.floor.geometry.dispose();
 V.ambientFloor.dispose();
 V.presentationFloor.dispose();
 V.backdrop.geometry.dispose();
 V.backdrop.material.map.dispose();
 V.backdrop.material.dispose();
 V.sun.shadow.map?.dispose();
 V.renderer.dispose();
 renderMeshes.clear();
 V=null;
}
function studioEnvironment(renderer,Three,presentation=false){
 const scene=new Three.Scene();
 scene.background=new Three.Color(presentation?0x2f3438:0xc4cbd0);
 const panels=presentation?[
  {size:[6,3],position:[-3,4,3],intensity:4.1},
  {size:[1,5],position:[4,2,-3],intensity:3.6},
  {size:[5,1],position:[0,4,-4],intensity:2.8},
  {size:[2,4],position:[-4,1,3],intensity:.8}
 ]:[
  {size:[4,6],position:[-4,2,3],intensity:3.3},
  {size:[2.6,5],position:[4,1,-3],intensity:2.2},
  {size:[5,3],position:[0,5,0],intensity:2.8},
  {size:[2,3],position:[2,1,5],intensity:1.25},
 ];
 for(const {size,position,intensity} of panels){
  const panel=new Three.Mesh(new Three.PlaneGeometry(...size),new Three.MeshBasicMaterial({color:new Three.Color(intensity,intensity,intensity)}));
  panel.position.set(...position);
  panel.lookAt(0,0,0);
  scene.add(panel);
 }
 const generator=new Three.PMREMGenerator(renderer);
 const environment=generator.fromScene(scene,.05);
 generator.dispose();
 for(const panel of scene.children){panel.geometry.dispose();panel.material.dispose();}
 return environment;
}
function studioBackdrop(Three){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=256;
 const ctx=canvas.getContext('2d');
 const base=ctx.createLinearGradient(0,230,255,35);
 base.addColorStop(0,'#a1adb6');
 base.addColorStop(1,'#e6e8e6');
 ctx.fillStyle=base;
 ctx.fillRect(0,0,256,256);
 const windowLight=ctx.createRadialGradient(137,130,5,137,130,90);
 windowLight.addColorStop(0,'rgba(255,250,233,0.6)');
 windowLight.addColorStop(1,'rgba(255,250,233,0)');
 ctx.fillStyle=windowLight;
 ctx.fillRect(0,0,256,256);
 const map=new Three.CanvasTexture(canvas);
 map.encoding=Three.sRGBEncoding;
 return new Three.Mesh(new Three.PlaneGeometry(1,1),new Three.MeshBasicMaterial({map}));
}
function bathroomParquet(Three,width,depth){
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=512;
 const ctx=canvas.getContext('2d');
 const grain=makeSurfaceTexture(Three,'wood').image;
 const tones=['#c19366','#ac7950','#bd895a','#cd9b70','#b38257','#c5976b','#a87953','#bc9067'];
 ctx.fillStyle='#604431';
 ctx.fillRect(0,0,1024,512);
 for(let row=0;row<8;row++){
  const y=row*64,offset=(row*197)%512;
  for(let plank=0;plank<2;plank++){
   for(const wrap of [-1024,0]){
    const x=plank*512+offset+wrap;
    ctx.fillStyle=tones[(row+plank*3)%tones.length];
    ctx.fillRect(x+1,y+1,510,62);
    ctx.globalAlpha=.32;
    ctx.drawImage(grain,0,(row*53+plank*89)%440,512,64,x+1,y+1,510,62);
    ctx.globalAlpha=1;
    ctx.fillStyle='rgba(255,231,187,.25)';
    ctx.fillRect(x+2,y+1,508,1);
   }
  }
 }
 const texture=new Three.CanvasTexture(canvas);
 texture.encoding=Three.sRGBEncoding;
 texture.wrapS=texture.wrapT=Three.RepeatWrapping;
 texture.repeat.set(width/2700,depth/1440);
 texture.anisotropy=8;
 return new Three.MeshStandardMaterial({map:texture,roughness:.59,envMapIntensity:.31});
}
function createBathroomScene(Three,back,tray,layout,returns){
 const group=new Three.Group();
 const finish=(color,roughness=.72)=>new Three.MeshStandardMaterial({color,roughness,envMapIntensity:.38});
 const plaster=finish(0xc6bca9),frame=finish(0xc5bdb0,.49),terracotta=finish(0xa47456);
 const mineral=makeSurfaceTexture(Three,'limestone').clone();
 mineral.repeat.set(2,2);mineral.needsUpdate=true;
 plaster.map=mineral;plaster.bumpMap=mineral;plaster.bumpScale=.66;
 terracotta.map=mineral;terracotta.bumpMap=mineral;terracotta.bumpScale=1.1;
 const floorWidth=30000,floorDepth=25000;
 const floor=new Three.Mesh(new Three.PlaneGeometry(floorWidth,floorDepth),bathroomParquet(Three,floorWidth,floorDepth));
 floor.name='Parquet bagno';
 floor.rotation.x=-Math.PI/2;
 floor.position.set(-back.w/2,0,2000);
 floor.receiveShadow=true;
 group.add(floor);
 const box=(name,w,h,d,x,y,z,material,radius=0)=>{
  const geometry=radius?roundedSection(Three,w,h,d,radius):new Three.BoxGeometry(w,h,d);
  const mesh=new Three.Mesh(geometry,material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  return mesh;
 };
 const thickness=N(back.d),width=N(back.w),base=N(tray.y)-N(tray.h)/2;
 const tileBottom=N(back.y)-N(back.h)/2-base,tileTop=tileBottom+N(back.h);
 const ceiling=Math.max(2920,tileTop+120);
 const wallSection=(name,left,right,bottom,top,material=plaster)=>{
  if(top<=bottom)return;
  return box(name,right-left,top-bottom,thickness,(left+right)/2,(top+bottom)/2,-thickness/2,material);
 };
 const corner=layout==='corner',leftWall=returns[0];
 const windowLeft=corner?145:-width-1655,jamb=windowLeft+1520;
 const accentStart=corner?jamb+135:0,roomRight=accentStart+2200,roomDepth=5100;
 const windowBottom=38,windowTop=2520;
 if(!corner)wallSection('Proseguimento sinistro parete bagno',jamb,-width,0,ceiling);
 else{
  wallSection('Spalla tra doccia e finestra',0,windowLeft,0,ceiling);
  wallSection('Spalla tra finestra e listelli',jamb,accentStart,0,ceiling);
 }
 wallSection('Parete sopra il rivestimento doccia',-width,0,tileTop,ceiling);
 wallSection('Base sotto il rivestimento doccia',-width,0,0,tileBottom);
 wallSection('Parete dietro i listelli',accentStart,roomRight,0,ceiling,finish(0x382a24));
 if(!corner)wallSection('Spalla esterna finestra',windowLeft-940,windowLeft,0,ceiling);
 wallSection('Davanzale in muratura',windowLeft,jamb,0,windowBottom);
 wallSection('Architrave finestra',windowLeft,jamb,windowTop,ceiling);
 // Interior-facing surfaces leave the shower visible from above and outside the room.
 const roomLeft=corner?leftWall.inside:windowLeft-940;
 group.userData.layout=layout;
 group.userData.roomLeft=roomLeft;
 group.userData.windowCenter=(windowLeft+jamb)/2;
 const surface=(name,w,h,x,y,z,rx,ry,material)=>{
  const mesh=new Three.Mesh(new Three.PlaneGeometry(w,h),material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,0);
  mesh.receiveShadow=true;group.add(mesh);
  return mesh;
 };
 const sidePlaster=plaster;
 if(corner){
  // The model's existing tiled wall forms the lower, rear portion of this room wall.
  const start=Math.max(0,leftWall.start),end=Math.max(start,leftWall.end);
  const sideSection=(name,from,to,bottom,top)=>{
   if(to<=from||top<=bottom)return;
   box(name,leftWall.thickness,top-bottom,to-from,roomLeft-leftWall.thickness/2,(bottom+top)/2,(from+to)/2,plaster);
  };
  sideSection('Parete angolare sopra il rivestimento',start,end,leftWall.top,ceiling);
  sideSection('Parete angolare oltre il piatto',end,Math.max(end,roomDepth),0,ceiling);
  sideSection('Giunzione posteriore parete angolare',0,start,0,ceiling);
 }else surface('Parete laterale sinistra del bagno',roomDepth,ceiling,roomLeft,ceiling/2,roomDepth/2,0,Math.PI/2,sidePlaster);
 if(layout==='niche'){
  for(const wall of returns){
   const height=ceiling-wall.top;
   if(height>0)box('Parete sopra il ritorno della nicchia',wall.thickness,height,wall.end-wall.start,wall.center,wall.top+height/2,(wall.start+wall.end)/2,plaster);
  }
 }
 surface('Parete laterale destra del bagno',roomDepth,ceiling,roomRight,ceiling/2,roomDepth/2,0,-Math.PI/2,sidePlaster);
 surface('Soffitto del bagno',roomRight-roomLeft,roomDepth,(roomLeft+roomRight)/2,ceiling,roomDepth/2,Math.PI/2,0,finish(0xd8d0c2));
 const led=new Three.MeshStandardMaterial({color:0xffe4c2,emissive:0xffbc78,emissiveIntensity:.82,roughness:.5});
 box('Profilo luce a soffitto',roomRight-roomLeft-200,11,26,(roomLeft+roomRight)/2,ceiling-5,190,frame).castShadow=false;
 box('Diffusore luce a soffitto',roomRight-roomLeft-206,3,15,(roomLeft+roomRight)/2,ceiling-11,190,led).castShadow=false;

 const center=(windowLeft+jamb)/2;
 const outside=document.createElement('canvas');
 outside.width=512;outside.height=768;
 const ctx=outside.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,768);
 sky.addColorStop(0,'#fffbee');sky.addColorStop(.55,'#f4f8ef');sky.addColorStop(1,'#b7bd9f');
 ctx.fillStyle=sky;ctx.fillRect(0,0,512,768);
 let seed=39521;
 const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(const [origin,ground,height,palette] of [
  [46,850,340,['#abb58c','#a2b18a','#c5c29b']],
  [538,780,762,['#9f9a75','#b3a67b','#d5c49d']],
  [160,873,222,['#818c66','#9ba579','#c6bd92']]
 ]){
  ctx.strokeStyle=palette[0];ctx.globalAlpha=.58;ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(origin,ground);ctx.quadraticCurveTo(origin-12,ground-height*.53,origin-55,ground-height);ctx.stroke();
  for(let b=0;b<34;b++){
   const t=b/34, y=ground-height*(.22+t*.78),x=origin-48*t,span=(rng()-.62)*height*.39*(1-t*.66);
   ctx.lineWidth=1.3-t*.8;ctx.globalAlpha=.47;ctx.beginPath();ctx.moveTo(x,y+35);ctx.lineTo(x+span*.72,y);ctx.lineTo(x+span,y-28);ctx.stroke();
   for(let j=0;j<85;j++){
    const r=1+rng()*4,angle=rng()*Math.PI*2,d=rng()**.65*(23+height*.055);
    ctx.fillStyle=palette[Math.floor(rng()*palette.length)];ctx.globalAlpha=.085+rng()*.28;
    ctx.beginPath();ctx.ellipse(x+span+Math.cos(angle)*d,y-26+Math.sin(angle)*d*.76,r,r*.6,angle,0,Math.PI*2);ctx.fill();
   }
  }
 }
 ctx.globalAlpha=1;
 const view=new Three.CanvasTexture(outside);
 view.encoding=Three.sRGBEncoding;
 const outdoor=new Three.MeshBasicMaterial({map:view,toneMapped:false});
 box('Vista esterna',1520,windowTop-windowBottom,4,center,(windowTop+windowBottom)/2,-thickness+5,outdoor).castShadow=false;
 for(const x of [windowLeft+16,center,jamb-16])box('Montante finestra',32,windowTop-windowBottom,52,x,(windowTop+windowBottom)/2,-18,frame);
 for(const y of [windowBottom+15,windowTop-15])box('Traverso finestra',1520,30,52,center,y,-18,frame);
 const glazing=new Three.MeshPhysicalMaterial({color:0xdde6df,metalness:0,roughness:.08,
  transparent:true,opacity:.12,envMapIntensity:1.1,clearcoat:.8,depthWrite:false});
 const glassHeight=windowTop-windowBottom-34;
 for(const sign of [-1,1]){
  const x=center+sign*376;
  surface('Vetro finestra',716,glassHeight,x,(windowTop+windowBottom)/2,1,0,0,glazing);
 }
 box('Maniglia finestra',14,123,25,center-34,1060,20,frame,3);
 box('Soglia finestra',1518,18,135,center,windowBottom-6,12,sidePlaster,2);

 const timber=makeSurfaceTexture(Three,'wood').clone();
 timber.needsUpdate=true;
 timber.center.set(.5,.5);timber.rotation=Math.PI/2;
 const walnut=new Three.MeshStandardMaterial({color:0x80604e,map:timber,bumpMap:timber,bumpScale:.43,roughness:.61,envMapIntensity:.23});
 const slatGeometry=roundedSection(Three,19,ceiling,18,2);
 const slats=new Three.InstancedMesh(slatGeometry,walnut,75);
 const matrix=new Three.Matrix4();
 for(let i=0;i<slats.count;i++){
  slats.setMatrixAt(i,matrix.makeTranslation(accentStart+18+i*29,ceiling/2,9));
  const tone=.76+rng()*.24;
  slats.setColorAt(i,new Three.Color(tone,tone,tone));
 }
 slats.castShadow=true;slats.receiveShadow=true;group.add(slats);
 const firstAccentDetail=group.children.length;
 const steel=hardwareMaterial(Three,{metalFinish:'satin'});
 box('Staffa portasalviette',30,45,139,430,1150,87,steel);
 box('Barra portasalviette',550,19,24,679,1150,148,steel);
 box('Staffa portasalviette',30,45,139,929,1150,87,steel);
 const textile=finish(0xb7b4a7,.93);
 const cloth=new Three.PlaneGeometry(259,430,24,18);
 const points=cloth.attributes.position;
 for(let i=0;i<points.count;i++){
  const x=points.getX(i),y=points.getY(i);
  points.setZ(i,Math.sin(x/10)*3+Math.sin(x/23)*7+(y/430+.5)**8*8);
 }
 cloth.computeVertexNormals();textile.side=Three.DoubleSide;
 const towel=new Three.Mesh(cloth,textile);
 towel.position.set(758,944,168);towel.castShadow=true;towel.receiveShadow=true;group.add(towel);
 // Small fittings and textiles on the timber wall, in millimetres.
 const shelf=finish(0xd4c9b5,.37),ivory=finish(0xcfcac0,.64),bottle=finish(0x51594b,.34);
 box('Mensola in pietra',244,21,152,340,1089,111,shelf,4);
 const cylinder=(name,top,bottom,h,x,y,z,material)=>{
  const mesh=new Three.Mesh(new Three.CylinderGeometry(top,bottom,h,32),material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  return mesh;
 };
 cylinder('Flacone sapone',24,25,90,313,1145,116,bottle);
 cylinder('Tappo flacone',14,14,15,313,1197,116,steel);
 box('Erogatore',30,6,10,321,1207,116,steel,2);
 cylinder('Bicchiere ceramico',26,19,62,391,1130,119,ivory);
 const stoolX=657,stoolZ=310;
 cylinder('Sgabello in rovere',177,165,394,stoolX,197,stoolZ,walnut);
 for(let layer=0;layer<3;layer++){
  const folded=box('Asciugamano piegato',282-layer*16,21,212-layer*12,stoolX-12,406+layer*20,stoolZ,layer===1?textile:ivory,10);
  folded.rotation.y=(layer-1)*.12;
 }
 const drape=cloth.clone(),drapePoints=drape.attributes.position;
 for(let i=0;i<drapePoints.count;i++){
  const x=drapePoints.getX(i),t=(215-drapePoints.getY(i))/430;
  drapePoints.setXYZ(i,x*.60,444-419*t,drapePoints.getZ(i)+280*Math.min(1,t*4)+t*t*37);
 }
 drape.computeVertexNormals();
 const hanging=new Three.Mesh(drape,textile);
 hanging.name='Telo sullo sgabello';hanging.position.set(stoolX+57,0,stoolZ-105);
 hanging.castShadow=true;hanging.receiveShadow=true;group.add(hanging);
 for(const detail of group.children.slice(firstAccentDetail))detail.position.x+=accentStart;
 box('Architrave in legno',1650,58,134,center,windowTop+56,17,walnut,5);
 const px=jamb-540,pz=310;
 const pot=new Three.Mesh(new Three.LatheGeometry([
  [0,0],[124,0],[157,35],[177,120],[164,255],[172,274],[165,287],[153,278],[147,249],[0,249]
 ].map(([x,y])=>new Three.Vector2(x,y)),40),terracotta);
 pot.position.set(px,0,pz);pot.castShadow=true;pot.receiveShadow=true;group.add(pot);
 const soil=new Three.Mesh(new Three.CylinderGeometry(148,148,5,32),finish(0x3a2a20));
 soil.position.set(px,253,pz);group.add(soil);
 const contactCanvas=document.createElement('canvas');
 contactCanvas.width=contactCanvas.height=64;
 const ao=contactCanvas.getContext('2d'),fade=ao.createRadialGradient(32,32,5,32,32,31);
 fade.addColorStop(0,'rgba(28,20,13,.48)');fade.addColorStop(.43,'rgba(28,20,13,.29)');fade.addColorStop(1,'rgba(28,20,13,0)');
 ao.fillStyle=fade;ao.fillRect(0,0,64,64);
 const contact=new Three.MeshBasicMaterial({map:new Three.CanvasTexture(contactCanvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
 for(const [x,z,w,d] of [[px,pz,620,470],[accentStart+stoolX,stoolZ,590,500],[-width/2,N(tray.d)/2,N(tray.w)+290,N(tray.d)+240]]){
  surface('Ombra di contatto',w,d,x,1,z,-Math.PI/2,0,contact);
 }
 const greens=[finish(0x223716),finish(0x344921),finish(0x415731)];
 const stem=finish(0x5d6230);
 for(let i=0;i<17;i++){
  const angle=i*2.39996,span=295+rng()*440,height=460+rng()*870;
  const radial=new Three.Vector3(Math.cos(angle),0,Math.sin(angle));
  const lateral=new Three.Vector3(-radial.z,0,radial.x);
  const start=new Three.Vector3(px,255,pz);
  const curve=new Three.QuadraticBezierCurve3(start,start.clone().addScaledVector(radial,span*.33).add(new Three.Vector3(0,height*.94,0)),start.clone().addScaledVector(radial,span).add(new Three.Vector3(0,height,0)));
  const stalk=new Three.Mesh(new Three.TubeGeometry(curve,14,2.7,6),stem);
  group.add(stalk);
  const vertices=[];
  for(let j=0;j<21;j++){
   const t=.23+j*.036, p=curve.getPoint(t),length=(1-t)*227+15;
   for(const side of [-1,1]){
    const tip=p.clone().addScaledVector(lateral,side*length).addScaledVector(radial,length*.65);
    tip.y-=length*.2;
    const middle=p.clone().lerp(tip,.41);
    const edge=radial.clone().multiplyScalar(23*(1-t)+6);
    edge.y=10+12*(1-t);
    const a=middle.clone().add(edge),b=middle.clone().sub(edge);
    for(const v of [p,a,tip,p,tip,b])vertices.push(v.x,v.y,v.z);
   }
  }
  const geometry=new Three.BufferGeometry();
  geometry.setAttribute('position',new Three.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
  const material=greens[i%greens.length];material.side=Three.DoubleSide;
  const frond=new Three.Mesh(geometry,material);
  frond.castShadow=true;frond.receiveShadow=true;group.add(frond);
 }
 return group;
}
function disposeStudioRoom(room){if(room)disposeStudioResources([room])}
function updateBathroomScene(){
 const enabled=viewMode==='studio'&&model().studio.category==='doccia';
 const objects=model().objects;
 const tray=enabled&&objects.find(o=>o.kind==='floor'&&o.name==='Piatto doccia');
 const back=enabled&&objects.find(o=>o.kind==='wall'&&o.showerFixture)
  ||(enabled&&objects.find(o=>o.kind==='wall'&&o.name==='Parete posteriore'));
 if(tray&&back){
  const base=N(tray.y)-N(tray.h)/2;
  const left=objects.find(o=>o.kind==='wall'&&o.name==='Parete sinistra');
  const right=objects.find(o=>o.kind==='wall'&&o.name==='Parete destra');
  const [dx,,dz]=panelVector(back,N(back.w)/2,0,N(back.d)/2);
  const wall=left&&panelVector(back,N(left.x)-N(back.x)-dx,0,N(left.z)-N(back.z)-dz,true);
  const aligned=wall&&!N(left.rx)&&!N(left.rz)&&Math.abs(N(left.ry)-N(back.ry))<.01&&Math.abs(wall[2]-N(left.d)/2)<.1&&Math.abs(wall[0]+N(back.w)-N(left.w)/2)<.1;
  const layout=left&&right?'niche':aligned?'corner':'wall';
  const returns=(layout==='corner'?[left]:layout==='niche'?[left,right]:[])
   .filter(side=>Math.abs(N(side.ry)-N(back.ry))<.01&&!N(side.rx)&&!N(side.rz))
   .map(side=>{
    const [x,,z]=panelVector(back,N(side.x)-N(back.x)-dx,0,N(side.z)-N(back.z)-dz,true);
    return {center:x,inside:x+N(side.w)/2,start:z-N(side.d)/2,end:z+N(side.d)/2,
     thickness:N(side.w),top:N(side.y)+N(side.h)/2-base};
   });
  const shape=JSON.stringify([N(back.w),N(back.d),N(back.h),N(back.y)-base,N(tray.w),N(tray.d),layout,returns]);
  if(V.bathroomShape!==shape){
   if(V.bathroom){V.scene.remove(V.bathroom);disposeStudioRoom(V.bathroom);}
   V.bathroom=createBathroomScene(T(),back,tray,layout,returns);
   V.bathroomShape=shape;
   V.scene.add(V.bathroom);
  }
  V.bathroom.position.set(N(back.x)+dx,base,N(back.z)+dz);
  V.bathroom.rotation.set(N(back.rx)*Math.PI/180,N(back.ry)*Math.PI/180,N(back.rz)*Math.PI/180);
 }
 if(V.bathroom)V.bathroom.visible=Boolean(tray&&back);
 V.windowFill.visible=Boolean(tray&&back);
 V.floor.visible=!(tray&&back);
}
function positionStudioSun(){
 const Three=T();
 const key=V.bathroom?.visible?new Three.Vector3(V.bathroom.userData.layout==='corner'?3.3:-3.3,3.7,-1.85).applyEuler(V.bathroom.rotation):V.stairRoom?.visible?new Three.Vector3(-1.5,3.1,-2.4):new Three.Vector3(1.5,2.4,1.2);
 V.sun.position.copy(V.sun.target.position).addScaledVector(key,V.lightSpan||1500);
}
function updateStairRoom(){
 const active=viewMode==='studio'&&model().studio.category==='scala';
 const objects=active?model().objects:[];
 const arrival=objects.find(object=>object.stairArrival);
 const sections=objects.filter(o=>o.stairSection);
 const shape=arrival&&[...sections,arrival].map(o=>[o.x,o.y,o.z,o.w,o.h,o.d,o.stairArrival,JSON.stringify(o.stairWalls)].join('/')).join('|');
 if(V.stairRoom){
  V.stairRoom.visible=Boolean(arrival);
  if(!arrival)return false;
  if(V.stairRoom.userData.shape===shape)return true;
  V.scene.remove(V.stairRoom);
  disposeStudioRoom(V.stairRoom);
 }
 if(!arrival)return false;
 const Three=T(),room=new Three.Group();
 room.userData.shape=shape;
 const bounds=new Three.Box3();
 for(const o of [...sections,arrival]){
  bounds.expandByPoint(new Three.Vector3(o.x-o.w/2,0,o.z-o.d/2));
  bounds.expandByPoint(new Three.Vector3(o.x+o.w/2,o.y+o.h/2,o.z+o.d/2));
 }
 const {min,max}=bounds,top=arrival.y+arrival.h/2;
 const [dx,dz]=arrival.stairArrival;
 const left=dx<0?arrival.x-arrival.w/2:min.x-2400;
 const right=dx>0?arrival.x+arrival.w/2:max.x+2450;
 const walls=arrival.stairWalls||[];
 const attachedStraight=walls.length===2&&dx>0;
 const rear=attachedStraight?walls[0][1]:dz<0?arrival.z-arrival.d/2:min.z-1050;
 const front=max.z+3650,height=top+2320;
 const finish=(color,roughness=.65)=>new Three.MeshStandardMaterial({color,roughness,envMapIntensity:.42});
 const plaster=finish(0xd2c5b3),trim=finish(0x413b34,.46),oak=finish(0x816247,.56);
 const mineral=makeSurfaceTexture(Three,'limestone').clone();
 mineral.needsUpdate=true;mineral.repeat.set(4,2);
 plaster.map=mineral;plaster.bumpMap=mineral;plaster.bumpScale=.65;
 const box=(name,x,y,z,w,h,d,material,cast=true,radius=0)=>{
  const mesh=new Three.Mesh(radius?roundedSection(Three,w,h,d,radius):new Three.BoxGeometry(w,h,d),material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=cast;mesh.receiveShadow=true;room.add(mesh);return mesh;
 };
 const floor=new Three.Mesh(new Three.PlaneGeometry(right-left+14000,front-rear+9000),
  bathroomParquet(Three,right-left+14000,front-rear+9000));
 floor.name='Parquet soggiorno';floor.position.set((left+right)/2,-1,(front+rear)/2);
 floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;room.add(floor);
 const center=(left+right)/2,wallWidth=right-left;
 box('Parete sotto la vetrata',center,top/2,rear-80,wallWidth,top,160,plaster);
 if(!attachedStraight)for(const [x0,z0,x1,z1] of walls){
  const dx=x1-x0,dz=z1-z0,length=Math.hypot(dx,dz);
  const wall=new Three.Mesh(new Three.PlaneGeometry(length,height),plaster);
  wall.name='Parete di appoggio della scala';
  wall.position.set((x0+x1)/2,height/2,(z0+z1)/2);wall.rotation.y=Math.atan2(dz,-dx);
  wall.receiveShadow=true;room.add(wall);
 }
 const windowHeight=height-top-405,windowY=top+windowHeight/2;
 box('Architrave soggiorno',center,height-202.5,rear,wallWidth,405,160,plaster);
 const sky=document.createElement('canvas');sky.width=512;sky.height=256;
 const ctx=sky.getContext('2d'),fade=ctx.createLinearGradient(0,0,0,256);
 fade.addColorStop(0,'#8faeba');fade.addColorStop(.63,'#eae4cb');fade.addColorStop(1,'#a69a78');
 ctx.fillStyle=fade;ctx.fillRect(0,0,512,256);
 let seed=4619;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 // Layered tree silhouettes behind the glazing, with open sky above the canopy.
 for(const [x,treeHeight,spread,palette] of [
  [62,174,87,['#9caa77','#aeb88b','#c1bb91']],
  [253,136,120,['#818c66','#9aac7c','#bdc59b']],
  [469,200,102,['#8d996b','#a2a872','#bbc08f']]
 ]){
  ctx.strokeStyle=palette[0];
  ctx.globalAlpha=.54;ctx.lineWidth=5;
  ctx.beginPath();ctx.moveTo(x,268);ctx.quadraticCurveTo(x+14,213,x-16,254-treeHeight);ctx.stroke();
  for(let i=0;i<32;i++){
   const t=i/32,cy=263-treeHeight*(.21+t*.79),branch=x+(rnd()-.5)*spread*(1-t*.7);
   ctx.lineWidth=1.2;ctx.globalAlpha=.44;ctx.beginPath();ctx.moveTo(x,cy+19);ctx.lineTo(branch,cy);ctx.stroke();
   for(let leaf=0;leaf<60;leaf++){
    const theta=rnd()*2*Math.PI,r=rnd()**.69*30;
    ctx.fillStyle=palette[Math.floor(rnd()*palette.length)];ctx.globalAlpha=.15+rnd()*.36;
    ctx.beginPath();ctx.ellipse(branch+Math.cos(theta)*r,cy+Math.sin(theta)*r*.63,1+rnd()*3,1.3+rnd()*1.6,theta,0,2*Math.PI);ctx.fill();
   }
  }
 }
 ctx.globalAlpha=1;
 const outdoor=new Three.CanvasTexture(sky);outdoor.encoding=Three.sRGBEncoding;
 box('Vista dalla vetrata a doppia altezza',center,windowY,rear-89,wallWidth,windowHeight,3,
  new Three.MeshBasicMaterial({map:outdoor,toneMapped:false}),false);
 for(let i=0;i<=5;i++)box('Montante della vetrata',left+wallWidth*i/5,windowY,rear+56,30,windowHeight,75,trim,false);
  for(const y of [top+14,windowY,height-419])box('Traverso della vetrata',center,y,rear+56,wallWidth,30,75,trim,false);
 box('Davanzale in pietra chiara',center,top+2,rear+29,wallWidth,25,160,finish(0xc7bba6),false);
 const sideWall=new Three.Mesh(new Three.PlaneGeometry(front-rear,height),plaster);
 sideWall.name='Parete laterale soggiorno';
 sideWall.rotation.y=dx<0?Math.PI/2:-Math.PI/2;
 sideWall.position.set(dx<0?left:right,height/2,(front+rear)/2);
 sideWall.receiveShadow=true;room.add(sideWall);
 const ceiling=new Three.Mesh(new Three.PlaneGeometry(wallWidth,front-rear),plaster);
 ceiling.name='Soffitto soggiorno';ceiling.rotation.x=Math.PI/2;ceiling.position.set(center,height,(front+rear)/2);
 ceiling.receiveShadow=true;room.add(ceiling);
 box('Battiscopa soggiorno',center,38,rear+9,wallWidth,76,18,oak);
 const ceilingOak=makeSurfaceTexture(Three,'wood').clone();
 ceilingOak.needsUpdate=true;ceilingOak.repeat.set(1,4);
 const timber=finish(0xc8aa80,.62);timber.map=ceilingOak;
 const beamCount=Math.max(3,Math.ceil(wallWidth/1000));
 const ceilingStart=room.children.length;
 if(dx>0)for(let i=0;i<beamCount;i++){
  box('Trave in legno',left+(i+.5)*wallWidth/beamCount,height-83,(front+rear)/2,115,166,front-rear,timber,false,4);
 }
 else{
  const diffuser=new Three.MeshStandardMaterial({color:0xffead0,emissive:0xffcd9e,emissiveIntensity:.64});
  for(const x of [center-wallWidth/4,center+wallWidth/4]){
   box('Profilo luce del soggiorno',x,height-8,(front+rear)/2,36,14,1900,trim,false,3);
   box('Diffusore satinato',x,height-16,(front+rear)/2,23,4,1890,diffuser,false,2);
  }
 }
 const ceilingDetails=new Three.Group();
 for(const piece of room.children.slice(ceilingStart))ceilingDetails.add(piece);
 room.userData.ceilingDetails=ceilingDetails;
 room.userData.ceilingY=height;
 room.add(ceilingDetails);
 const rug=finish(0x817c6e,.95),fabric=finish(0x3e4849,.88);
 const furnitureZ=max.z+1650,furnitureX=left+1550;
 room.userData.livingCenter=[furnitureX,furnitureZ];
 const weave=document.createElement('canvas');weave.width=weave.height=64;
 const threads=weave.getContext('2d');threads.fillStyle='#827969';threads.fillRect(0,0,64,64);
 for(let i=0;i<64;i+=2){
  threads.fillStyle=i%4?'#a29888':'#918778';threads.fillRect(i,0,1,64);
  threads.fillStyle='rgba(206,189,162,.22)';threads.fillRect(0,i,64,1);
 }
 rug.map=new Three.CanvasTexture(weave);rug.map.encoding=Three.sRGBEncoding;
 rug.map.wrapS=rug.map.wrapT=Three.RepeatWrapping;rug.map.repeat.set(14,8);
 box('Tappeto in tessuto',furnitureX,2,furnitureZ,2060,4,1450,rug,false,2);
 box('Divano · seduta',furnitureX,320,furnitureZ+400,1740,365,670,fabric,true,32);
 box('Divano · schienale',furnitureX,560,furnitureZ+674,1740,350,146,fabric,true,24);
 const linen=finish(0xada08d,.94);
 for(const i of [-1,0,1])box('Cuscino di seduta',furnitureX+i*495,518,furnitureZ+365,478,95,520,linen,true,26);
 for(const direction of [-1,1])box('Divano · bracciolo',furnitureX+direction*836,450,furnitureZ+389,145,260,696,fabric);
 box('Tavolino',furnitureX+410,330,furnitureZ-335,730,42,430,oak);
 for(const direction of [-1,1])box('Base tavolino',furnitureX+410+direction*290,155,furnitureZ-335,36,310,355,trim);
 const pages=finish(0xd5c8ae),cover=finish(0x6c554a);
 const book=box('Libro sul tavolino',furnitureX+278,361,furnitureZ-315,184,19,129,pages,true,2);
 book.rotation.y=.16;
 for(const y of [350,371]){
  const binding=box('Copertina',book.position.x,y,book.position.z,190,3,135,cover,true,1);
  binding.rotation.y=book.rotation.y;
 }
 const vase=new Three.Mesh(new Three.LatheGeometry([[0,0],[37,0],[48,26],[42,74],[17,98],[17,105],[13,105],[13,94],[0,8]].map(
  ([r,y])=>new Three.Vector2(r,y)),32),finish(0xa38c69,.31));
 vase.name='Vaso in ceramica';vase.position.set(furnitureX+545,351,furnitureZ-360);vase.castShadow=true;room.add(vase);
 const lampX=furnitureX-1100,lampZ=furnitureZ+470;
 const cylinder=(name,r1,r2,h,y,material)=>{
  const mesh=new Three.Mesh(new Three.CylinderGeometry(r1,r2,h,32),material);
  mesh.name=name;mesh.position.set(lampX,y,lampZ);mesh.castShadow=true;room.add(mesh);
 };
 cylinder('Base lampada',143,143,15,7.5,trim);
 cylinder('Stelo lampada',7,7,1480,740,trim);
 cylinder('Paralume in lino',119,184,235,1520,linen);
 V.stairRoom=room;V.scene.add(room);
 return true;
}
function applyStudioLighting(){
 const button=$id('vsVisualBtn');
 if(button)button.value=viewMode;
 const category=model().studio.category;
 updateBathroomScene();
 if(updateStairRoom())V.floor.visible=false;
 const roomButton=$id('vsRoomView');
 if(roomButton){
  roomButton.hidden=!V.bathroom?.visible&&!V.stairRoom?.visible;
  roomButton.textContent=V.stairRoom?.visible?'Vista soggiorno':'Vista bagno';
 }
 positionStudioSun();
 if(V.lightingMode===viewMode&&V.lightingCategory===category)return;
 V.lightingMode=viewMode;V.lightingCategory=category;
 const studio=viewMode==='studio',bathroom=studio&&category==='doccia';
 if(studio&&!V.presentationEnvironment)V.presentationEnvironment=studioEnvironment(V.renderer,T(),true);
 V.scene.environment=(studio?V.presentationEnvironment:V.environment).texture;
 V.scene.background.setHex(bathroom?0xa8a39b:studio&&category==='scala'?0xa5a49a:studio?0x08090a:0xdce3e7);
 V.backdrop.visible=!studio;
 V.floor.material=studio?V.presentationFloor:V.ambientFloor;
 const room=['doccia','scala','porta','vetrina','specchio'].includes(category);
 V.sun.intensity=studio?(bathroom?2.28:category==='scala'?1.38:room?.64:.82):1.15;
 V.hemisphere.intensity=studio?(category==='doccia'||category==='scala'?.38:room?.32:.38):.7;
 V.renderer.toneMappingExposure=studio?(bathroom?.90:room?.87:1.06):.9;
}
// Invalidation renders one frame for a burst of edits. Continuous frames
// are requested only while a door is moving. Stop cancels pending callbacks.
function createStudioFrameScheduler(request,cancel,active,draw){
 let pending=null,last=null,stopped=false,drawing=false;
 const invalidate=()=>{if(!stopped&&!drawing&&pending===null)pending=request(tick)};
 const tick=now=>{
  pending=null;if(stopped||!active()){last=null;return}
  const dt=last===null?0:Math.max(0,Math.min(.1,(now-last)/620));last=now;
  let moving=false;drawing=true;try{moving=draw(dt)}finally{drawing=false}
  if(moving)invalidate();else last=null;
 };
 return {invalidate,stop(){stopped=true;if(pending!==null)cancel(pending);pending=null;last=null}};
}
function setStudioRenderNotice(message=''){
 const notice=$id('vsRenderError'),text=$id('vsRenderErrorText');
 if(text)text.textContent=message;
 if(notice)notice.hidden=!message;
}
function studioRenderUnavailable(message){
 setStudioRenderNotice(message);
 // Keep model, CAD and commercial controls usable even without a GPU.
 renderSidebar();renderProps();updatePricing();saveState();
}
function initStudio(){
 const canvas=$id('canvas3d');
 if(!canvas)return;
 disposeStudio();
 setStudioRenderNotice();
 const Three=T();
 if(!Three)return studioRenderUnavailable('Three.js non caricato. Verifica la connessione e ricarica la pagina dopo aver salvato.');
 let renderer;
 try{renderer=new Three.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}
 catch(error){
  console.warn('VetroStudio: inizializzazione WebGL non riuscita',error);
  return studioRenderUnavailable('Il browser non riesce ad avviare WebGL. Verifica il supporto grafico e l’accelerazione hardware o prova un altro browser.');
 }
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=Three.PCFShadowMap;
 renderer.outputEncoding=Three.sRGBEncoding;
 renderer.toneMapping=Three.ACESFilmicToneMapping;
 renderer.toneMappingExposure=.9;
 const scene=new Three.Scene();
 scene.background=new Three.Color('#dce3e7');
 let environment;
 try{environment=studioEnvironment(renderer,Three);}
 catch(error){
  renderer.dispose();
  console.warn('VetroStudio: ambiente 3D non disponibile',error);
  return studioRenderUnavailable('Il motore grafico non riesce a preparare la scena. Riprova il 3D o continua in CAD 2D.');
 }
 scene.environment=environment.texture;
 const camera=new Three.PerspectiveCamera(38,canvas.clientWidth/Math.max(1,canvas.clientHeight),1,200000);
 const hemisphere=new Three.HemisphereLight(0xf5fbff,0xb5b6b1,.7);
 scene.add(hemisphere);
 const sun=new Three.DirectionalLight(0xfff6ec,1.15);
 sun.position.set(3200,5200,2500);
 sun.castShadow=true;
 sun.shadow.mapSize.set(2048,2048);
 sun.shadow.normalBias=2;
 sun.shadow.radius=3.8;
 scene.add(sun,sun.target);
 const windowFill=new Three.DirectionalLight(0xffe9d7,.36);
 windowFill.visible=false;
 scene.add(windowFill,windowFill.target);
 const ambientFloor=new Three.MeshStandardMaterial({color:0xa6b0b6,roughness:.64,envMapIntensity:.32});
 const presentationFloor=new Three.ShadowMaterial({color:0x000000,opacity:.48});
 presentationFloor.depthWrite=false;
 const floor=new Three.Mesh(new Three.PlaneGeometry(1,1),ambientFloor);
 floor.rotation.x=-Math.PI/2;
 floor.receiveShadow=true;
 scene.add(floor);
 const backdrop=studioBackdrop(Three);
 scene.add(backdrop);
 const group=new Three.Group();
 scene.add(group);
 V={studio:true,renderer,scene,camera,group,environment,floor,ambientFloor,presentationFloor,backdrop,sun,hemisphere,windowFill};
 U.cat=model().studio.category in catalog?model().studio.category:'doccia';
 renderSidebar();renderProps();updatePricing();saveState();drawScene();frameModel();if(V.bathroom?.visible)roomView();
 const ray=new Three.Raycaster(),mouse=new Three.Vector2();let drag=null;
 function pick(event){
  const rect=canvas.getBoundingClientRect();
  mouse.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
  ray.setFromCamera(mouse,camera);
  const objects=model().objects;
  let glass=null;
  for(const hit of ray.intersectObjects(group.children,true)){
   if(!hit.object.isMesh)continue;
   let node=hit.object;while(node&&!node.userData?.studioId)node=node.parent;const id=node?.userData?.studioId;
   const object=objects.find(entry=>entry.id===id);
   if(!object)continue;
   if(object.kind==='glass'||object.kind==='mirror'){glass??=id;continue;}
   // Glass leaves are transparent. Allow selection of mounted hardware behind them.
   if(object.kind==='accessory'&&object.attachTo)return id;
   return glass??id;
  }
  return glass;
 }

 // Drag diretto: oggetto con clic, Alt+drag orbita; Shift+drag sposta sul piano XZ.
 const worldScale=()=>2*orbit.dist*Math.tan(camera.fov*Math.PI/360)/Math.max(250,canvas.clientHeight);
 function magnetic(moved,excluded=null){if(!U.snap)return;const threshold=65;let best={x:null,y:null,z:null};for(const q of model().objects){if(q.id===moved.id||excluded?.has(q.id))continue;for(const axis of ['x','y','z']){const size=axis==='x'?'w':axis==='y'?'h':'d',a=moved[size]/2,b=q[size]/2;let options=[q[axis],q[axis]+a+b,q[axis]-a-b,q[axis]+b-a,q[axis]-b+a];for(const v of options){let d=Math.abs(moved[axis]-v);if(d<=threshold&&(!best[axis]||d<best[axis].d))best[axis]={v,d}}}}for(const axis of ['x','y','z'])if(best[axis])moved[axis]=mm(best[axis].v)}
 canvas.addEventListener('pointerdown',e=>{const id=pick(e),o=model().objects.find(x=>x.id===id);drag={x:e.clientX,y:e.clientY,az:orbit.az,el:orbit.el,id,mode:e.altKey||doorPreviews.size||isFixedEnvironment(o)||o?.curve||o?.trayRadius||o?.stairBinding||o?.stairAuto||o?.balustradeBinding||o?.storefrontBinding||o?.showerBinding||o?.doorBinding||o?.stairGenerated||sharedFittings(id).length||o?.sharedMount?'orbit':id?'move':'orbit',start:o?{x:o.x,y:o.y,z:o.z}:null,shift:e.shiftKey,moved:false,recorded:false};if(drag.mode==='move'){drag.linkedPreview=prepareLinkedPanelDrag(o,model().objects,model().studio.category,renderMeshes);if(!drag.linkedPreview)drag.fastPreview=studioDragPreview(o,model().objects,model().studio.category,renderMeshes.get(id))}if(id){U.selected=id;renderProps();renderSidebar();highlight()}canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)<3&&!drag.moved)return;drag.moved=true;if(drag.mode==='move'&&drag.start){const o=model().objects.find(v=>v.id===drag.id);if(!o)return;
 if(drag.linkedPreview){
  if(drag.linkedPreview.error){if(!drag.warned){drag.warned=true;toast(drag.linkedPreview.error)}return}
  const step=worldScale(),right=new Three.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new Three.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  const position={x:mm(drag.start.x+(right.x*dx-up.x*dy)*step),y:drag.shift?drag.start.y:mm(drag.start.y+(right.y*dx-up.y*dy)*step),z:mm(drag.start.z+(right.z*dx-up.z*dy)*step)};
  drag.linkedPosition=position;
  if(!previewLinkedPanelDrag(drag.linkedPreview,position,renderMeshes))V.sceneRebuildPending=true;
  requestStudioRender();return;
 }
 if(!drag.recorded&&!o.technicalSpec){remember();drag.recorded=true}if(o.technicalSpec){
  const Three=T(),mesh=renderMeshes.get(o.id),selected=model().objects.find(v=>v.id===o.attachTo);
  if(!mesh||!selected)return;
  const panelMesh=renderMeshes.get(selected.id);
  if(!panelMesh)return;
  const rect=canvas.getBoundingClientRect();
  const intersection=(clientX,clientY)=>{
   mouse.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);
   ray.setFromCamera(mouse,camera);
   const normal=new Three.Vector3(0,0,1).applyQuaternion(panelMesh.quaternion);
   const plane=new Three.Plane().setFromNormalAndCoplanarPoint(normal,new Three.Vector3(drag.start.x,drag.start.y,drag.start.z+closedTrackOffset(o)));
   return ray.ray.intersectPlane(plane,new Three.Vector3());
  };
  const start=intersection(drag.x,drag.y),end=intersection(e.clientX,e.clientY);
  if(start&&end){
   const delta=end.sub(start);
   drag.technicalPosition={x:drag.start.x+delta.x,y:drag.start.y+delta.y,z:drag.start.z+delta.z};
   moveTechnicalAccessory(o,drag.technicalPosition,true);requestStudioRender();
  }
  return;
 }
 const step=worldScale();const right=new Three.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new Three.Vector3().setFromMatrixColumn(camera.matrixWorld,1);if(drag.shift){o.x=mm(drag.start.x+right.x*dx*step-up.x*dy*step);o.z=mm(drag.start.z+right.z*dx*step-up.z*dy*step)}else{o.x=mm(drag.start.x+(right.x*dx-up.x*dy)*step);o.y=mm(drag.start.y+(right.y*dx-up.y*dy)*step);o.z=mm(drag.start.z+(right.z*dx-up.z*dy)*step)}
 if(!applyStudioDragPreview(drag.fastPreview,o,drag.start,renderMeshes.get(o.id)))V.sceneRebuildPending=true;requestStudioRender();
 }else{orbit.az=drag.az-dx*.006;orbit.el=Math.max(-1.4,Math.min(1.5,drag.el+dy*.005));positionCamera()}});
 canvas.addEventListener('pointerup',event=>{if(drag&&!drag.moved&&!event.altKey){
  const clicked=model().objects.find(o=>o.id===drag.id);
  const door=clicked?.attachTo?model().objects.find(o=>o.id===clicked.attachTo):clicked;
  if(door&&(door.foldRoot||doorOpening(door)||sharedSwingConfig(door)))toggleDoor(door.id);
 }
 if(drag?.mode==='move'&&drag.moved){
  const o=model().objects.find(v=>v.id===drag.id);
  if(drag.linkedPreview){
   if(drag.linkedPosition&&!drag.linkedPreview.error){
    const result=commitLinkedPanelDrag(drag.linkedPreview,drag.linkedPosition,model().objects,magnetic);
    if(!result.ok)toast(result.error);
    if(!result.ok||result.unchanged)drawScene();
   }
   drag=null;return;
  }
  if(o?.technicalSpec){
   if(drag.technicalPosition){
    const error=moveTechnicalAccessory(o,drag.technicalPosition);
    if(error)toast(error);
   }
  }else if(o)magnetic(o);
  refresh(true);
 }
 drag=null;
 });
 canvas.addEventListener('pointercancel',()=>{if(drag?.technicalPosition||drag?.linkedPosition)drawScene();else if(drag?.mode==='move'&&drag.moved&&drag.recorded)refresh(true);drag=null;});
canvas.addEventListener('wheel',e=>{e.preventDefault();orbit.dist=Math.max(250,Math.min(70000,orbit.dist*(e.deltaY>0?1.1:.9)));positionCamera()},{passive:false});
 const active=()=>V?.studio&&V.renderer===renderer&&!V.contextLost&&document.contains(canvas);
 const scheduler=createStudioFrameScheduler(fn=>requestAnimationFrame(fn),id=>cancelAnimationFrame(id),active,dt=>{
  if(V.sceneRebuildPending)drawScene();
  const rect=canvas.parentElement.getBoundingClientRect(),w=Math.max(1,Math.floor(rect.width)),h=Math.max(1,Math.floor(rect.height));
  if(canvas.width!==Math.round(w*renderer.getPixelRatio())||canvas.height!==Math.round(h*renderer.getPixelRatio())){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  previewDoors(dt);updateSharedCollisionOverlay();renderer.render(scene,camera);
  return [...doorPreviews.values()].some(state=>state.value!==state.target);
 });
 V.frameScheduler=scheduler;
 const onContextLost=event=>{
  if(V?.renderer!==renderer)return;
  event.preventDefault();
  V.contextLost=true;
  setStudioRenderNotice('Il contesto grafico WebGL è stato interrotto. Il progetto è ancora disponibile in CAD 2D.');
 };
 const onContextRestored=()=>{
  if(V?.renderer!==renderer)return;
  V.contextLost=false;
  setStudioRenderNotice();
  scheduler.invalidate();
 };
 canvas.addEventListener('webglcontextlost',onContextLost);
 canvas.addEventListener('webglcontextrestored',onContextRestored);
 V.removeContextListeners=()=>{canvas.removeEventListener('webglcontextlost',onContextLost);canvas.removeEventListener('webglcontextrestored',onContextRestored);};
 if(typeof ResizeObserver==='function'){V.resizeObserver=new ResizeObserver(()=>scheduler.invalidate());V.resizeObserver.observe(canvas.parentElement)}
 const onResize=()=>scheduler.invalidate();window.addEventListener('resize',onResize);V.removeResizeListener=()=>window.removeEventListener('resize',onResize);
 scheduler.invalidate();
}
function select(id){U.selected=id;highlight();renderProps();renderSidebar()}
function add(kind){if(['wall','floor','stair','balcony'].includes(kind))return toast('Gli elementi ambientali sono definiti dal modello');remember();let data={glass:[1000,1700,10],wall:[1900,2300,150],floor:[2000,90,1500],stair:[950,50,285],balcony:[2600,130,1100],profile:[50,1200,35],mirror:[800,1400,6]}[kind]||[900,1200,10],o=object(kind,{glass:'Lastra',wall:'Muro',floor:'Pavimento',stair:'Gradino',balcony:'Balcone',profile:'Profilo',mirror:'Specchio'}[kind],0,data[1]/2,0,...data);if(['wall','floor','balcony','stair'].includes(kind))o.finish=kind==='stair'?'wood':kind==='floor'?'stone':'concrete';model().objects.push(o);U.selected=o.id;refresh(true)}
function accessory(kind){let owner=model().objects.find(o=>o.id===U.selected&&['glass','mirror'].includes(o.kind));if(!owner)return toast('Seleziona prima un vetro');remember();let o=object('accessory',kind,owner.x+owner.w*.28,owner.y,owner.z+owner.d/2+25,50,kind==='maniglia'?220:65,35,{accessoryType:kind,attachTo:owner.id});model().objects.push(o);U.selected=o.id;refresh(true)}
// Plan a complete resize before changing any project objects.
function planTechnicalResize(panel){
 const parts=model().objects.filter(o=>o.attachTo===panel.id&&o.technicalSpec);
 const excluded=new Set(parts.map(o=>o.id)),pending=[];
 for(const o of parts){
  const next={...o},edge=o.mountEdge,ref=o.verticalAnchor;
  const horizontal=['left','right'].includes(edge),vertical=['bottom','top'].includes(edge);
  if(horizontal||vertical){
   const far=edge==='right'||edge==='top',axis=horizontal?0:1;
   const coords=(o.technicalSpec.cutouts||[]).flat().map(p=>p[axis]);
   const extent=coords.length?(far?Math.max(...coords):Math.min(...coords)):0;
   next[horizontal?'localX':'localY']=cutCoordinate((far?(horizontal?panel.w:panel.h):0)-extent);
  }
  if(!vertical&&ref){
   if(ref.edge==='uniform'&&panel.h<=ref.top+ref.bottom)return {error:'Lastra troppo bassa per mantenere le distanze dai bordi'};
   next.localY=cutCoordinate(ref.edge==='uniform'?ref.bottom+(panel.h-ref.bottom-ref.top)*ref.fraction:ref.edge==='top'?panel.h-ref.distance:ref.distance);
  }
  if(![next.localX,next.localY].every(Number.isFinite)||next.localX<0||next.localX>panel.w||next.localY<0||next.localY>panel.h)return {error:o.name+' · fissaggio fuori dall’ingombro'};
  const error=technicalPatternValid(panel,o.technicalSpec,next.localX,next.localY,excluded,pending);
  if(error)return {error:o.name+' · '+error};
  pending.push({...next,id:null,sourceId:o.id});
 }
 try{
  const outline=technicalGlassShape(panel,[],excluded,pending);
  const check=window.VSGeometry.validate(outline.outline,technicalHoles(panel,excluded,pending));
  if(!check.ok)return {error:check.error};
 }catch(e){return {error:e.message}}
 return {pending};
}
function resizePanelDimension(o,key,value){
 const candidate=structuredClone(o),axis=key==='w'?0:1,coordinate=axis===0?'x':'y',ratio=value/o[key];
 if(!Number.isFinite(ratio)||ratio<=0||value>30000)return {error:'Dimensione non valida (massimo 30000 mm)'};
 candidate[key]=value;
 const base=o.shape?.length>=3?o.shape:[[0,0],[o.w,0],[o.w,o.h],[0,o.h]];
 const scale=points=>points.map(p=>p.map((v,i)=>i===axis?mm(v*ratio):v));
 candidate.shape=scale(base);
 if(candidate.cadProfile?.points){
  if(candidate.cadProfile.bulges?.some(v=>Math.abs(v)>1e-9))return {error:'Ridimensionamento di archi: modifica la sagoma nel CAD 2D'};
  if(candidate.cadProfile.constraints?.length)return {error:'Sagoma con vincoli: modifica le quote nel CAD 2D'};
  candidate.cadProfile.points=scale(candidate.cadProfile.points);
 }
 const points=candidate.cadProfile?.points||candidate.shape,bulges=candidate.cadProfile?.bulges||[];
 try{
  candidate.holes=(candidate.holes||[]).map(h=>{
   if(h.edgePlacement)return window.VSGeometry.locateFromEdges(points,bulges,h,h.edgePlacement);
   if(h.patternId&&h.patternIndex!==0)return h;
   return {...h,[coordinate]:mm(h[coordinate]*ratio)};
  });
  for(const source of candidate.holes.filter(h=>h.patternId&&h.patternIndex===0)){
   if(!source.pattern)throw Error('Serie collegata senza configurazione');
   const copies=window.VSGeometry.duplicateHoles(points,bulges,{...source,r:source.pattern.diameter/2},source.pattern);
   const members=candidate.holes.filter(h=>h.patternId===source.patternId&&h.patternIndex>0);
   if(members.length!==copies.length||new Set(members.map(h=>h.patternIndex)).size!==members.length)throw Error('Serie collegata incompleta');
   for(const member of members){const copy=copies[member.patternIndex-1];if(!copy)throw Error('Indice serie non valido');Object.assign(member,copy)}
  }
 }catch(e){return {error:e.message}}
 const plan=planTechnicalResize(candidate);if(plan.error)return plan;
 return {candidate,pending:plan.pending};
}
function edit(id,key,val){
 const o=model().objects.find(o=>o.id===id);if(!o)return;
 if(['w','h','d','x','y','z','rx','ry','rz'].includes(key)&&sharedFittings(id).length)return toast('Lastra con cerniera condivisa: scollega il secondo lato prima di modificare le quote');
 if((o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding||o.stairGenerated)&&['w','h','d','x','y','z','rx','ry','rz'].includes(key))return toast('Lastra vincolata: modifica misure e posizione dal CAD guidato del modello');
 if(isFixedEnvironment(o)){if(key!=='environmentColor'||!/^#[0-9a-f]{6}$/i.test(String(val)))return toast('Elemento fisso: puoi modificare solo il colore');remember();o.environmentColor=val;refresh(true);return true;}
 if((o.curve||o.trayRadius)&&['w','h','d','x','y','z','rx','ry','rz'].includes(key))return toast('Modifica le misure partendo dal modello semicircolare');
 const textField=key==='name'||key==='metalFinish';
 const value=textField?val:N(val),oldValue=o[key];
 if(key==='metalFinish'&&!Object.hasOwn(metalFinishes,value))return toast('Finitura ferramenta non valida');
 if(!textField&&!Number.isFinite(value))return toast('Valore numerico non valido');
 if(key==='mountScale'&&(value<.1||value>100000))return toast('La scala GLB deve essere tra 0,1% e 100000%');
 if(['w','h','d'].includes(key)&&value<=0)return toast('La dimensione deve essere maggiore di zero');
 if(key==='name'&&(!value||!String(value).trim()))return toast('Inserisci un nome valido');
 if(o.technicalSpec&&['x','y','z'].includes(key)){
  const error=moveTechnicalAccessory(o,{...o,[key]:value});
  refresh(true);
  if(error)toast(error);
  return;
 }
 const panel=['glass','mirror'].includes(o.kind);
 if(panel&&['x','y','z','rx','ry','rz'].includes(key)){
  if(value===oldValue)return true;
  const pose=Object.fromEntries(['x','y','z','rx','ry','rz'].map(k=>[k,k===key?value:N(o[k])]));
  const result=assemblyTransform(id,pose);if(!result.ok){toast(result.error);return false}return true;
 }
 if(o.technicalSpec&&['rx','ry','rz'].includes(key)){toast('Rotazione vincolata alla lastra: usa le regolazioni di montaggio');return false}
 if(panel&&['w','h'].includes(key)){
  if(value===oldValue)return true;
  const plan=resizePanelDimension(o,key,value);
  if(plan.error){toast(plan.error);return false}
  remember();Object.assign(o,plan.candidate);
  for(const next of plan.pending){const part=model().objects.find(p=>p.id===next.sourceId);part.localX=next.localX;part.localY=next.localY;linkedAccessoryPosition(part)}
  refresh(true);return true;
 }
 if(panel&&key==='d'&&value!==oldValue&&model().objects.some(p=>p.attachTo===o.id)){toast('Spessore protetto: verifica la compatibilità degli accessori collegati');return false}
 remember();o[key]=value;
 if((key==='w'||key==='h')&&o.shape?.length>=3){
  const idx=key==='w'?0:1,ratio=value/Math.max(1,oldValue);
  o.shape=o.shape.map(p=>p.map((v,i)=>i===idx?mm(v*ratio):v));
  if(o.cadProfile?.points){
   o.cadProfile.points=o.cadProfile.points.map(p=>p.map((v,i)=>i===idx?mm(v*ratio):v));
   const sampled=window.VSGeometry.tessellateProfile(o.cadProfile.points,o.cadProfile.bulges||[],.35);
   const check=window.VSGeometry.validate(sampled,o.holes||[]);
   if(check.ok)o.shape=sampled;else delete o.cadProfile;
  }
  o.holes=(o.holes||[]).map(h=>({...h,[idx===0?'x':'y']:mm(h[idx===0?'x':'y']*ratio)}));
 }

 if(['x','y','z'].includes(key)&&['glass','mirror'].includes(o.kind))for(const item of model().objects){if(item.attachTo===o.id)item[key]=mm(N(item[key])+(value-N(oldValue)))}
 refresh(true);
 return true;
}
function duplicate(){let o=model().objects.find(o=>o.id===U.selected);if(!o)return;if(['glass','mirror'].includes(o.kind)){const result=cadManagePanel('duplicate',o.id);if(!result.ok)toast(result.error);return result.ok;}if(o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding||o.stairGenerated)return toast('Modifica il numero di lastre o borchie dal CAD guidato del modello');if(isFixedEnvironment(o))return toast('Elemento fisso del modello');if(o.technicalSpec)return toast('Per duplicare una lavorazione tecnica, seleziona la lastra e inserisci una nuova istanza dalla libreria');remember();let copy=structuredClone(o);copy.id=uid();copy.x+=140;copy.name+=' (copia)';model().objects.push(copy);U.selected=copy.id;refresh(true)}
function remove(){if(!U.selected)return;const selected=model().objects.find(o=>o.id===U.selected);if(selected&&['glass','mirror'].includes(selected.kind)){if(model().objects.some(o=>mountOnPanel(o,selected.id))&&!confirm('Eliminare anche tutti gli accessori collegati alla lastra?'))return false;const result=cadManagePanel('delete',selected.id,{confirmLinked:true});if(!result.ok)toast(result.error);return result.ok;}if(model().objects.some(o=>o.id===U.selected&&(o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding||o.stairGenerated)))return toast('Modifica il numero di lastre o borchie dal CAD guidato del modello');if(isFixedEnvironment(model().objects.find(o=>o.id===U.selected)))return toast('Elemento fisso del modello');const tree=assemblyDeletionIds(model().objects,U.selected);if(tree.error)return toast(tree.error);if(tree.ids.size>1&&!confirm('Eliminare anche tutti gli elementi collegati?'))return false;remember();model().objects=model().objects.filter(o=>!tree.ids.has(o.id));U.selected=null;refresh(true);return true}
function applyModernScene(){remember();for(const o of model().objects){if(o.kind==='wall')o.environmentColor='#b7b7b7';if(['floor','balcony'].includes(o.kind))o.environmentColor='#c3bcae';if(o.kind==='stair')o.environmentColor='#b88c64'}refresh(true)}
function finish(f){let o=model().objects.find(o=>o.id===U.selected);if(!isFixedEnvironment(o))return toast('Seleziona un elemento ambientale');const color=architecturalFinishes.find(([key])=>key===f)?.[2];if(color)edit(o.id,'environmentColor',color)}
function shapeEditor(){
 const panel=selectedPanel()||glassPanels()[0];
 if(!panel)return toast('Aggiungi una lastra per aprire il CAD 2D');
 openCad(panel.id,U.selected===panel.id?null:U.selected);
}
function deliveryRevision(){
 const p=S.current;
 return p?.id&&Number.isInteger(p.revision)&&projectSignature()===savedProjectState?`Revisione ${p.revision}`:'Bozza';
}
function deliveryFilename(){
 return safeFile(S.current.title)+(deliveryRevision()==='Bozza'?'-bozza':'-r'+S.current.revision);
}
function productionTrace(approved=null){
 const project=S.current||{},revisionLabel=approved?'Revisione approvata '+approved.revision:deliveryRevision();
 return {projectId:approved?.projectId??project.id??null,jobId:approved?.jobId??null,approvedAt:approved?.approvedAt??null,revisionLabel,revision:approved?.revision??(revisionLabel==='Bozza'?null:project.revision??null)};
}
function productionTraceText(trace,panel=null){
 return [trace.revisionLabel,trace.projectId&&'Progetto ID: '+trace.projectId,trace.jobId&&'Commessa ID: '+trace.jobId,trace.approvedAt&&'Approvato il: '+trace.approvedAt,panel&&'Lastra ID: '+panel.id].filter(Boolean).join(' · ');
}
function productionTraceFilename(approved=null,index=null){
 const trace=productionTrace(approved),safe=v=>String(v).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,48);
 const base=approved?safeFile(approved.title).slice(0,50)+'-r'+approved.revision:deliveryFilename();
 return base+(trace.projectId?'-p'+safe(trace.projectId):'')+(trace.jobId?'-j'+safe(trace.jobId):'')+(index===null?'':'-lastra-'+(index+1));
}
function productionTraceDxf(trace){
 return Object.entries(trace).filter(([k,v])=>v!==null&&v!==undefined).flatMap(([k,v])=>['999','VetroStudio '+k+'='+JSON.stringify(v)]);
}
function productionFittingTrace(part){
 return [part.technicalCode||part.name,'ID '+part.id,part.sharedMount?'lato '+(part.secondary?'B':'A'):null,part.technicalUpdatedAt?'scheda '+part.technicalUpdatedAt:null].filter(Boolean).join(' · ');
}
function panelDeliveryIssue(panel,production=false){
 if(panel.curve)return 'Lastra curva: mancano gli elaborati piani';
 try{
  for(const part of sharedFittings(panel.id)){const next=sharedMountPlan(part,part.sharedMount.panelId,part.sharedMount.gap,part.sharedMount.confirmed);if(!next.ok)return next.error;if(JSON.stringify(next.mount)!==JSON.stringify(part.sharedMount))return 'Collegamento condiviso incoerente: scollega e riconfigura la cerniera';}
  const shape=technicalGlassShape(panel),holes=technicalHoles(panel);
  const result=window.VSGeometry.validate(shape.outline,holes,shape.voids);
  if(!result.ok)return result.error;
  if(production){for(const h of holes)if(h.type==='slot')window.VSGeometry.slotProfile(h);const issue=productionIssue(productionReport(panel,shape,holes));if(issue)return issue;}
  for(const part of panelMounts(panel.id)){
   const error=technicalPatternValid(panel,part.technicalSpec,part.localX,part.localY,part.id);
   if(error)return part.name+' · '+error;
  }
 }catch(e){return e.message;}
 return null;
}
// Validate the full saved attachment graph before issuing any manufacturing file.
function projectAssemblyIssue(objects=model().objects){
 const byId=new Map(),done=new Set();
 const glass=o=>o&&['glass','mirror'].includes(o.kind);
 const name=o=>String(o?.name||o?.id||'Elemento');
 for(const o of objects){
  if(typeof o?.id!=='string'||!o.id||byId.has(o.id))return 'Identificativo elemento mancante o duplicato: '+name(o);
  byId.set(o.id,o);
 }
 for(const o of objects){
  const parent=byId.get(o.attachTo);
  if(o.attachTo&&!parent)return name(o)+' · Collegamento a elemento mancante';
  if(o.kind==='accessory'&&o.technicalSpec&&!glass(parent))return name(o)+' · Ferramenta tecnica senza lastra di riferimento';
  if(o.sharedMount&&(!glass(parent)||!glass(byId.get(o.sharedMount.panelId))||o.attachTo===o.sharedMount.panelId))return name(o)+' · Collegamento condiviso non valido';
  if(done.has(o.id))continue;
  const path=new Set();let next=o;
  while(next&&!done.has(next.id)){
   if(path.has(next.id))return name(next)+' · Collegamento ciclico nell’assemblaggio';
   path.add(next.id);next=byId.get(next.attachTo);
  }
  for(const id of path)done.add(id);
 }
 return null;
}
function productionReport(panel,shape=technicalGlassShape(panel),holes=technicalHoles(panel),draftProfile=null){
 const scope=panel.productionProfile?.scope;
 if(panel.productionProfile&&(!scope||scope.thickness!==panel.d||scope.material!==cadMaterial(panel)))throw Error('Materiale o spessore diverso dal profilo produzione: riconferma i limiti');
 const cuts=technicalCutouts(panel),base=draftProfile||panel.cadProfile;
 if(base){
  const original=draftProfile?shape.outline:panel.shape||[[0,0],[panel.w,0],[panel.w,panel.h],[0,panel.h]];
  const check=window.VSGeometry.profileConsistency(original,base);if(!check.ok)throw Error(check.error);
 }
 const arcCount=profile=>(profile?.bulges||[]).filter(b=>Math.abs(b)>1e-9).length;
 // Reuse the exact same profile construction as DXF. Arcs affected by
 // polygon clipping may not be restorable: flag them, never imply precision.
 const profiles={
  outline:!shape.edgeNotch&&base?base:technicalContourProfile(panel,shape.outline),
  voids:shape.voids.map(p=>technicalContourProfile(panel,p)),
  cuts:cuts.map(p=>technicalContourProfile(panel,p))
 };
 const originalCount=panelMounts(panel.id).reduce((n,p)=>n+(p.technicalSpec?.exactPaths||[]).reduce((m,path)=>m+arcCount(path),0),0);
 const restoredCount=arcCount(profiles.outline)+profiles.voids.reduce((n,p)=>n+arcCount(p),0);
 const cutCount=profiles.cuts.reduce((n,p)=>n+arcCount(p),0);
 const technicalRestored=restoredCount-(!shape.edgeNotch&&base?arcCount(base):0);
 const approximate=!!(shape.edgeNotch&&arcCount(base)||originalCount>technicalRestored||originalCount>cutCount);
 const report=window.VSGeometry.productionCheck(shape,holes,cuts,panel.productionProfile,approximate,profiles);
 return {...report,exactArcs:restoredCount,cutPolys:cuts,profiles,bounds:window.VSGeometry.profileBounds(profiles.outline),library:panel.productionProfile?.library||null};
}
function productionIssue(report){
 const issue=report.issues[0];if(!issue)return null;
 return issue.where+' · '+window.VSGeometry.productionFields[issue.key]+': '+(issue.toleranceConflict?'rischio di contatto o chiusura con tolleranze':issue.conflict?'contatto o intersezione':issue.value.toFixed(3)+' mm, '+(issue.direction==='max'?'massimo':'minimo')+' '+issue.limit+' mm')+(issue.allowance?' (nominale '+issue.nominal.toFixed(3)+' mm)':'');
}
let deliveryReview;
function productionMarkup(report){
 if(!report)return '<p class="small">Controllo distanze non disponibile.</p>';
 const labels=window.VSGeometry.productionFields;
 const rows=Object.entries({...report.minima,...report.maxima}).map(([key,m])=>{
  const limit=report.profile?.limits[key],failed=report.failedKeys.includes(key);
  return `<tr><td>${esc(labels[key])}<br><small>${esc(m.where)}</small></td><td>${m.value.toFixed(3)}${m.allowance?' <small>(nominale '+m.nominal.toFixed(3)+')</small>':''}</td><td>${limit==null?'—':(window.VSGeometry.productionUpperLimit(key)?'≤ ':'≥ ')+limit}</td><td>${failed?'Non conforme':limit==null?'Non impostato':report.approximate?'Indicativo · entro limite':'Entro limite'}</td></tr>`;
 }).join('');
 const missing=report.unconfigured.length;
 const b=report.bounds,dimension=n=>Number(n.toFixed(3));
 const toleranceSummary=report.tolerances?'<p class="small"><strong>Tolleranze bilaterali (mm):</strong> '+Object.entries(window.VSGeometry.productionToleranceFields).map(([k,label])=>esc(label)+': '+(report.tolerances[k]==null?'non valutata':'± '+report.tolerances[k])).join(' · ')+'. Le misure critiche includono il caso sfavorevole; il tracciato resta nominale. Scostamenti non impostati e variazioni angolari non verificati.</p>':'';
 return `${b?'<p class="small">Ingombro del tracciato esportabile: '+dimension(b.width)+' × '+dimension(b.height)+' mm · X min '+dimension(b.minX)+' · Y min '+dimension(b.minY)+' mm</p>':''}<p class="small">${report.profile?(report.library?.name?'Profilo: '+esc(report.library.name)+' · ':'')+'Riferimento: '+esc(report.profile.reference):'Nessun profilo produzione impostato: solo controllo geometrico.'}${report.approximate?' · Alcuni archi non ricostruibili esattamente: verifica manuale obbligatoria.':report.exactArcs?' · Distanze analitiche sugli archi esportati.':''}</p>
 ${toleranceSummary}
 ${rows?`<div style="overflow:auto"><table style="width:100%;font-size:12px"><thead><tr><th>Controllo</th><th>Misura critica (mm)</th><th>Limite mm</th><th>Esito</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="small">Nessuna lavorazione da misurare.</p>'}
 ${missing&&report.profile?'<p class="small">Alcuni controlli non hanno un limite configurato.</p>':''}
 ${report.issues.length?`<p class="danger">${report.issueCount} conflitti o limiti non rispettati. Correggi le lavorazioni prima di esportare.</p><ul>${report.issues.slice(0,8).map(i=>`<li>${esc(i.where)} · ${esc(labels[i.key])}: ${i.toleranceConflict?'rischio con tolleranze':i.conflict?'contatto/intersezione':i.value.toFixed(3)+' mm / '+(i.direction==='max'?'massimo ':'minimo ')+i.limit+' mm'}</li>`).join('')}</ul>`:''}`;
}
function editProductionProfile(index){
 const review=deliveryReview,item=review?.panels.find(p=>p.index===index);if(!item||review.signature!==projectSignature())return;
 const panel=item.panel,profile=item.metric?.profile||panel.productionProfile,fields=window.VSGeometry.productionFields,toleranceFields=window.VSGeometry.productionToleranceFields;
 const owner=!S.me?.staffRole||S.me.staffRole==='titolare';
 openModal(`<div class="vsProduction"><h3>Limiti produzione · ${esc(panel.name)}</h3><p class="small">Inserisci esclusivamente i limiti concordati con la vetreria per questo materiale e spessore (${N(panel.d)} mm). Lascia vuoti quelli non definiti. Gli ingombri massimi X/Y rispettano gli assi del tracciato esportato; nessuna rotazione automatica della lastra. Lo scasso aperto è parte del contorno; la distanza tra scassi usa i poligoni originali anche se sporgono dalla lastra (controllo conservativo).</p><form id="vsProductionForm"><section class="panel"><strong>Profili della vetreria</strong><p class="small">Solo profili di pari materiale e spessore. Applicare un profilo copia i limiti nella commessa: le revisioni precedenti non cambiano.</p><label>Profilo salvato<select class="field" id="vsProductionLibrary"><option value="">Caricamento…</option></select></label><p class="small" id="vsProductionLibraryStatus" role="status"></p>${owner?'<label>Nome nuovo profilo<input class="field" id="vsProductionTemplateName" maxlength="120" placeholder="Es. Vetro 10 mm · officina A"></label><button type="button" class="btn" id="vsProductionTemplateSave">Salva nuovo profilo in libreria</button><button type="button" class="btn" id="vsProductionTemplateArchive" disabled>Archivia profilo selezionato</button>':''}</section><label>Riferimento tecnico<input class="field" name="reference" maxlength="240" required value="${esc(profile?.reference||'')}"></label><div class="vsFieldGrid">${Object.entries(fields).map(([k,label])=>`<label>${esc(label)} (mm)<input type="number" step="0.001" min="${window.VSGeometry.productionUpperLimit(k)?.001:0}" max="${window.VSGeometry.productionLimitMax(k)}" name="${k}" class="field" value="${Number.isFinite(profile?.limits?.[k])?profile.limits[k]:''}"></label>`).join('')}</div><h4>Tolleranze di lavorazione</h4><p class="small">Scostamenti bilaterali massimi dichiarati dalla vetreria. Il controllo usa il caso sfavorevole senza alterare quote e file CNC. Lascia vuoti i valori non valutati (non contribuiscono al calcolo); non sono considerate variazioni angolari.</p><div class="vsFieldGrid">${Object.entries(toleranceFields).map(([k,label])=>`<label>${esc(label)} (± mm)<input type="number" step="0.001" min="0" max="${window.VSGeometry.productionToleranceMax}" name="tol_${k}" class="field" value="${Number.isFinite(profile?.tolerances?.[k])?profile.tolerances[k]:''}"></label>`).join('')}</div><label><input type="checkbox" name="all"> Applica anche alle lastre di pari materiale e spessore nel controllo aperto</label><p class="danger" id="vsProductionError" role="status"></p><div class="actions"><button type="submit" class="btn primary">Salva limiti</button><button type="button" class="btn" id="vsProductionClear">Rimuovi limiti da questa lastra</button><button type="button" class="btn" onclick="VS.backToReview()">Annulla</button></div></form></div>`);
 const form=$id('vsProductionForm');if(!form)return;
 const library=$id('vsProductionLibrary'),libraryStatus=$id('vsProductionLibraryStatus'),archive=$id('vsProductionTemplateArchive');
 let templates=new Map(),loaded=null,busy=false;
 const active=()=>form.isConnected&&deliveryReview===review&&review.signature===projectSignature();
 const context=()=>({material:cadMaterial(panel),thickness:panel.d});
 const status=msg=>{if(active())libraryStatus.textContent=msg};
 const readForm=()=>{const f=form.elements,limits=Object.fromEntries(Object.keys(fields).map(k=>[k,f[k].value===''?null:f[k].valueAsNumber]));const tolerances=Object.fromEntries(Object.keys(toleranceFields).map(k=>[k,f['tol_'+k].value===''?null:f['tol_'+k].valueAsNumber]));return window.VSGeometry.productionProfile({version:1,reference:f.reference.value,limits,tolerances})};
 const refreshLibrary=async(selected='')=>{
  try{
   const response=await api('/production-profiles');if(!active())return;
   const scope=context();templates=new Map((response.items||[]).filter(p=>p.material===scope.material&&p.thickness===scope.thickness).map(p=>[p.id,p]));
   library.replaceChildren(new Option('Seleziona un profilo…',''));
   for(const p of templates.values())library.add(new Option(p.name+' · '+p.profile.reference,p.id));
   library.value=templates.has(selected)?selected:'';if(archive)archive.disabled=!library.value;
   status(templates.size?templates.size+' profili compatibili.':'Nessun profilo compatibile salvato.');
  }catch(e){if(active()){library.replaceChildren(new Option('Libreria non disponibile',''));status(e.message)}}
 };
 library.onchange=()=>{
  const entry=templates.get(library.value);loaded=null;if(archive)archive.disabled=!entry;
  if(!entry)return;
  try{const p=window.VSGeometry.productionProfile(entry.profile);form.elements.reference.value=p.reference;for(const k of Object.keys(fields))form.elements[k].value=p.limits[k]??'';for(const k of Object.keys(toleranceFields))form.elements['tol_'+k].value=p.tolerances?.[k]??'';loaded=entry;status('Profilo caricato: salva i limiti per applicarlo alla commessa.')}catch(e){status(e.message)}
 };
 if(owner){
  const save=$id('vsProductionTemplateSave');
  save.onclick=async()=>{if(busy||!active())return;try{
   const name=$id('vsProductionTemplateName').value.trim(),profile=readForm();if(!name)throw Error('Indica il nome del nuovo profilo');
   busy=true;save.disabled=true;if(archive)archive.disabled=true;
   const r=await api('/production-profiles','POST',{name,...context(),profile});
   if(!active())return;await refreshLibrary(r.id);if(!active())return;loaded=templates.get(r.id)||null;status('Profilo salvato in libreria. Salva i limiti per applicarlo alla commessa.');
  }catch(e){status(e.message)}finally{busy=false;if(active()){save.disabled=false;archive.disabled=!library.value}}};
  archive.onclick=async()=>{const entry=templates.get(library.value);if(!entry||busy||!active()||!confirm('Archiviare il profilo “'+entry.name+'”? Le commesse esistenti non cambieranno.'))return;
   try{busy=true;archive.disabled=true;save.disabled=true;await api('/production-profiles/'+encodeURIComponent(entry.id),'DELETE');if(!active())return;loaded=null;await refreshLibrary();status('Profilo archiviato. I limiti inseriti nel modulo restano modificabili.')}
   catch(e){status(e.message)}finally{busy=false;if(active()){save.disabled=false;archive.disabled=!library.value}}};
 }
 refreshLibrary();
 const apply=(value,all=false)=>{
  if(review.signature!==projectSignature())return toast('Commessa modificata: riapri il controllo');
  remember();
  for(const p of review.panels.map(p=>p.panel).filter(p=>p===panel||all&&p.kind===panel.kind&&p.d===panel.d&&cadMaterial(p)===cadMaterial(panel))){
   if(value)p.productionProfile={...structuredClone(value),scope:{thickness:p.d,material:cadMaterial(p)}};else delete p.productionProfile;
  }
  refresh(false);reviewDelivery(review.format,review.panelId);
 };
 form.onsubmit=e=>{e.preventDefault();try{const value=readForm(),source=loaded||panel.productionProfile?.library;
  if(source){const prior=loaded?window.VSGeometry.productionProfile(loaded.profile):window.VSGeometry.productionProfile(panel.productionProfile);
   if(JSON.stringify(prior)===JSON.stringify(value)&&(loaded?loaded.material===context().material&&loaded.thickness===context().thickness:panel.productionProfile?.scope?.material===context().material&&panel.productionProfile?.scope?.thickness===context().thickness))value.library={id:source.id,name:source.name};}
  apply(value,form.elements.all.checked)}catch(err){$id('vsProductionError').textContent=err.message}};
 $id('vsProductionClear').onclick=()=>apply(null);
}
function downloadProductionReport(){
 const review=deliveryReview;if(!review||review.signature!==projectSignature())return toast('Riapri il controllo della commessa');
 const sections=review.panels.map(({panel,metric,issue,index})=>`<section><h2>Lastra ${index+1} · ${esc(panel.name)}</h2><p>${esc(productionTraceText(productionTrace(),panel))}</p><p>Dimensioni nominali: ${N(panel.w)} × ${N(panel.h)} × ${N(panel.d)} mm</p>${issue?'<p class="danger">'+esc(issue)+'</p>':''}${productionMarkup(metric)}</section>`).join('');
 const html=`<!doctype html><html lang="it"><meta charset="utf-8"><title>Rapporto controllo lavorazioni</title><style>body{font:14px system-ui;max-width:900px;margin:24px auto;padding:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:8px;text-align:left}.danger{color:#a32222}section{margin:24px 0;break-inside:avoid}@media print{button{display:none}}</style><h1>Controllo lavorazioni · ${esc(S.current.title)}</h1><p>${esc(productionTraceText(productionTrace()))} · Quote in mm. Limiti dichiarati dalla vetreria, non certificazione. Gli archi conservati nel profilo sono controllati analiticamente; quelli non ricostruibili sono approssimati. Gli scassi sporgenti sono controllati conservativamente.</p>${review.assemblyIssue?'<p class="danger">Assemblaggio: '+esc(review.assemblyIssue)+'</p>':''}${sections}<button onclick="window.print()">Stampa / salva PDF</button></html>`;
 download('controllo-lavorazioni-'+productionTraceFilename()+'.html',html,'text/html;charset=utf-8');
}
function reviewMarkup(review){
 const {panels,format,panelId,library,error}=review;
 const blocked=!!review.assemblyIssue||panels.some(p=>p.issue);
 const label={pdf:'Apri preventivo',workshop:'Scarica scheda',dxf:'Scarica DXF',dwg:'Scarica DWG'}[format];
 const revision=deliveryRevision();
 const cards=panels.map(({panel,index,parts,issue,metric})=>`<section class="panel">
 <strong>Lastra ${index+1} · ${esc(panel.name)}</strong>
 <p>Dimensioni nominali: ${panel.w} × ${panel.h} × ${panel.d} mm · ${technicalHoles(panel).length} forature/asole · ${parts.reduce((n,p)=>n+(p.technicalSpec.cutouts?.length||0),0)} scassi</p>
 ${issue?`<p class="danger">${esc(issue)}</p>`:''}
 ${parts.length?`<ul>${parts.map(part=>{
  const row=library?.find(o=>o.id===part.technicalId);
  const compare=row?.status==='approved'&&!part.sharedMount;
  const newer=compare&&row.updated_at!==part.technicalUpdatedAt;
  const key=review.parts.indexOf(part.id);
  return `<li>${esc(part.technicalCode||part.name)} · Y ${N(part.localY)} mm
   <button class="btn" onclick="VS.reviewInspect(${index},${key})">Apri in 2D</button>
   ${library&&!row?'<span class="small">Scheda non disponibile</span>':row?.status==='draft'?'<span class="small">Scheda in bozza</span>':compare?`<button class="btn" onclick="VS.compareFitting(${key})">${newer?'Confronta revisione':'Confronta scheda'}</button>`:''}</li>`;
 }).join('')}</ul>`:''}
 <details ${metric?.issues.length||metric?.approximate?'open':''}><summary>Distanze e limiti di produzione</summary>${productionMarkup(metric)}</details>
 <button class="btn" onclick="VS.editProductionProfile(${index})" ${panel.curve?'disabled':''}>Configura limiti</button>
 <button class="btn" onclick="VS.reviewInspect(${index})" ${panel.curve?'disabled':''}>Controlla lastra in 2D</button>
 </section>`).join('');
 return `<div class="vsDelivery"><h3>Controllo commessa</h3><p>${esc(revision)}${revision==='Bozza'?' · Salva la commessa per assegnare la revisione.':''}</p>
 ${review.assemblyIssue?`<p class="danger">Assemblaggio: ${esc(review.assemblyIssue)}</p>`: ''}
 ${error?`<p class="small">${esc(error)}</p>`:!library&&review.parts.length&&commercialFeature('technical')?'<p class="small">Verifica Libreria tecnica in corso…</p>':''}
 ${cards}
 <div class="actions">
 <button class="btn" onclick="VS.downloadProductionReport()">Scarica rapporto controlli</button>
 ${revision==='Bozza'?'<button class="btn" onclick="VS.saveDelivery()">Salva revisione</button>':''}
 ${label?`<button class="btn primary" onclick="VS.finishDelivery()" ${blocked&&format!=='pdf'?'disabled':''}>${label}</button>`:`<button class="btn primary" onclick="VS.reviewDelivery('workshop')">Scheda lavorazioni</button>${commercialFeature('technicalExport')?`<button class="btn" onclick="VS.reviewDelivery('dxf')">DXF commessa</button><button class="btn" onclick="VS.reviewDelivery('dwg')">DWG commessa</button>`:''}`}
 </div></div>`;
}
async function reviewDelivery(format=null,panelId){
 if((S.me?.capabilities?.technicalExport===false||S.me?.capabilities?.enterprise===false)&&(['dxf','dwg'].includes(format)||format==='workshop'&&S.me?.capabilities?.version!==2))return toast('Esportazione tecnica riservata al piano Enterprise');
 const panels=glassPanels().map((panel,index)=>({panel,index})).filter(o=>!panelId||o.panel.id===panelId);
 if(!panels.length&&format!=='pdf')return toast('Nessuna lastra da controllare');
 for(const item of panels){
  item.parts=panelMounts(item.panel.id);
  item.issue=panelDeliveryIssue(item.panel,true);
  try{if(!item.panel.curve)item.metric=productionReport(item.panel)}catch(err){item.issue??=err.message}
 }
 const review={format,panelId,panels,assemblyIssue:projectAssemblyIssue(),parts:panels.flatMap(o=>o.parts.map(p=>p.id)),signature:projectSignature()};
 deliveryReview=review;
 openModal(reviewMarkup(review));
 if(!review.parts.length||!commercialFeature('technical'))return;
 try{review.library=(await api('/technical-accessories')).items||[];}
 catch{review.error='La Libreria tecnica non è disponibile per il confronto.';}
 const root=$id('modal');
 if(deliveryReview===review&&!root.classList.contains('hidden')&&root.querySelector('.vsDelivery')&&!root.querySelector('[data-fitting-compare]'))
  openModal(reviewMarkup(review));
}
function patternSummary(spec){
 const points=(spec.cutouts||[]).flat();
 const dims=spec.sourceDimensions;
 const format=(n)=>Number(n.toFixed(3));
 const extents=points.length?[0,1].map(axis=>format(Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis])))):null;
 const measurements=dims?` · Ø ${dims.diameter} · Interasse ${dims.centerSpacing} · Apertura ${dims.opening} · Profondità ${dims.notchDepth} mm`:extents?` · Ingombro tagli ${extents.join(' × ')} mm`:'';
 return `${spec.holes?.length||0} fori · ${spec.cutouts?.length||0} scassi${measurements}`;
}
async function compareFitting(index){
 const review=deliveryReview;
 const mounted=model().objects.find(o=>o.id===review?.parts[index]);
 if(!mounted)return;
 if(mounted.sharedMount)return toast('Scollega la seconda lastra prima di aggiornare la scheda');
 try{
  const {item}=await api('/technical-accessories/'+encodeURIComponent(mounted.technicalId));
  if(deliveryReview!==review||$id('modal').classList.contains('hidden'))return;
  if(item.status!=='approved')return toast('La nuova scheda deve essere approvata');
  const panel=glassPanels().find(o=>o.id===mounted.attachTo);
  const updated=orientTechnicalItem({...item,cut_spec:JSON.parse(item.cut_spec)},mounted.mountEdge||'free');
  const cuts=updated.cut_spec;
  const edge=mounted.mountEdge;
  const horizontal=['left','right'].includes(edge),vertical=['bottom','top'].includes(edge);
  let {localX:x,localY:y}=mounted;
  if(horizontal||vertical){
   const far=edge==='right'||edge==='top';
   const coords=cuts.cutouts.flat().map(p=>p[horizontal?0:1]);
   const border=coords.length?(far?Math.max(...coords):Math.min(...coords)):0;
   if(horizontal)x=(far?panel.w:0)-border;
   else y=(far?panel.h:0)-border;
  }
  const oldSpec=mounted.technicalSpec;
  const unchanged=JSON.stringify([oldSpec.holes,oldSpec.cutouts,oldSpec.exactPaths])===JSON.stringify([cuts.holes,cuts.cutouts,cuts.exactPaths]);
  review.upgrade={mountedId:mounted.id,updated,x,y};
  openModal(`<div class="vsDelivery" data-fitting-compare><h3>Confronto scheda · ${esc(mounted.name)}</h3>
   <p><strong>In commessa</strong><br>${esc(patternSummary(oldSpec))} · ${eur(mounted.technicalUnitPrice||0)}</p>
   <p><strong>In Libreria tecnica</strong><br>${esc(patternSummary(cuts))} · ${eur(item.price||0)}</p>
   <p>${unchanged?'Geometria coincidente.':'La geometria della nuova scheda è diversa.'}</p>
   <p>Quota proposta · X ${cutCoordinate(x)}, Y ${cutCoordinate(y)} mm</p>
   <div class="actions"><button class="btn" onclick="VS.backToReview()">Torna al controllo</button>
   <button class="btn primary" onclick="VS.applyFittingRevision()">Applica scheda alla commessa</button></div></div>`);
 }catch(e){toast(e.message);}
}
function backToReview(){
 if(deliveryReview)openModal(reviewMarkup(deliveryReview));
}
function applyFittingRevision(){
 const review=deliveryReview;
 if(!review?.upgrade||review.signature!==projectSignature())return;
 const {mountedId,updated,x,y}=review.upgrade;
 const mounted=model().objects.find(o=>o.id===mountedId);
 if(!mounted)return;
 const selection=U.selected;
 U.selected=mounted.attachTo;
 const result=placeTechnicalBatch([{item:updated,x,y,existingId:mounted.id,anchor:mounted.verticalAnchor,upgrade:true}]);
 U.selected=selection;
 if(!result.ok)return toast(result.error);
 retireTechnicalGLB(mounted.technicalId);
 refresh(true);
 reviewDelivery(review.format,review.panelId);
}
function reviewInspect(index,fitting){
 const panel=glassPanels()[index];
 if(!panel||panel.curve)return;
 closeModal();
 window.VSCAD2D.close();
 openCad(panel.id,deliveryReview.parts[fitting]);
}
async function saveDelivery(){
 const review=deliveryReview;
 await saveCurrent();
 if(review===deliveryReview)reviewDelivery(review.format,review.panelId);
}
function finishDelivery(){
 const review=deliveryReview;
 if(!review)return;
 if(review.signature!==projectSignature())return reviewDelivery(review.format,review.panelId);
 if(review.format!=='pdf'&&(projectAssemblyIssue()||review.panels.some(p=>panelDeliveryIssue(p.panel,true))))return reviewDelivery(review.format,review.panelId);
 closeModal();
 if(review.format==='dxf')exportDXF(review.panelId);
 if(review.format==='dwg')exportDXF(review.panelId,'dwg');
 if(review.format==='workshop')exportWorkshopSheet(review.panelId);
 if(review.format==='pdf')exportQuote();
}
function downloadDxf(id=selectedPanel()?.id){return reviewDelivery('dxf',id);}
function downloadDwg(id=selectedPanel()?.id){return reviewDelivery('dwg',id);}

function shapeModal(){
 openModal(`<div class="vsCadHead"><div><h3>Disegno tecnico 2D · Lastra</h3><p class="small">Quote in millimetri. Clicca e trascina un vertice oppure inserisci le coordinate. Doppio clic su un lato per creare un nuovo punto.</p></div></div>
 <div class="vsCadTools"><label>Passo griglia <select id="vsCadGrid" onchange="VS.cadGrid(this.value)"><option value="1">1 mm</option><option value="5">5 mm</option><option value="10" selected>10 mm</option><option value="25">25 mm</option><option value="50">50 mm</option></select></label><label><input id="vsCadSnap" type="checkbox" checked onchange="VS.cadSnap(this.checked)"> Aggancio griglia</label><button class="btn" onclick="VS.cadZoom(1.25)">Zoom +</button><button class="btn" onclick="VS.cadZoom(.8)">Zoom −</button><button class="btn" onclick="VS.cadZoom(0)">Adatta</button></div>
 <div class="vsCadDrawing" id="vsShapePreview"></div><p id="vsCadMessage" class="vsCadStatus" role="status"></p>
 <div class="vsCadTabs"><section><h4>Vertici del contorno</h4><div id="vsShapeFields"></div><button class="btn" onclick="VS.addVertex()">+ Aggiungi vertice</button></section><section><h4>Forature circolari</h4><div id="vsHoleFields"></div><button class="btn" onclick="VS.addHole()">+ Aggiungi foro</button></section></div>
 <div class="vsCadActions"><button class="btn" onclick="VS.shapePreset('rectangle')">Rettangolo</button><button class="btn" onclick="VS.shapePreset('trapezoid')">Trapezio</button><button class="btn" onclick="VS.shapePreset('triangle')">Triangolo</button><button class="btn primary" onclick="VS.applyShape()">Verifica e applica al 3D</button></div>`);
 renderShapeFields();
}
function shapeCheck(){return window.VSGeometry.validate(U.shape.vertices,U.shape.holes)}
function renderShapeFields(){
 const sh=U.shape;if(!sh)return;
 const field=$id('vsShapeFields'),holes=$id('vsHoleFields');if(!field||!holes)return;
 field.innerHTML=sh.vertices.map((p,i)=>`<div class="vsCadField"><b>P${i+1}</b><label>X <input type="number" step="0.1" value="${p[0]}" onchange="VS.vertex(${i},0,this.value)"></label><label>Y <input type="number" step="0.1" value="${p[1]}" onchange="VS.vertex(${i},1,this.value)"></label><button title="Elimina vertice" onclick="VS.removeVertex(${i})">×</button></div>`).join('');
 holes.innerHTML=sh.holes.map((h,i)=>`<div class="vsCadField"><b>F${i+1}</b><label>X <input type="number" step="0.1" value="${h.x}" onchange="VS.hole(${i},'x',this.value)"></label><label>Y <input type="number" step="0.1" value="${h.y}" onchange="VS.hole(${i},'y',this.value)"></label><label>Ø <input type="number" min="0.1" step="0.1" value="${2*h.r}" onchange="VS.hole(${i},'diameter',this.value)"></label><button title="Elimina foro" onclick="VS.removeHole(${i})">×</button></div>`).join('')||'<p class="small">Nessuna foratura</p>';
 drawCadShape();
}
function drawCadShape(){
 const sh=U.shape,target=$id('vsShapePreview');if(!sh||!target)return;
 const pts=sh.vertices,holes=sh.holes,geom=window.VSGeometry;
 const allX=[0,...pts.map(p=>p[0]),...holes.map(h=>h.x-h.r),...holes.map(h=>h.x+h.r)],allY=[0,...pts.map(p=>p[1]),...holes.map(h=>h.y-h.r),...holes.map(h=>h.y+h.r)];
 const minX=Math.min(...allX),maxX=Math.max(...allX),minY=Math.min(...allY),maxY=Math.max(...allY);
 const spanX=Math.max(150,maxX-minX),spanY=Math.max(150,maxY-minY),sc=Math.min(680/spanX,390/spanY)*sh.zoom;
 const midX=(maxX+minX)/2,midY=(maxY+minY)/2;
 const point=p=>[410+(p[0]-midX)*sc,240-(p[1]-midY)*sc];
 const lines=pts.map((p,i)=>{const a=point(p),b=point(pts[(i+1)%pts.length]);return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="16" data-edge="${i}"/>`}).join('');
 const vertices=pts.map((p,i)=>{const q=point(p);return `<circle data-point="${i}" cx="${q[0]}" cy="${q[1]}" r="7" fill="#fff" stroke="#087b89" stroke-width="2.5"/><text x="${q[0]+10}" y="${q[1]-9}" fill="#184552" font-size="12" pointer-events="none">P${i+1}</text>`}).join('');
 const circles=holes.map((h,i)=>{const q=point([h.x,h.y]);return `<circle cx="${q[0]}" cy="${q[1]}" r="${h.r*sc}" fill="#eaf0f3" stroke="#c76a3d" stroke-width="2"/><path d="M${q[0]-7},${q[1]}h14 M${q[0]},${q[1]-7}v14" stroke="#c76a3d"/><text x="${q[0]+8}" y="${q[1]-10}" fill="#a3542f" font-size="12">Ø${+(2*h.r).toFixed(1)}</text>`}).join('');
 const first=pts.map(p=>point(p).join(',')).join(' ');
 const gr=sh.grid*sc,grid=gr>=10?`<pattern id="vsCadGridPattern" width="${gr}" height="${gr}" patternUnits="userSpaceOnUse" x="${point([0,0])[0]}" y="${point([0,0])[1]}"><path d="M${gr} 0H0V${gr}" fill="none" stroke="#b0c9d2" stroke-width=".65"/></pattern><rect x="0" y="0" width="820" height="480" fill="url(#vsCadGridPattern)"/>`:'';
 target.innerHTML=`<svg id="vsCadSvg" viewBox="0 0 820 480" aria-label="Editor sagoma quotato"><rect width="820" height="480" fill="#eaf0f3"/>${grid}<polygon points="${first}" fill="#86c6d344" stroke="#117a91" stroke-width="2.5"/>${circles}${lines}${vertices}</svg>`;
 const result=geom.validate(pts,holes),status=$id('vsCadMessage');if(status){status.textContent=result.ok?`Sagoma valida · Area netta ${(result.areaMm2/1e6).toFixed(4)} m² · Ingombro ${result.bounds.width.toFixed(1)} × ${result.bounds.height.toFixed(1)} mm`:`Errore: ${result.error}`;status.className='vsCadStatus '+(result.ok?'vsCadOk':'vsCadError')}
 const svg=$id('vsCadSvg');let dragging=null;const toLocal=e=>{const r=svg.getBoundingClientRect();return [(e.clientX-r.left)*820/r.width,(e.clientY-r.top)*480/r.height]};
 const coord=e=>{const q=toLocal(e),x=(q[0]-410)/sc+midX,y=(240-q[1])/sc+midY;let p=[x,y];if(sh.snap){p=p.map(v=>Math.round(v/sh.grid)*sh.grid)}return p.map(v=>Math.round(v*10)/10)};
 svg.addEventListener('pointerdown',e=>{const i=e.target.getAttribute('data-point');if(i!==null){dragging=+i;svg.setPointerCapture(e.pointerId)}});
 svg.addEventListener('pointermove',e=>{if(dragging===null)return;sh.vertices[dragging]=coord(e);drawCadPolygonOnly();});
 svg.addEventListener('pointerup',()=>{if(dragging!==null){dragging=null;renderShapeFields()}});
 svg.addEventListener('pointercancel',()=>{dragging=null;renderShapeFields()});
 svg.addEventListener('dblclick',e=>{const idx=e.target.getAttribute('data-edge');if(idx===null)return;sh.vertices.splice(+idx+1,0,coord(e));renderShapeFields()});
 function drawCadPolygonOnly(){const pol=svg.querySelector('polygon');pol.setAttribute('points',sh.vertices.map(p=>point(p).join(',')).join(' '));const handles=svg.querySelectorAll('[data-point]');handles.forEach((el,i)=>{const q=point(sh.vertices[i]);el.setAttribute('cx',q[0]);el.setAttribute('cy',q[1])});}
}
function applyShape(){
 if(!U.shape)return;const o=model().objects.find(o=>o.id===U.shape.id);if(!o)return;if(sharedFittings(o.id).length)return toast('Scollega la cerniera condivisa prima di modificare la sagoma');
 const result=window.VSGeometry.normalize(U.shape.vertices,U.shape.holes);
 if(!result.ok){toast('Sagoma non valida: '+result.error);return}
 remember();
 const left=o.x-o.w/2,bottom=o.y-o.h/2;
 o.x=mm(left+result.bounds.minX+result.width/2);o.y=mm(bottom+result.bounds.minY+result.height/2);
 o.w=mm(result.width);o.h=mm(result.height);
 o.shape=result.points;o.holes=result.holes;
 closeModal();refresh(true);toast('Sagoma e forature aggiornate nel modello 3D');
}
function changeSettings(key,v){const studio=model().studio;if(studio.customAssignment)return toast('Modello con lastre personalizzate: usa Applica a modello 3D per riconfigurarlo senza perdere le lavorazioni');if(studio.category!=='scala')return;const before=structuredClone(studio.settings),updated={...before,[key]:['fix','side','finish','layout','placement','postShape'].includes(key)?v:key==='handrail'?v==='true':N(v)};if(['rise','tread','width','steps','maxPanel','railHeight','thickness'].includes(key)&&updated[key]<=0){toast('Inserisci una misura maggiore di zero');return}if(['steps','layout','width','rise','tread'].includes(key)&&!confirm('Aggiornare la geometria della scala e dei pannelli collegati? Gli oggetti aggiunti manualmente saranno conservati.'))return;remember();studio.settings=updated;if(key==='layout')resetPresentation();const detached=model().objects.filter(o=>o.manual);model().objects=[...runStairs(updated),...detached];U.selected=null;refresh(true);frameModel()}
function updateParamPanel(){const el=$id('vsParams');if(!el)return;const st=model().studio;if(st.category!=='scala'){el.innerHTML='';return}const s=st.settings;el.innerHTML=`<h3 style="margin-top:20px">Configura scala</h3><p class="small">Modifica il modello completo. I valori sono in millimetri.</p><label class="label">Tipo scala</label><select class="field" onchange="VS.changeSettings('layout',this.value)">${[['straight','Dritta'],['L','A L'],['U','A U']].map(([v,l])=>`<option value="${v}" ${s.layout===v?'selected':''}>${l}</option>`).join('')}</select><label class="label">Sistema di fissaggio</label><select class="field" onchange="VS.changeSettings('fix',this.value)">${[['borchie','Borchie laterali'],['profilo','Profilo continuo'],['morsetti','Morsetti'],['montanti','Montanti']].map(([v,l])=>`<option value="${v}" ${s.fix===v?'selected':''}>${l}</option>`).join('')}</select><label class="label">Posizione nell’ambiente</label><select class="field" onchange="VS.changeSettings('placement',this.value)"><option value="free" ${s.placement!=='wall'?'selected':''}>Libera su entrambi i lati</option><option value="wall" ${s.placement==='wall'?'selected':''}>Addossata a una parete</option></select>${s.fix==='montanti'?`<label class="label">Sezione montante</label><select class="field" onchange="VS.changeSettings('postShape',this.value)"><option value="square" ${s.postShape!=='round'?'selected':''}>Quadra</option><option value="round" ${s.postShape==='round'?'selected':''}>Tonda</option></select>`:''}<label class="label">Lato parapetto</label><select class="field" onchange="VS.changeSettings('side',this.value)">${[['auto','Automatico · lati liberi'],['right','Destro'],['left','Sinistro'],['both','Entrambi']].map(([v,l])=>`<option value="${v}" ${s.side===v?'selected':''}>${l}</option>`).join('')}</select><label class="label"><input type="checkbox" ${s.handrail?'checked':''} onchange="VS.changeSettings('handrail',String(this.checked))"> Corrimano</label>${[['steps','Numero alzate'],['rise','Alzata mm'],['tread','Pedata mm'],['width','Larghezza mm'],['railHeight','Altezza parapetto mm'],['maxPanel','Larghezza massima lastra mm'],['thickness','Spessore vetro mm']].map(([k,l])=>`<label class="label">${l}</label><input class="field" type="number" min="1" step="1" value="${N(s[k])}" onchange="VS.changeSettings('${k}',this.value)">`).join('')}`}
function navToolbar(){}
function toggleLeft(){document.body.classList.toggle('vsLeftClosed');requestStudioRender()}
function toggleRight(){document.body.classList.toggle('vsRightClosed');requestStudioRender()}
function toggleQuote(){document.body.classList.remove('vsRightClosed');$id('vsQuoteDetails').open=!$id('vsQuoteDetails').open;requestStudioRender()}
function cameraPreset(k){const p={front:[0,0],side:[Math.PI/2,0],top:[0,Math.PI/2-.02]}[k]||presentationAngle();orbit.az=p[0];orbit.el=p[1];frameModel()}
function roomView(){
 if(V?.stairRoom?.visible){
  resetPresentation();frameModel();
  const [x,z]=V.stairRoom.userData.livingCenter;
  orbit.target.x+=(x-orbit.target.x)*.22;
  orbit.target.z+=(z-orbit.target.z)*.24;
  orbit.el=Math.min(orbit.el,.16);
  orbit.dist*=1.28;
  positionCamera();
  return;
 }
 if(!V?.bathroom?.visible)return;
 const Three=T(),room=V.bathroom;
 const rear=model().objects.find(o=>o.kind==='wall'&&(o.showerFixture||o.name==='Parete posteriore'));
 if(!rear)return;
 const corner=room.userData.layout==='corner';
 orbit.az=room.rotation.y+(corner?.47:.32);
 orbit.el=corner?.18:.11;
 const vertical=Math.tan(Three.MathUtils.degToRad(V.camera.fov/2));
 // Keep an interior composition on wide and narrow canvases.
 const panoramic=V.camera.aspect>=1.25;
 const width=N(rear.w)+(panoramic?2930:1950);
 orbit.dist=Math.max(3660,width/(2*vertical*Math.max(.92,V.camera.aspect)*.92));
 orbit.target=room.localToWorld(new Three.Vector3(-N(rear.w)/2+(corner?(panoramic?880:510):panoramic?190:0),1350,290));
 positionCamera();
}
function switchMode(mode){
 if(!['real','studio','technical'].includes(mode))return;
 viewMode=mode;
 drawScene();
}
function exports(v){if(['png','gltf'].includes(v)&&(!V?.studio||V.contextLost))return toast('Anteprima 3D non disponibile: ripristina WebGL prima di esportare PNG o GLTF');if(v==='pdf')reviewDelivery('pdf');if(v==='csv')exportCSV();if(v==='png')exportPNG();if(v==='dxf')reviewDelivery('dxf');if(v==='dwg')reviewDelivery('dwg');if(v==='dwg-panel'){const id=selectedPanel()?.id;if(id)reviewDelivery('dwg',id);else toast('Seleziona una lastra da esportare');}if(v==='dxf-panel'){const id=selectedPanel()?.id;if(id)reviewDelivery('dxf',id);else toast('Seleziona una lastra da esportare');}if(v==='workshop')reviewDelivery('workshop');if(v==='gltf')downloadGLTF()}
function bindUI(){renderSidebar();navToolbar();document.querySelectorAll('[data-vstab]').forEach(b=>b.classList.toggle('active',b.dataset.vstab===U.tab))}
function cost(k,v){model()[k]=N(v);updatePricing();saveState();queueAutosave()}
window.VSTechBridge={mounted(ownerId){
 return model().objects.filter(o=>o.attachTo===ownerId&&o.technicalId&&o.technicalSpec&&!o.sharedMount).map(o=>({
  existingId:o.id,x:o.localX,y:o.localY,anchor:o.verticalAnchor,item:{id:o.technicalId,name:o.name,code:o.technicalCode,category:o.accessoryType,
   status:'approved',glass_min:0,glass_max:100,standard:!!o.standardAccessory||String(o.technicalId).startsWith('standard:'),dimensions:{w:o.w,h:o.h,d:o.d},hardware:o.hardware?structuredClone(o.hardware):undefined,metalFinish:o.metalFinish,price:o.technicalUnitPrice,cut_spec:structuredClone(o.technicalSpec),mountEdge:o.mountEdge||'free'}
 }));
},selected(){const o=model().objects.find(v=>v.id===U.selected&&['glass','mirror'].includes(v.kind));return o?structuredClone(o):null},validate:(item,x,y)=>{const {ok,error}=technicalPlacement(item,x,y);return {ok,error}},orient:orientTechnicalItem,validateBatch:placements=>{const {ok,error}=prepareTechnicalBatch(placements);return {ok,error}},placeBatch:placeTechnicalBatch,place:placeTechnicalAccessory};
// Shared project objects: CAD never keeps an independent copy of a panel.
const cadGlassMaterials={clear:{label:'Trasparente',color:0xb5dfd8},extra:{label:'Extrachiaro',color:0xf5ffff},frosted:{label:'Satinato',color:0xe4eeed},smoked:{label:'Fumé',color:0x626c74},bronze:{label:'Bronzo',color:0xa98260},mirror:{label:'Specchio',color:0xdde6e8}};
function cadMaterial(p){return p.kind==='mirror'?'mirror':Object.hasOwn(cadGlassMaterials,p.glassMaterial)&&p.glassMaterial!=='mirror'?p.glassMaterial:'clear'}
function cadManagePanel(action,id,data={}){
 const panels=glassPanels(),source=panels.find(p=>p.id===id);
 const fail=error=>({ok:false,error});
 if(!['create','duplicate','rename','delete','properties'].includes(action))return fail('Operazione non valida');
 if(action!=='create'&&!source)return fail('Lastra non trovata');
 const tree=source?attachmentTree(model().objects,id):null;
 if(tree?.error)return fail(tree.error);
 const shared=source?sharedFittings(id):[];
 const linked=!!tree?.descendants.length||!!shared.length;
 if((shared.length||tree?.descendants.some(o=>o.sharedMount||sharedFittings(o.id).length))&&action==='duplicate')return fail('Scollega la cerniera condivisa prima di duplicare una singola lastra');
 if(shared.length&&action==='properties'&&(Number(data.thickness)!==source.d||(data.material&&data.material!==cadMaterial(source))))return fail('Scollega la cerniera condivisa prima di modificare materiale o spessore');
 if(source&&(source.foldRoot||source.foldPartner||source.openingType==='fold')&&['delete','duplicate'].includes(action))return fail('Lastra pieghevole: modifica il gruppo dal modello originale');
 if((source?.stairBinding||source?.stairAuto||source?.balustradeBinding||source?.storefrontBinding||source?.showerBinding||source?.doorBinding)&&['delete','duplicate'].includes(action))return fail('Modifica il numero di lastre dal CAD guidato del modello');
 if((source?.stairBinding||source?.stairAuto||source?.balustradeBinding||source?.storefrontBinding||source?.showerBinding||source?.doorBinding)&&action==='properties'&&Number(data.thickness)!==source.d)return fail('Spessore vincolato alla configurazione del modello');
 if(action==='delete'&&linked&&data.confirmLinked!==true)return fail('Conferma anche l’eliminazione degli accessori collegati');
 if(action==='properties'&&linked&&(Number(data.thickness)!==source.d||(data.material&&data.material!==cadMaterial(source))))return fail('Spessore e materiale protetti: verifica la compatibilità con gli accessori prima di modificarli');
 if(action==='properties'&&source.curve&&Number(data.thickness)!==source.d)return fail('Modifica lo spessore della lastra curva dal modello originale');
 if((action==='create'||action==='properties')&&data.material&&!Object.hasOwn(cadGlassMaterials,data.material))return fail('Materiale non valido');
 if(action==='create'||action==='properties'){
  const d=Number(data.thickness),name=String(data.name||'').trim().slice(0,120);
  if(!name||!Number.isFinite(d)||d<1||d>100)return fail('Nome e spessore valido (1–100 mm) obbligatori');
  if(action==='create'&&(![data.width,data.height].every(v=>Number.isFinite(v)&&v>0&&v<=30000)))return fail('Misure non valide (massimo 30000 mm)');
 }
 if(action==='rename'&&!String(data.name||'').trim())return fail('Nome obbligatorio');
 if(action==='delete'){const removal=assemblyDeletionIds(model().objects,id);if(removal.error)return fail(removal.error);if(removal.ids.size>1&&data.confirmLinked!==true)return fail('Conferma anche l’eliminazione degli accessori collegati');tree.ids=removal.ids}
 remember();
 let result=source;
 if(action==='create'){
  const right=panels.length?Math.max(...panels.map(p=>N(p.x)+N(p.w)/2)):0;
  result=object(data.material==='mirror'?'mirror':'glass',String(data.name).trim().slice(0,120),right+100+data.width/2,data.height/2,0,data.width,data.height,data.thickness,{glassMaterial:data.material||'clear'});
  model().objects.push(result);
 }else if(action==='duplicate'){
  result=structuredClone(source);result.id=uid();result.name=source.name+' (copia)';result.x=Math.max(...panels.map(p=>N(p.x)+N(p.w)/2))+100+N(result.w)/2;
  const offset=result.x-source.x,ids=new Map([[source.id,result.id]]);
  for(const a of tree.descendants)ids.set(a.id,uid());
  const copies=tree.descendants.map(a=>({...structuredClone(a),id:ids.get(a.id),attachTo:ids.get(a.attachTo),x:mm(N(a.x)+offset)}));
  delete result.attachTo;
  // Regenerate pattern IDs on every copied panel and remap internal hardware references.
  for(const v of [result,...copies]){
   const patternIds=new Map();
   for(const h of v.holes||[]){
    if(h.patternId){if(!patternIds.has(h.patternId))patternIds.set(h.patternId,uid());h.patternId=patternIds.get(h.patternId)}
    if(ids.has(h.stairBoltId))h.stairBoltId=ids.get(h.stairBoltId);
   }
   delete v.doorMotion;delete v.doorGroup;delete v.motionGroup
  }
  model().objects.push(result,...copies);
  for(const a of copies)if(a.technicalSpec)linkedAccessoryPosition(a);
 }else if(action==='rename')source.name=String(data.name).trim().slice(0,120);
 else if(action==='properties'){source.name=String(data.name).trim().slice(0,120);source.d=mm(data.thickness);if(data.material){source.kind=data.material==='mirror'?'mirror':'glass';source.glassMaterial=data.material}}
 else if(action==='delete'){model().objects=model().objects.filter(o=>!tree.ids.has(o.id));result=glassPanels()[0]||null;}
 U.selected=result?.id||null;refresh(true);return {ok:true,id:U.selected};
}
window.VSCADBridge={
 productionPreview(id,outline,holes,profile){
  const panel=glassPanels().find(p=>p.id===id);if(!panel)throw Error('Lastra non disponibile');
  // Draft holes are already the combined, displayed manual/technical list.
  // With mounted parts the outline remains the saved derived geometry.
  const mounted=panelMounts(id).length,shape=mounted?technicalGlassShape(panel):{outline,voids:[]};
  return productionReport(panel,shape,holes,mounted?null:profile);
 },
 managePanel:cadManagePanel,
 materials:()=>Object.entries(cadGlassMaterials).map(([id,v])=>({id,label:v.label})),
 panelInfo:id=>{const p=glassPanels().find(v=>v.id===id);return p?{id:p.id,name:p.name,w:p.w,h:p.h,d:p.d,stairBinding:p.stairBinding||null,balustradeBinding:p.balustradeBinding||null,storefrontBinding:p.storefrontBinding||null,showerBinding:p.showerBinding||null,doorBinding:p.doorBinding||null,stairAuto:!!p.stairAuto,curve:!!p.curve,material:cadMaterial(p),materialLabel:cadGlassMaterials[cadMaterial(p)].label,attachments:model().objects.filter(o=>mountOnPanel(o,id)).length}:null},
 fittings(panelId){return panelMounts(panelId).map(o=>({
  id:o.id,name:o.name,label:fittingLabel(o),x:o.localX,y:o.localY,edge:o.mountEdge,dimensions:fittingDimensions(o),shared:!!o.sharedMount,canShare:o.accessoryType==='cerniera'&&['left','right'].includes(o.mountEdge),
  points:(o.technicalSpec.cutouts||[]).flat()
 }));},
 removeFitting(id){
  const part=model().objects.find(o=>o.id===id&&o.technicalSpec&&mountOnPanel(o,U.selected));
  if(!part)return {ok:false,error:'Accessorio non disponibile sulla lastra selezionata'};
  const tree=attachmentTree(model().objects,id);if(tree.error)return {ok:false,error:tree.error};remember();model().objects=model().objects.filter(o=>!tree.ids.has(o.id));refresh(true);return {ok:true};
 },
 moveFitting:moveFittingTo,duplicateSharedAssembly,linkSharedFitting,unlinkSharedFitting,openSharedFitting,openSharedSwing,
 resizeHeight:(id,height)=>edit(id,'h',height),
 resizeWidth:(id,width)=>edit(id,'w',width),
 panels:()=>glassPanels().map(({id,name})=>({id,name})),
 selected(excluded=null){const o=model().objects.find(o=>o.id===U.selected&&['glass','mirror'].includes(o.kind));if(!o)return null;const shape=technicalGlassShape(o,[],excluded);return {...structuredClone(o),shape:shape.outline,holes:technicalHoles(o,excluded),cutouts:shape.voids,derivedTechnicalOutline:shape.edgeNotch,technicalProfile:shape.edgeNotch?technicalContourProfile(o,shape.outline):null}},
 commit(outline,holes,profile){const o=model().objects.find(o=>o.id===U.selected&&['glass','mirror'].includes(o.kind));if(!o)return {ok:false,error:'Nessuna lastra selezionata'};
 const bound=!!(o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding);
 const mounted=panelMounts(o.id);
 const manualHoles=(holes||[]).filter(h=>!h.technicalInstanceId);
 const same=(a,b)=>a.length===b.length&&a.every((p,i)=>Math.hypot(p[0]-b[i][0],p[1]-b[i][1])<=.01);
 let r;
 if(mounted.length){
  // CAD displays the derived contour, but the saved base must never absorb the cutouts.
  const derived=technicalGlassShape(o);
  if(!same(derived.outline,outline)&&!(!derived.edgeNotch&&o.cadProfile&&window.VSGeometry.profileConsistency(outline,o.cadProfile).ok))return {ok:false,error:'Sagoma con ferramenta montata: modifica le forature o rimuovi gli accessori prima di cambiare il contorno.'};
  const candidate={...o,holes:manualHoles};
  const check=window.VSGeometry.validate(derived.outline,[...manualHoles,...technicalHoles(o).filter(h=>h.technicalInstanceId)],derived.voids);
  if(!check.ok)return check;
  for(const part of mounted){const error=technicalPatternValid(candidate,part.technicalSpec,part.localX,part.localY,part.id);if(error)return {ok:false,error:part.name+' · '+error}}
  r={ok:true,holes:structuredClone(manualHoles),points:o.shape||[[0,0],[o.w,0],[o.w,o.h],[0,o.h]],width:o.w,height:o.h,bounds:{minX:0,minY:0}};
 }else{
  if(bound&&!same(o.shape||[],outline))return {ok:false,error:'Sagoma vincolata al modello: modifica le misure dal CAD guidato. Le forature restano modificabili.'};
  if(profile){const check=window.VSGeometry.profileConsistency(outline,profile);if(!check.ok)return check;}
  r=window.VSGeometry.normalize(outline,manualHoles);if(!r.ok)return r;
 }
 const boltIds=r.holes.map(h=>h.stairBoltId).filter(Boolean);
 if(r.holes.some(h=>h.stairLibraryItem&&(!h.stairBoltId||!(o.holes||[]).some(v=>v.stairBoltId===h.stairBoltId&&v.stairLibraryItem===h.stairLibraryItem&&Math.abs(v.r-h.r)<.001))))return {ok:false,error:'Il diametro della borchia da libreria è vincolato alla scheda tecnica'};if(new Set(boltIds).size!==boltIds.length||r.holes.some(h=>h.stairBoltId&&(h.type==='slot'||!model().objects.some(a=>a.id===h.stairBoltId&&a.attachTo===o.id&&a.stairBolt))))return {ok:false,error:'Riferimento borchia non valido'};
 remember();const left=o.x-o.w/2,bottom=o.y-o.h/2;
 o.x=mm(left+r.bounds.minX+r.width/2);o.y=mm(bottom+r.bounds.minY+r.height/2);o.w=mm(r.width);o.h=mm(r.height);o.shape=r.points;o.holes=r.holes;for(const a of model().objects)if(a.attachTo===o.id&&a.technicalSpec){a.localX=mm(a.localX-r.bounds.minX);a.localY=mm(a.localY-r.bounds.minY);linkedAccessoryPosition(a);}
 if(!mounted.length&&profile&&Array.isArray(profile.points)){o.cadProfile={points:profile.points.map(v=>[v[0]-r.bounds.minX,v[1]-r.bounds.minY]),bulges:[...(profile.bulges||[])],constraints:{...(profile.constraints||{})}}}
 else if(!mounted.length)delete o.cadProfile;
 if(o.stairBinding||o.stairAuto||o.balustradeBinding||o.storefrontBinding||o.showerBinding||o.doorBinding){o.stairCustomized=true;model().objects=model().objects.filter(a=>!(a.attachTo===o.id&&a.stairBolt&&!boltIds.includes(a.id)));for(const h of o.holes){if(!h.stairBoltId)continue;const a=model().objects.find(a=>a.id===h.stairBoltId);const [x,y,z]=panelVector(o,h.x-o.w/2,h.y-o.h/2,o.d/2+.8);Object.assign(a,{x:mm(o.x+x),y:mm(o.y+y),z:mm(o.z+z)})}}
 refresh(true);return {ok:true};},
};
// Capture the visible saved project only; never change geometry or camera.
function commercialPreview(){try{if(!V?.studio||V.contextLost||!V.renderer||!V.scene||!V.camera)return null;V.renderer.render(V.scene,V.camera);const source=V.renderer.domElement,canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(source.width,source.height));canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',.72);return data.length<=300000?data:null}catch{return null}}
window.VS={dismissSharedCollision,frameSharedCollision,openSharedSwing,toggleSharedGroup,duplicateSharedGroup:()=>{if(!confirm('Duplicare tutte le lastre e le cerniere del gruppo collegato?'))return;const r=duplicateSharedAssembly(U.selected);if(!r.ok)toast(r.error)},openSharedFitting,invalidateTechnicalAsset,openDoorCad,openShowerCad,openStorefrontCad,openBalustradeCad,openStairCad,openLegacyModelAssignment,openModelAssignment,applyModelAssignment,openAssembly,assemblyTransform,assemblyGroupTransform,filterCadOverview,toggleCadOverview,cadOverviewAction,commercialPreview,newCadProject,openCadArchive,loadCadProject,roomView,frameFitting,deliveryRevision,reviewDelivery,editProductionProfile,downloadProductionReport,reviewInspect,saveDelivery,finishDelivery,compareFitting,backToReview,applyFittingRevision,downloadDxf,downloadDwg,editFitting,saveState,toggleDoor,setHingeSide,setOpening,cadPage,openCad,show3D,addCadPanel,choose,blank,add,accessory,applyModernScene,edit,duplicate,remove,finish,select,shapeEditor,addVertex:()=>{if(!U.shape)return;const p=U.shape.vertices,q=p[p.length-1];p.push([q[0]+100,q[1]+100]);renderShapeFields()},removeVertex:i=>{if(U.shape.vertices.length<=3)return toast('Servono almeno 3 vertici');U.shape.vertices.splice(i,1);renderShapeFields()},addHole:()=>{const result=window.VSGeometry.validate(U.shape.vertices);if(!result.ok)return toast(result.error);let p=U.shape.vertices,x=p.reduce((a,v)=>a+v[0],0)/p.length,y=p.reduce((a,v)=>a+v[1],0)/p.length;U.shape.holes.push({x:mm(x),y:mm(y),r:15});renderShapeFields()},removeHole:i=>{U.shape.holes.splice(i,1);renderShapeFields()},hole:(i,k,v)=>{U.shape.holes[i][k==='diameter'?'r':k]=k==='diameter'?N(v)/2:N(v);renderShapeFields()},cadZoom:f=>{U.shape.zoom=f?Math.max(.4,Math.min(5,U.shape.zoom*f)):1;drawCadShape()},cadGrid:v=>{U.shape.grid=N(v,10);drawCadShape()},cadSnap:v=>{U.shape.snap=!!v},shapePreset:t=>{const o=model().objects.find(o=>o.id===U.shape.id),w=o.w,h=o.h;U.shape.vertices=t==='rectangle'?[[0,0],[w,0],[w,h],[0,h]]:t==='triangle'?[[0,0],[w,0],[w/2,h]]:[[0,0],[w,0],[w*.8,h],[w*.2,h]];U.shape.holes=[];renderShapeFields()},vertex:(i,j,v)=>{U.shape.vertices[i][j]=N(v);renderShapeFields()},applyShape,undo,redo,cost,export:exports,frame:frameModel,camera:cameraPreset,toggleLeft,toggleRight,toggleQuote,toggleSnap:()=>{U.snap=!U.snap;const b=$id('vsSnapBtn');if(b)b.textContent=U.snap?'🧲 Snap: ON':'🧲 Snap: OFF'},viewMode:switchMode,title:updateTitle,changeSettings,tab:t=>{U.tab=t;document.body.classList.remove('vsLeftClosed');bindUI()},setCategory:c=>{U.cat=c;bindUI()}};
// Existing SaaS remains untouched. Only the old editor entrypoints are replaced.
designer=designerHTML;init3d=initStudio;rebuild3d=drawScene;camPreset=cameraPreset;calc=pricingModel;
exportDXF=function(panelId,format='dxf',approved=null){
 if(S.me?.capabilities?.version===2&&!S.me.capabilities.technicalExport)return toast('Esportazione tecnica non inclusa nel piano attivo');
 const assemblyIssue=projectAssemblyIssue();if(assemblyIssue)return toast('Esportazione bloccata · '+assemblyIssue);
 const panels=model().objects.filter(o=>['glass','mirror'].includes(o.kind));
 if(!panels.length)return toast('Nessuna lastra da esportare');
 if(panelId!==undefined&&!panels.some(o=>o.id===panelId))return toast('Seleziona una lastra da esportare');
 const rows=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES'];
 let offsetX=0,nextX=null;
 const line=(a,b,layer)=>rows.push('0','LINE','8',layer,'10',String(a[0]+offsetX),'20',String(a[1]),'30','0','11',String(b[0]+offsetX),'21',String(b[1]),'31','0');
 const contour=(profile,layer)=>{
  const {points,bulges}=profile;
  if(!bulges?.some(b=>Math.abs(b)>1e-9)){
   for(const [j,point] of points.entries())line(point,points[(j+1)%points.length],layer);
   return;
  }
  rows.push('0','LWPOLYLINE','100','AcDbEntity','8',layer,'100','AcDbPolyline','90',String(points.length),'70','1');
  for(const [j,[x,y]] of points.entries())rows.push('10',String(x+offsetX),'20',String(y),'42',String(bulges[j]||0));
 };
 for(const [i,o] of panels.entries()){
  if(panelId!==undefined&&o.id!==panelId)continue;
  const issue=panelDeliveryIssue(o,true);if(issue)return toast('Esportazione bloccata · '+o.name+': '+issue);
  let derived,holes,report;
  try{derived=technicalGlassShape(o);holes=technicalHoles(o);report=productionReport(o,derived,holes)}catch(error){return toast('Esportazione DXF bloccata per '+o.name+': '+error.message)}
  const layer='LASTRA_'+(i+1),pts=derived.outline;
  if(!window.VSGeometry.validate(pts,technicalHoles(o),derived.voids).ok){toast('Esportazione DXF bloccata: geometria non valida '+o.name);return}
  // Keep single-panel local coordinates; space a full drawing by actual arc extrema.
  if(panelId===undefined&&nextX!==null)offsetX=nextX-Math.min(0,report.bounds.minX);
  rows.push('999','VetroStudio layer='+layer+' panel_id='+JSON.stringify(o.id));
  contour(report.profiles.outline,layer);
  for(const h of holes){if(h.type==='slot'&&h.length>2*h.r){contour(window.VSGeometry.slotProfile(h),layer+'_ASOLE')}else rows.push('0','CIRCLE','8',layer+'_FORI','10',String(h.x+offsetX),'20',String(h.y),'30','0','40',String(h.r))}for(const profile of report.profiles.voids)contour(profile,layer+'_TAGLI');
  if(panelId===undefined)nextX=offsetX+Math.max(o.w,report.bounds.maxX)+100;
 }
 rows.splice(rows.indexOf('ENTITIES')+1,0,...productionTraceDxf(productionTrace(approved)));
 rows.push('0','ENDSEC','0','EOF');const filename='vetri-'+productionTraceFilename(approved,panelId===undefined?null:panels.findIndex(o=>o.id===panelId));const data=rows.join('\n');if(approved?.capture)return {filename:filename+'.dxf',data,type:'application/dxf'};if(format==='dwg')return convertWorkshopDwg(filename,data);download(filename+'.dxf',data,'application/dxf')};
let dwgExportPending=false;
async function convertWorkshopDwg(filename,data){if(S.me?.capabilities?.technicalExport===false||S.me?.capabilities?.enterprise===false)return toast('DWG riservato al piano Enterprise');if(dwgExportPending)return toast('Conversione DWG già in corso');dwgExportPending=true;toast('Conversione DWG locale in corso…');try{const {exportDwg}=await import('/dwg-export.js');const blob=await exportDwg(data);const url=URL.createObjectURL(blob);try{const link=document.createElement('a');link.href=url;link.download=filename+'.dwg';document.body.append(link);link.click();link.remove()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}toast('DWG generato: verifica nel CAD prima della lavorazione')}catch(e){toast(e.message)}finally{dwgExportPending=false}}
// The printable sheet uses the same exact exported profiles as the distance check.
function workshopPath(profile){
 const pts=profile.points,format=p=>p[0]+' '+(-p[1]),out=['M '+format(pts[0])];
 for(let i=0;i<pts.length;i++){
  const a=pts[i],b=pts[(i+1)%pts.length],arc=window.VSGeometry.arcGeometry(a,b,profile.bulges?.[i]||0);
  out.push(arc?'A '+arc.radius+' '+arc.radius+' 0 '+(Math.abs(arc.angle)>Math.PI+1e-10?1:0)+' '+(arc.angle>0?0:1)+' '+format(b):'L '+format(b));
 }
 return out.join(' ')+' Z';
}
function workshopProfileTable(profile,label){
 const pts=profile.points,round=n=>Number(n.toFixed(3));
 const rows=pts.map((a,i)=>{
  const b=pts[(i+1)%pts.length],arc=window.VSGeometry.arcGeometry(a,b,profile.bulges?.[i]||0);
  return `<tr><td>${i+1} → ${(i+1)%pts.length+1}</td><td>${round(a[0])}</td><td>${round(a[1])}</td><td>${round(b[0])}</td><td>${round(b[1])}</td><td>${arc?'Arco R '+round(arc.radius)+' · '+round(arc.angle*180/Math.PI)+'°':'Linea'}</td><td>${round(arc?arc.radius*Math.abs(arc.angle):Math.hypot(b[0]-a[0],b[1]-a[1]))}</td></tr>`;
 }).join('');
 return `<h3>${esc(label)}</h3><table><thead><tr><th>Tratto</th><th>X inizio</th><th>Y inizio</th><th>X fine</th><th>Y fine</th><th>Geometria</th><th>Lunghezza</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function workshopDrawing(panel,shape,holes,report){
 const G=window.VSGeometry,profiles=report.profiles,b=G.profileBounds(profiles.outline),{minX,minY,maxX,maxY,width:w,height}=b,span=Math.max(1,w,height),pad=span*.13,font=span*.025;
 const left=Math.min(0,minX),right=Math.max(0,maxX),bottom=Math.min(0,minY),top=Math.max(0,maxY);
 const round=n=>Number(n.toFixed(3));
 const label=(x,y,t)=>`<text x="${x}" y="${y}" font-size="${font}" text-anchor="middle" fill="#173440" paint-order="stroke" stroke="#fff" stroke-width="${font*.13}">${esc(t)}</text>`;
 const line=(x1,y1,x2,y2)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#526b76" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
 const dimension=(a,b)=>line(...a,...b);
 const drillMarks=holes.map((h,n)=>{
  const mark=h.type==='slot'?`<path d="${workshopPath(G.slotProfile(h))}" fill="#fff" stroke="#a45b23" vector-effect="non-scaling-stroke"/>`:`<circle cx="${h.x}" cy="${-h.y}" r="${h.r}" fill="#fff" stroke="#a45b23" vector-effect="non-scaling-stroke"/>`;
  return mark+label(h.x,-h.y-font*.35,'F'+(n+1));
 }).join('');
 const inner=profiles.voids.map((p,i)=>{
  const [x,y]=p.points[0];return `<path d="${workshopPath(p)}" fill="white" stroke="#a45b23" vector-effect="non-scaling-stroke"/>`+label(x,-y-font*.5,'S'+(i+1));
 }).join('');
 const showVertices=profiles.outline.points.length<=20;
 const vertices=showVertices?profiles.outline.points.map(([x,y],i)=>label(x,-y+font*1.1,'P'+(i+1))).join(''):'';
 return `<svg width="100%" height="310" viewBox="${left-pad} ${-top-pad} ${right-left+2*pad} ${top-bottom+2*pad}" aria-label="Contorno quotato e lavorazioni numerate">
  <path d="${workshopPath(profiles.outline)}" fill="#edf6f7" stroke="#173440" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${inner}${drillMarks}${vertices}
  ${dimension([minX,-minY+pad*.42],[maxX,-minY+pad*.42])}${dimension([minX,-minY],[minX,-minY+pad*.6])}${dimension([maxX,-minY],[maxX,-minY+pad*.6])}
  ${label((minX+maxX)/2,-minY+pad*.8,round(w)+' mm')}${dimension([minX-pad*.45,-minY],[minX-pad*.45,-maxY])}${dimension([minX,-minY],[minX-pad*.6,-minY])}${dimension([minX,-maxY],[minX-pad*.6,-maxY])}
  <g transform="translate(${minX-pad*.75} ${-(minY+maxY)/2}) rotate(-90)">${label(0,0,round(height)+' mm')}</g><circle cx="0" cy="0" r="${font*.15}" fill="#173440"/>${label(0,font*.9,'0,0')}</svg>`;
}
function exportWorkshopSheet(panelId,approved=null,printWindow=null){
 const assemblyIssue=projectAssemblyIssue();if(assemblyIssue)return toast('Scheda bloccata · '+assemblyIssue);
 const panels=model().objects.filter(o=>['glass','mirror'].includes(o.kind));
 if(!panels.length)return toast('Nessuna lastra da esportare');
 if(panelId!==undefined&&!panels.some(o=>o.id===panelId))return toast('Seleziona una lastra da esportare');
 const sections=[];
 for(const [i,panel] of panels.entries()){
  if(panelId!==undefined&&panel.id!==panelId)continue;
  const issue=panelDeliveryIssue(panel,true);if(issue)return toast('Scheda bloccata · '+panel.name+': '+issue);
  let shape;
  try{shape=technicalGlassShape(panel)}catch(error){return toast('Scheda bloccata per '+panel.name+': '+error.message)}
  const holes=technicalHoles(panel);
  if(!window.VSGeometry.validate(shape.outline,holes,shape.voids).ok)return toast('Scheda bloccata: geometria non valida per '+panel.name);
  const accessories=panelMounts(panel.id);
  const round=n=>Number(n.toFixed(3)),report=productionReport(panel,shape,holes);
  const holeRows=holes.map((h,n)=>{
   const part=accessories.find(a=>a.id===h.technicalInstanceId);
   return `<tr><td>F${n+1}</td><td>${round(h.x)}</td><td>${round(h.y)}</td><td>${round(h.r*2)}</td><td>${h.type==='slot'?'Asola · '+round(h.length)+' mm · '+round(h.angle||0)+'°':'Foro'}</td><td>${part?esc(productionFittingTrace(part)):'Manuale / modello'}</td></tr>`;
  }).join('');
  const fittings=accessories.map(a=>`<li>${esc(productionFittingTrace(a))} · ${esc(a.name)}${a.sharedMount?' · condivisa '+N(a.sharedMount.config?.angle)+'° · lato '+(a.secondary?'B':'A'):''} · X ${N(a.localX)}, Y ${N(a.localY)} mm · ${a.technicalSpec.cutouts?.length||0} scassi</li>`).join('');
  const cutRows=report.cutPolys.map((poly,j)=>{
   const b=window.VSGeometry.profileBounds(report.profiles.cuts[j]);
   return `<tr><td>C${j+1}</td><td>${round(b.minX)}</td><td>${round(b.minY)}</td><td>${round(b.width)} × ${round(b.height)}</td></tr>`;
  }).join('');
  sections.push(`<section class="workshop-panel"><h2>Lastra ${i+1} · ${esc(panel.name)}</h2>
   <p class="note">${esc(productionTraceText(productionTrace(approved),panel))}</p>
   <div class="workshop-metrics"><span><small>Ingombro contorno esportato</small><strong>${round(report.bounds.width)} × ${round(report.bounds.height)} mm</strong></span><span><small>Spessore / materiale</small><strong>${N(panel.d)} mm · ${esc(cadGlassMaterials[cadMaterial(panel)].label)}</strong></span><span><small>Lavorazioni</small><strong>${holes.length} fori/asole · ${report.cutPolys.length} scassi</strong></span></div>
   ${workshopDrawing(panel,shape,holes,report)}
   <p class="note">Vista frontale, origine CAD indicata da 0,0; le quote seguono gli estremi del contorno finale. F = foro/asola, S = scasso interno, P = vertice del contorno. In disegni densi fare riferimento alle tabelle numeriche.</p>
   <h3>Forature e asole</h3>${holes.length?`<table><thead><tr><th>ID</th><th>X centro</th><th>Y centro</th><th>Ø / larghezza</th><th>Tipo</th><th>Origine</th></tr></thead><tbody>${holeRows}</tbody></table>`:'<p>Nessuna foratura.</p>'}
   ${cutRows?`<h3>Scassi richiesti dalla ferramenta</h3><p class="note">Ingombri indicativi delle maschere originali (possono sporgere dal vetro). Per la lavorazione vale il contorno finale sottostante.</p><table><thead><tr><th>ID</th><th>X min</th><th>Y min</th><th>Ingombro mm</th></tr></thead><tbody>${cutRows}</tbody></table>`:''}
   ${workshopProfileTable(report.profiles.outline,'Contorno finale · coordinate e archi')}
   ${report.profiles.voids.map((p,j)=>workshopProfileTable(p,'S'+(j+1)+' · scasso interno')).join('')}
   ${fittings?`<h3>Ferramenta tecnica</h3><ul>${fittings}</ul>`:''}<h3>Controllo distanze</h3>${productionMarkup(report)}</section>`);
 }
 const title=esc(approved?.title||S.current.title);
 const trace=productionTrace(approved),traceMarker=encodeURIComponent(JSON.stringify({projectId:trace.projectId,jobId:trace.jobId,revision:trace.revision,panels:panels.map((p,i)=>({id:p.id,layer:'LASTRA_'+(i+1)})).filter(p=>panelId===undefined||p.id===panelId)}));
 const page=`<!doctype html><html lang="it"><meta charset="utf-8"><!--VetroStudio trace=${traceMarker}--><title>Scheda lavorazioni · ${title}</title>
 <style>body{font:13px system-ui;color:#132835;max-width:900px;margin:25px auto;padding:0 16px}section{border-top:2px solid #176c73;margin-top:22px}h2{font-size:20px}h3{font-size:14px;margin-top:20px;break-after:avoid}table{border-collapse:collapse;width:100%;font-size:11px}thead{display:table-header-group}td,th{border:1px solid #ccd4d8;padding:6px;text-align:left}th{background:#edf5f6}svg{display:block}tr,svg,.workshop-metrics{break-inside:avoid}.workshop-metrics{display:flex;flex-wrap:wrap;gap:12px;padding:12px;background:#edf5f6}.workshop-metrics span{flex:1;min-width:120px}.workshop-metrics small,.workshop-metrics strong{display:block}.note{font-size:11px;color:#526b76}.print-action{padding:10px 15px;margin:10px 0}@media print{@page{size:A4;margin:12mm}body{margin:0;padding:0;max-width:none}.workshop-panel+.workshop-panel{break-before:page}.print-action{display:none}}</style>
 <h1>Scheda lavorazioni · ${title}</h1><p>${esc(productionTraceText(productionTrace(approved)))}</p>${approved?'<p>Commessa: '+esc(approved.jobTitle)+'</p>':''}<p>Quote in millimetri. Il disegno è indicativo, non in scala di stampa; verifica i file DWG/DXF e le istruzioni della vetreria prima di lavorare. Gli archi non ricostruibili sono segnalati nel controllo.</p>
 ${sections.join('')}</html>`;
 const printable=page.replace('</html>','<button onclick="window.print()" class="print-action">Stampa / salva PDF</button></html>');
 if(approved?.capture)return {filename:'scheda-lavorazioni-'+productionTraceFilename(approved,panelId===undefined?null:panels.findIndex(p=>p.id===panelId))+'.html',data:printable,type:'text/html;charset=utf-8'};
 if(printWindow){printWindow.document.open();printWindow.document.write(printable);printWindow.document.close();return true}download('scheda-lavorazioni-'+productionTraceFilename(approved,panelId===undefined?null:panels.findIndex(p=>p.id===panelId))+'.html',page.replace('</html>','<button onclick="window.print()" class="print-action">Stampa / salva PDF</button></html>'),'text/html;charset=utf-8');
}
exportCSV=function(){const p=pricingModel(),rows=[['Voce','Valore'],['Superficie vetro m²',p.area.toFixed(2)],['Materiali €',p.material.toFixed(2)],['Accessori €',p.accessories.toFixed(2)],['Imponibile €',p.net.toFixed(2)],['IVA €',p.tax.toFixed(2)],['Totale €',p.total.toFixed(2)]];download('distinta-'+safeFile(S.current.title)+'.csv','\uFEFF'+rows.map(r=>r.map(v=>String(v)).join(';')).join('\r\n'),'text/csv')};
const style=document.createElement('style');style.textContent=`
.modal:has(.vsDelivery),.modal:has(.vsProduction),.modal:has(#vsSharedForm),.modal:has(#vsSharedSwingForm){z-index:100001}.vsDelivery section{margin:.6rem 0}.vsDelivery li{margin:.4rem 0}#vsSaveState{display:block;margin-top:3px;font-size:11px;color:#536f79}.vsMode{display:flex;align-items:center;gap:5px;font-size:12px;padding-left:6px}.vsMode select{width:auto;padding:6px;margin:0;font:inherit}.vsFieldGrid[hidden]{display:none}.vsTreeGroup{display:grid;gap:4px}.vsTreeChildren{display:grid;gap:4px;margin-left:14px}.vsTreeRow[aria-pressed=true]{font-weight:700}.vsAssignSlot{border:1px solid #dce6ea;border-radius:8px;padding:10px;margin:8px 0}.vsAssignSlot small{display:block;color:#526b76;margin:4px 0}.vsAssemblyAxes{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.vsAssemblyAxes span{background:#edf5f6;border-radius:6px;padding:6px 9px;font-size:12px;color:#176c73}.vsAssembly h4{margin:12px 0 6px}.vsAssembly .vsFieldGrid{grid-template-columns:repeat(3,minmax(0,1fr))}.vsAssembly #vsAssemblyError{color:#b42318}.cadOverviewMetrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}.cadOverviewMetrics>div{border:1px solid #dce6ea;border-radius:10px;padding:12px;background:#f7fafb}.cadOverviewMetrics small,.cadOverviewMetrics strong{display:block}.cadOverviewMetrics strong{font-size:21px;color:#176c73;margin-top:5px}.cadOverviewBar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.cadOverviewBar input,.cadOverviewBar select{width:auto;min-width:160px;padding:9px;border:1px solid #cddde2;border-radius:8px}.cadOverviewGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.cadOverviewCard{border:1px solid #dce6ea;border-radius:12px;padding:12px;min-width:0;background:#fff}.cadOverviewCard[hidden]{display:none!important}.cadOverviewCard.selected{border-color:#176c73}.cadOverviewTitle,.cadOverviewDetails{display:grid;gap:4px}.cadOverviewTitle small,.cadOverviewDetails span{font-size:12px;color:#526b76}.cadOverviewPreview{display:block;width:100%;height:230px;border:0;border-radius:8px;background:#f0f6f8;margin:10px 0;cursor:pointer}.cadOverviewPreview svg{width:100%;height:100%}.cadOverviewCard .actions{gap:5px;flex-wrap:wrap;margin-top:10px}.cadOverviewCard .btn{font-size:12px;padding:7px}.cadOverviewError{color:#b42318!important}.cadOverviewList{grid-template-columns:1fr}.cadOverviewList .cadOverviewCard{display:grid;grid-template-columns:150px 1fr;gap:8px;align-items:center}.cadOverviewList .cadOverviewPreview{grid-row:1/4;height:145px;margin:0}.cadOverviewPlan{margin-top:18px;border:1px solid #dce6ea;padding:12px;border-radius:8px}.cadOverviewPlan summary{cursor:pointer;font-weight:650}@media(max-width:650px){.cadOverviewMetrics{grid-template-columns:repeat(2,1fr)}.cadOverviewList .cadOverviewCard{grid-template-columns:100px 1fr}.cadOverviewGrid{grid-template-columns:1fr}}.cadPanelCard{display:flex;align-items:center;gap:12px;text-align:left}.cadPanelCard svg{flex:none}body.vsActive{overflow:hidden}body.vsActive .sidebar,body.vsActive .top{display:none!important}body.vsActive .main{width:100%;height:100vh;overflow:hidden}body.vsActive #page{padding:0;max-width:none;margin:0;height:100vh;overflow:hidden}
.vsWorkspace{display:flex;flex-direction:column;height:100vh;background:#edf1f2}.vsHeader{height:66px;background:white;border-bottom:1px solid #dce7e8;display:flex;align-items:center;justify-content:space-between;padding:8px 18px;gap:12px}.vsLogo{font-weight:900;font-size:19px;white-space:nowrap}.vsLogo span{color:#22a994}.vsLogo small{font-size:12px;color:#8b9da6;margin-left:12px;font-weight:500}.vsHeadActions{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.vsHeadActions .btn{font-size:12px;padding:9px 11px}.vsExport{width:105px;font-size:12px;padding:9px}.vsContent{flex:1;display:flex;min-height:0}.vsRail{width:76px;background:#103240;display:flex;flex-direction:column;gap:9px;padding:14px 6px;flex-shrink:0}.vsRail button{border:0;color:#daebed;background:transparent;padding:10px 2px;border-radius:10px;font-size:11px;cursor:pointer}.vsRail button b{display:block;font-size:22px;margin-bottom:6px}.vsRail button.active,.vsRail button:hover{background:#205b65}.vsLeft{width:288px;background:#fff;border-right:1px solid #dce6e8;padding:20px;overflow:auto;flex-shrink:0;transition:width .2s,padding .2s}.vsLeft h3{margin:0 0 12px}.vsCollapse{float:right;border:0;background:#e9f3f3;border-radius:7px;padding:6px 10px;cursor:pointer}.vsModels{display:grid;gap:7px;margin:12px 0}.vsModel{display:flex;justify-content:space-between;gap:10px;text-align:left;background:#f8fafb;border:1px solid #d9e4e7;padding:12px;border-radius:10px;cursor:pointer;color:#1b3a46}.vsModel:hover{border-color:#1a9c92;background:#ecfaf7}.vsModel strong{color:#15827b}.vsModel span{flex:1}.vsTree{display:grid;gap:5px}.vsTreeRow{background:white;text-align:left;border:1px solid #e0e8ea;padding:9px;border-radius:8px;cursor:pointer}.vsTreeRow small{float:right;color:#91a2a8}.vsTreeRow.active{background:#def5ef;border-color:#3aab9d}.vsViewport{position:relative;flex:1;min-width:0;overflow:hidden;background:#61737b}.vsViewport canvas{display:block;width:100%;height:100%;touch-action:none}.vsRenderError:not([hidden]){position:absolute;z-index:4;top:50%;left:50%;transform:translate(-50%,-50%);width:min(440px,calc(100% - 32px));max-height:70%;overflow:auto;background:white;color:#203b48;border:1px solid #dce7e8;border-radius:14px;padding:20px;box-shadow:0 12px 40px #1235}.vsRenderError strong{font-size:17px}.vsRenderError p{font-size:13px;line-height:1.45;margin:10px 0}.vsRenderError .actions{display:flex;flex-wrap:wrap;gap:8px}.vsCam,.vsViewTools,.vsBottom{position:absolute;display:flex;gap:5px;padding:5px;background:#ffffffed;border-radius:10px;box-shadow:0 3px 12px #3343}.vsCam{top:14px;left:14px}.vsViewTools{top:14px;right:14px}.vsBottom{bottom:16px;right:16px}.vsCam button,.vsViewTools button,.vsBottom button{border:0;background:white;color:#203b48;padding:10px 12px;border-radius:7px;cursor:pointer;font-weight:650;font-size:12px}.vsCam button:hover,.vsViewTools button:hover,.vsBottom button:hover{background:#def5ef}.vsHelp{position:absolute;bottom:16px;left:12px;background:#14343bd9;color:white;padding:8px 12px;border-radius:8px;font-size:11px;pointer-events:none}.vsRight{width:300px;background:white;border-left:1px solid #dde7e9;padding:20px;overflow:auto;flex-shrink:0;transition:width .2s,padding .2s}.vsRightHead{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e0e8ea;padding-bottom:12px;margin-bottom:15px}.vsFieldGrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.vsFieldGrid label{font-size:11px;font-weight:650;color:#70858e}.vsFieldGrid input{margin-top:4px;font-size:13px;padding:7px}.vsRight details{padding:15px 0;border-top:1px solid #e3ebed;margin-top:15px}.vsRight summary{font-weight:700;cursor:pointer}.vsMetric{display:flex;justify-content:space-between;gap:8px;margin:11px 0;font-size:12px}.vsMetric strong{color:#16756c}.vsLeftClosed .vsLeft,.vsRightClosed .vsRight{width:0;padding:0;border:0;overflow:hidden}.vsWorkspace .btn{white-space:nowrap}@media(max-width:1050px){.vsLeft{width:230px}.vsRight{width:255px}.vsHeader{height:auto;min-height:65px}.vsHeadActions{justify-content:flex-end}}@media(max-width:760px){.vsRail{width:52px}.vsRail button{font-size:9px}.vsLogo small{display:none}.vsLeft,.vsRight{position:absolute;z-index:5;top:66px;bottom:0;box-shadow:0 8px 24px #1234}.vsLeft{left:52px}.vsRight{right:0}.vsHeadActions .btn{font-size:10px}.vsHelp{display:none}}`;
style.textContent+=`
.vsCadHead h3{margin:0 0 6px}.vsCadTools,.vsCadActions{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:12px 0}.vsCadTools label{font-size:12px}.vsCadTools select{width:auto;min-width:105px;padding:7px}.vsCadDrawing{height:min(53vh,460px);background:#eaf0f3;border:1px solid #cddce2;border-radius:12px;overflow:hidden}.vsCadDrawing svg{width:100%;height:100%;touch-action:none}.vsCadStatus{margin:8px 0;padding:9px 12px;border-radius:7px;font-size:12px}.vsCadOk{background:#e9f6f1;color:#146c57}.vsCadError{background:#fff0ed;color:#a13b26}.vsCadTabs{display:grid;grid-template-columns:1fr 1fr;gap:16px}.vsCadTabs h4{margin:5px 0}.vsCadField{display:flex;gap:6px;align-items:center;margin:5px 0}.vsCadField b{width:28px;font-size:11px}.vsCadField label{font-size:10px;color:#667f8a;flex:1}.vsCadField input{width:100%;padding:6px;font-size:12px;border:1px solid #c9dbe1;border-radius:6px}.vsCadField button{background:#fff;border:1px solid #dde6e8;border-radius:6px;cursor:pointer}.modal>div:has(.vsCadDrawing){width:min(1020px,98vw);max-height:94vh}@media(max-width:700px){.vsCadTabs{grid-template-columns:1fr}.vsCadDrawing{height:330px}}
`;
document.head.append(style);
document.addEventListener('keydown',e=>{if($id('cadRoot')||(!document.body.classList.contains('vsActive')&&S.view!=='cad'))return;if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()}else if(e.key==='Delete'&&U.selected&&document.body.classList.contains('vsActive')){e.preventDefault();remove()}});const oldNavigate=navigate;navigate=function(v){if(v!=='designer'){document.body.classList.remove('vsActive');disposeStudio();}else document.body.classList.add('vsActive');return oldNavigate(v)};

// Read-only export context: reuse the existing geometry engine synchronously, then restore editor state.
window.VS.productionExport=function(payload,panelId,format,printWindow=null,capture=false){
 const p=payload?.project;if(!p||!Number.isInteger(p.revision)||!Array.isArray(p.model?.objects)||!['pdf','dxf','dwg'].includes(format))throw Error('Revisione tecnica non valida');
 const previous=S.current;
 try{
 S.current={id:p.id,title:p.title,revision:p.revision,model:structuredClone(p.model)};
 const panels=model().objects.filter(o=>['glass','mirror'].includes(o.kind)&&(panelId===undefined||o.id===panelId));
 if(!panels.length)throw Error('Lastra non disponibile');
 for(const panel of panels){const issue=panelDeliveryIssue(panel,true);if(issue)throw Error(panel.name+': '+issue)}
 const approved={revision:p.revision,title:p.title,jobTitle:payload.job.title,projectId:p.id,jobId:payload.job.id,approvedAt:payload.approved_at,capture};
 if(format==='pdf')return exportWorkshopSheet(panelId,approved,printWindow);
 const result=exportDXF(panelId,format,approved);
 if(capture&&format==='dwg'&&result)return import('/dwg-export.js').then(async ({exportDwg})=>({filename:result.filename.replace(/\.dxf$/,'.dwg'),data:await exportDwg(result.data),type:'application/acad'}));
 return result;
 }finally{S.current=previous}
};

})();
