'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const code=fs.readFileSync('public/studio.js','utf8');
const range=(a,b)=>{const start=code.indexOf(a),end=code.indexOf(b,start);assert.ok(start>=0&&end>start);return code.slice(start,end)};
const pane=(id,x,y=500)=>({id,kind:'glass',name:id,x,y,z:0,w:1000,h:1000,d:10,rx:0,ry:0,rz:0,holes:[]});
const hinge={id:'hinge',kind:'accessory',name:'Cerniera in linea',accessoryType:'cerniera',technicalUnitPrice:65,attachTo:'a',mountEdge:'right',localX:1000,localY:400,x:1000,y:400,z:5,w:70,h:65,d:35,technicalSpec:{holes:[{x:-60,y:0,r:6}],cutouts:[[[-30,-20],[0,-20],[0,20],[-30,20]]],edgeNotch:true}};
function setup(modify=()=>{}){
 const m={objects:structuredClone([pane('a',500),pane('b',1504,550),hinge]),studio:{category:'libero',settings:{}}},U={selected:'a',undo:[],redo:[]},S={current:{model:m},view:'designer'};
 modify(m.objects);let seq=0,downloaded=null;
 const ctx=vm.createContext({m,U,S,structuredClone,Math,JSON,model:()=>m,glassPanels:()=>m.objects.filter(o=>o.kind==='glass'),uid:()=>`copy-${++seq}`,mm:n=>Math.round(n*10)/10,N:(v,d=0)=>Number.isFinite(+v)?+v:d,T:()=>null,catalog:{},$id:()=>null,doorPreviews:new Map(),renderMeshes:new Map(),renderProps:()=>{},refresh:()=>{},doorOpening:p=>p.openingType==='swing'?{}:null,safeFile:v=>String(v),esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),deliveryRevision:()=> 'Bozza',deliveryFilename:()=> 'shared',download:(name,data)=>{downloaded={name,data}},toast:()=>{}});
 ctx.window=ctx;vm.runInContext(fs.readFileSync('public/geometry-core.js','utf8'),ctx);vm.runInContext(fs.readFileSync('public/vendor/polygon-clipping/polygon-clipping.umd.min.js','utf8'),ctx);vm.runInContext(fs.readFileSync('public/technical-glass-boolean.js','utf8'),ctx);
 const source=range('function historySnapshot()','function push(')+range('const cutCoordinate=','function technicalPlacement(')+range('function orientTechnicalItem(','function orientHardware(')+range('function assemblyTransform(','// Assign manufacturing panels')+range('const cadGlassMaterials=','window.VSCADBridge=')+range('function pricingModel()','function initProject()')+range('function productionTrace(','let deliveryReview;')+range('function toggleSharedGroup(','function toggleDoor(')+'let exportDXF;'+range('exportDXF=function','let dwgExportPending')+range('function productionMarkup(','function editProductionProfile(')+range('function workshopPath(','exportCSV=function');
 const api=vm.runInContext(source+';({toggleSharedGroup,sharedGroupPlans,sharedGroupLimit,sharedGroupSweep,sharedMotionPair,setSharedSwing,sharedSwingConfig,sharedSwingPlan,sharedSwingLimit,sharedSweep,duplicateSharedAssembly,sharedMountPlan,sharedMotionEnvelopes,linkSharedFitting,unlinkSharedFitting,moveSharedFitting,technicalHoles,technicalCutouts,panelMounts,withPanelMountIndex,studioDragPreview,applyStudioDragPreview,technicalGlassShape,panelDeliveryIssue,projectAssemblyIssue,pricingModel,cadManagePanel,assemblyTransform,assemblyGroupMembers,assemblyGroupTransform,assemblyPoseCollision,assemblyPathCollision,assemblyReportSnapshot,assemblyReportHtml,assemblyReportCsv,assemblyReportRows,assemblyReportFilename,assemblyEnvelopeDistance,assemblyPairPenetrates,assemblySweepParts,assemblyClearanceSweep,assemblyGlassVolumes,assemblyCollisionEnvelopes,assemblyLinearSweep,assemblyRotationSweep,assemblyMotionPose,assemblyPreviewData,assemblyPreviewCorners,assemblyRoutePose,assemblyRouteSweep,assemblyRouteCandidates,assemblyValidateRoute,undo,redo,exportDXF,exportWorkshopSheet})',ctx);
 return {m,U,api,meshes:ctx.renderMeshes,previews:ctx.doorPreviews,get downloaded(){return downloaded},get a(){return m.objects.find(p=>p.id==='a')},get b(){return m.objects.find(p=>p.id==='b')},get hinge(){return m.objects.find(p=>p.id==='hinge')}};
}
test('one shared hinge, mirrored holes and notches, independent local coordinates and one cost',()=>{
 const f=setup(),{api,m}=f;assert.equal(api.linkSharedFitting('hinge','b',4,true).ok,true);
 assert.equal(m.objects.length,3);assert.equal(api.pricingModel().accessories,65);
 assert.equal(api.technicalHoles(f.a)[0].x,940);assert.equal(api.technicalHoles(f.b)[0].x,60);assert.equal(api.technicalHoles(f.b)[0].y,350);
 assert.equal(api.technicalGlassShape(f.a).removedArea,1200);assert.equal(api.technicalGlassShape(f.b).removedArea,1200);
 assert.equal(api.panelDeliveryIssue(f.a),null);assert.equal(api.panelDeliveryIssue(f.b),null);
 assert.equal(f.a.holes.length,0);assert.equal(f.b.holes.length,0);
 api.exportDXF('b');assert.match(f.downloaded.data,/\nCIRCLE\n/);assert.match(f.downloaded.data,/\n10\n60\n20\n350\n/);
});
test('second-side conflict, gap, rotation and unconfirmed pattern leave project and history untouched',()=>{
 for(const [mod,gap,confirmed] of [[o=>o[1].holes.push({x:60,y:350,r:6}),4,true],[()=>{},5,true],[o=>o[1].ry=90,4,true],[()=>{},4,false],[o=>o[1].d=8,4,true],[o=>o.push({id:'other',kind:'accessory',attachTo:'b',localX:0,localY:350,technicalSpec:{cutouts:[[[0,-15],[20,-15],[20,15],[0,15]]],edgeNotch:true}}),4,true]]){
  const f=setup(mod),before=JSON.stringify(f.m);assert.equal(f.api.linkSharedFitting('hinge','b',gap,confirmed).ok,false);assert.equal(JSON.stringify(f.m),before);assert.equal(f.U.undo.length,0);
 }
});
test('synchronized move from second panel, undo redo, and unlink preserve primary machining',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);const initial=JSON.stringify(f.m);
 assert.equal(api.moveSharedFitting(f.hinge,'b',0,450),null);assert.equal(f.hinge.localY,500);assert.equal(f.hinge.sharedMount.localY,450);
 const moved=JSON.stringify(f.m);assert.ok(api.undo());assert.equal(JSON.stringify(f.m),initial);assert.ok(api.redo());assert.equal(JSON.stringify(f.m),moved);
 assert.ok(api.unlinkSharedFitting('hinge').ok);assert.equal(api.technicalHoles(f.b).length,0);assert.equal(api.technicalHoles(f.a).length,1);assert.equal(api.pricingModel().accessories,65);
});
test('shared panel cannot move or duplicate alone; deletion removes one shared instance and both derived patterns',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);const before=JSON.stringify(f.m);
 assert.equal(api.assemblyTransform('b',{x:1600,y:550,z:0,rx:0,ry:0,rz:0}).ok,false);
 assert.equal(api.cadManagePanel('duplicate','a').ok,false);assert.equal(api.cadManagePanel('delete','b').ok,false);assert.equal(JSON.stringify(f.m),before);
 assert.ok(api.cadManagePanel('delete','b',{confirmLinked:true}).ok);assert.equal(f.m.objects.length,1);assert.equal(api.technicalHoles(f.a).length,0);
 assert.ok(api.undo());assert.equal(JSON.stringify(f.m),before);
});

test('duplicate whole connected group remaps shared references and preserves machining and cost',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);const before=JSON.stringify(f.m);
 const result=api.duplicateSharedAssembly('b');assert.ok(result.ok,result.error);assert.equal(f.m.objects.length,6);
 const copy=f.m.objects.find(o=>o.sharedMount&&o.id!=='hinge');assert.notEqual(copy.attachTo,'a');assert.notEqual(copy.sharedMount.panelId,'b');
 const b=f.m.objects.find(o=>o.id===copy.sharedMount.panelId);assert.equal(api.technicalHoles(b)[0].x,60);assert.equal(api.panelDeliveryIssue(b),null);assert.equal(api.pricingModel().accessories,130);
 assert.ok(api.undo());assert.equal(JSON.stringify(f.m),before);
});

const angular=(angle,gx,gz,thickness=10)=>objects=>{
 const b=objects[1],rad=angle*Math.PI/180;
 Object.assign(b,{ry:angle,x:1000+gx+500*Math.cos(rad),z:gz-500*Math.sin(rad),d:thickness});
};
test('90 degree aligned edges, mirrored machining, synchronized move, DXF and duplicate',()=>{
 const f=setup(angular(90,8,0)),{api}=f;
 const r=api.linkSharedFitting('hinge','b',8,true,{angle:90,edge:'left',offsetY:0});
 assert.ok(r.ok,r.error);assert.equal(f.hinge.sharedMount.config.angle,90);
 assert.equal(api.technicalHoles(f.b)[0].x,60);assert.equal(api.technicalGlassShape(f.b).removedArea,1200);
 assert.equal(api.panelDeliveryIssue(f.a),null);assert.equal(api.panelDeliveryIssue(f.b),null);
 assert.equal(api.moveSharedFitting(f.hinge,'b',0,450),null);assert.equal(f.hinge.localY,500);assert.equal(f.hinge.sharedMount.localY,450);
 api.exportDXF('b');assert.match(f.downloaded.data,/\n10\n60\n20\n450\n/);
 const copy=api.duplicateSharedAssembly('a');assert.ok(copy.ok,copy.error);assert.equal(api.pricingModel().accessories,130);
 const newHinge=f.m.objects.find(o=>o.sharedMount&&o.id!=='hinge');
 const newB=f.m.objects.find(o=>o.id===newHinge.sharedMount.panelId);assert.equal(api.panelDeliveryIssue(newB),null);
});
test('45 and 135 degree examples are valid, invalid gap or interpenetration is atomic',()=>{
 for(const [angle,gx,gz] of [[45,18,0],[135,8,-18]]){
  const f=setup(angular(angle,gx,gz)),r=f.api.linkSharedFitting('hinge','b',Math.round(Math.hypot(gx,gz)*10)/10,true,{angle,edge:'left',offsetY:0});
  assert.ok(r.ok,r.error);assert.equal(f.api.panelDeliveryIssue(f.b),null);
 }
 for(const [mod,gap,options] of [[angular(90,4,0),4,{angle:90,edge:'left'}],[angular(90,8,0),7,{angle:90,edge:'left'}],[angular(90,8,0),8,{angle:45,edge:'left'}],[angular(90,8,0),8,{angle:90,edge:'right'}],[angular(90,8,0),8,{angle:90}]]){
  const f=setup(mod),before=JSON.stringify(f.m);assert.equal(f.api.linkSharedFitting('hinge','b',gap,true,options).ok,false);assert.equal(JSON.stringify(f.m),before);assert.equal(f.U.undo.length,0);
 }
});
const secondSheet={id:'side-b-approved',code:'HINGE-B',category:'cerniera',status:'approved',glass_min:10,glass_max:14,cut_spec:{holes:[{x:82,y:10,r:8}],cutouts:[[[0,-15],[22,-15],[22,15],[0,15]]],edgeNotch:true}};
test('different thickness and non-symmetric approved side B snapshot with separate datum',()=>{
 const f=setup(angular(90,10,0,12)),{api}=f;
 const r=api.linkSharedFitting('hinge','b',10,true,{angle:90,edge:'left',offsetY:25,sheet:secondSheet});
 assert.ok(r.ok,r.error);assert.equal(f.hinge.sharedMount.config.sheet.id,secondSheet.id);assert.equal(api.technicalHoles(f.a)[0].r,6);
 const hole=api.technicalHoles(f.b)[0];assert.equal(hole.x,82);assert.equal(hole.y,385);assert.equal(hole.r,8);
 assert.equal(api.technicalGlassShape(f.b).removedArea,660);assert.equal(api.pricingModel().accessories,65);
 assert.equal(api.panelDeliveryIssue(f.b),null);
 // Persisted snapshot and movement remain independent of current library contents.
 assert.equal(api.moveSharedFitting(f.hinge,'b',0,425),null);assert.equal(api.technicalHoles(f.b)[0].y,435);assert.equal(api.panelDeliveryIssue(f.b),null);
});
test('different thickness without approved matching sheet or invalid second datum is rejected',()=>{
 for(const options of [{angle:90,edge:'left'},{angle:90,edge:'left',sheet:{...secondSheet,status:'draft'}},{angle:90,edge:'left',sheet:{...secondSheet,glass_max:11}},{angle:90,edge:'left',offsetY:1000,sheet:secondSheet}]){
  const f=setup(angular(90,10,0,12)),before=JSON.stringify(f.m);assert.equal(f.api.linkSharedFitting('hinge','b',10,true,options).ok,false);assert.equal(JSON.stringify(f.m),before);
 }
});

const swing={axisX:-2,axisZ:5,direction:1,maxAngle:90,confirmed:true};
test('shared swing config is preview-only, both closed machining schemas and cost unchanged, undo and duplicate remap',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 const closed=JSON.stringify(f.m),holes=JSON.stringify(api.technicalHoles(f.b));
 api.exportDXF('b');const dxf=f.downloaded.data;
 const r=api.setSharedSwing('b',swing);assert.ok(r.ok,r.error);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);assert.ok(plan.ok,plan.error);
 assert.equal(plan.pivot.x,1002);assert.equal(plan.pivot.z,5);
 assert.equal(JSON.stringify(api.technicalHoles(f.b)),holes);assert.equal(api.panelDeliveryIssue(f.b),null);
 assert.equal(api.pricingModel().accessories,65);api.exportDXF('b');assert.equal(f.downloaded.data,dxf);
 assert.equal(api.setSharedSwing('a',swing).ok,false);
 assert.ok(api.undo());assert.equal(JSON.stringify(f.m),closed);assert.ok(api.redo());
 const copy=api.duplicateSharedAssembly('b');assert.ok(copy.ok,copy.error);
 const newHinge=f.m.objects.find(o=>o.id!=='hinge'&&o.sharedMotion);assert.deepEqual(Array.from(newHinge.sharedMotion.hingeIds),[newHinge.id]);
 const newB=f.m.objects.find(o=>o.id===newHinge.sharedMount.panelId);assert.ok(api.sharedSwingPlan(newB,newHinge.sharedMotion).ok);
 assert.ok(api.setSharedSwing('b',null).ok);assert.equal(f.hinge.sharedMotion,undefined);
});
test('shared swing checks all hinges and refuses stale confirmations or invalid parameters',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 for(const invalid of [{...swing,confirmed:false},{...swing,axisX:101},{...swing,direction:0},{...swing,maxAngle:181}]){
  const before=JSON.stringify(f.m);assert.equal(api.setSharedSwing('b',invalid).ok,false);assert.equal(JSON.stringify(f.m),before);
 }
 assert.ok(api.setSharedSwing('b',swing).ok);
 const second=structuredClone(f.hinge);second.id='second';delete second.sharedMotion;second.localY=700;delete second.sharedMount;f.m.objects.push(second);
 assert.ok(api.linkSharedFitting('second','b',4,true).ok);
 assert.equal(api.sharedSwingPlan(f.b,f.hinge.sharedMotion).ok,false);
 assert.ok(api.setSharedSwing('b',swing).ok);assert.equal(f.hinge.sharedMotion.hingeIds.length,2);
 assert.ok(api.unlinkSharedFitting('second').ok);assert.equal(api.sharedSwingPlan(f.b,f.hinge.sharedMotion).ok,false);
});
test('swept thick glass envelopes support full, restricted, blocked and vertically clear motion',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',swing).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);assert.ok(plan.ok);
 const free=api.sharedSwingLimit(f.b,plan);assert.equal(free.angle,Math.PI/2);
 const wall={id:'wall',name:'Parete',kind:'wall',x:1400,y:550,z:-400,w:20,h:1000,d:20,ry:0};
 f.m.objects.push(wall);const blocked=api.sharedSwingLimit(f.b,plan);assert.ok(blocked.angle>0&&blocked.angle<Math.PI/2);assert.equal(blocked.blocker,'Parete');
 wall.y=2500;assert.equal(api.sharedSwingLimit(f.b,plan).angle,Math.PI/2);
 wall.y=550;wall.x=f.b.x;wall.z=f.b.z;assert.equal(api.sharedSwingLimit(f.b,plan).initial,true);
 wall.rx=10;assert.equal(api.sharedSwingLimit(f.b,plan).unsupported,true);
});

test('moving accessories and fixed hardware participate in the swept envelopes, own glass does not',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);
 const handle={id:'handle',name:'Maniglia mobile',kind:'accessory',attachTo:'b',x:1900,y:550,z:100,w:10,h:20,d:10,ry:0};
 const fixed={id:'knob',name:'Pomolo fisso',kind:'accessory',x:1904,y:550,z:65,w:12,h:20,d:12,ry:0};
 const calls=[],bounds=o=>{calls.push(o.id);return {boxes:[o],approximate:o.id==='handle'}};
 f.m.objects.push(handle,fixed);
 const before=JSON.stringify(f.m);
 const result=api.sharedSwingLimit(f.b,plan,f.m.objects,bounds);
 assert.ok(result.angle>0&&result.angle<.15,result.angle);assert.equal(result.blocker,'Pomolo fisso');assert.equal(result.moving,'Maniglia mobile');
 assert.deepEqual(Array.from(result.approximate),['Maniglia mobile']);assert.equal(result.matingHingesExcluded,1);assert.deepEqual(calls,['handle','knob']);
 assert.equal(JSON.stringify(f.m),before);
 // The moving handle may occupy its own glass; that intentional connection is not an obstacle.
 fixed.y=3500;handle.z=0;
 assert.equal(api.sharedSwingLimit(f.b,plan,f.m.objects,bounds).angle,Math.PI/2);
 // A fixed accessory protruding into the leaf is detected even if the glass alone is clear.
 fixed.y=550;fixed.x=f.b.x;fixed.z=f.b.z;
 const blocked=api.sharedSwingLimit(f.b,plan,f.m.objects,bounds);assert.equal(blocked.angle,0);assert.equal(blocked.initial,true);assert.equal(blocked.blocker,'Pomolo fisso');
});
test('hardware descendant follows moving panel; pending or unverified geometry blocks simulation',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);
 const handle={id:'handle',kind:'accessory',attachTo:'b',name:'Maniglia',x:1900,y:550,z:100,w:10,h:20,d:10};
 const cap={...handle,id:'cap',attachTo:'handle',name:'Terminale',z:120};
 f.m.objects.push(handle,cap);
 assert.equal(api.sharedSwingLimit(f.b,plan,f.m.objects,o=>({boxes:[o]})).angle,Math.PI/2);
 const pending=api.sharedSwingLimit(f.b,plan,f.m.objects,o=>o.id==='cap'?{pending:true}:{boxes:[o]});assert.equal(pending.pending,true);assert.equal(pending.blocker,'Terminale');
 const invalid=api.sharedSwingLimit(f.b,plan,f.m.objects,o=>o.id==='cap'?{boxes:[{...o,d:NaN}]}:{boxes:[o]});assert.equal(invalid.unsupported,true);
 assert.equal(api.sharedSwingLimit(f.b,plan).unsupported,true);
});

function doubleLeaf(){
 const f=setup(o=>{
  o.push(pane('c',-504,550),{...structuredClone(hinge),id:'hinge-c',attachTo:'c',x:-4});
 });
 assert.ok(f.api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(f.api.linkSharedFitting('hinge-c','a',4,true).ok);
 const b=f.api.setSharedSwing('b',{...swing,axisZ:-5});
 const c=f.api.setSharedSwing('c',{...swing,axisX:2,axisZ:-5,direction:-1,maxAngle:80});
 assert.ok(b.ok,b.error);assert.ok(c.ok,c.error);return f;
}
test('simultaneous independent leaves retain individual angles and closed manufacturing model',()=>{
 const f=doubleLeaf(),{api}=f;const before=JSON.stringify(f.m);
 const group=api.sharedGroupPlans();assert.ok(group.ok,group.error);assert.equal(group.entries.length,2);
 const result=api.sharedGroupLimit(group.entries);assert.equal(result.fraction,1);
 api.toggleSharedGroup();assert.equal(f.previews.size,2);
 assert.equal(f.previews.get('b').limit.angle,Math.PI/2);
 assert.equal(f.previews.get('c').limit.angle,80*Math.PI/180);
 assert.equal(f.previews.get('b').target,1);assert.equal(f.previews.get('c').target,1);
 api.toggleSharedGroup();assert.equal(f.previews.get('b').target,0);assert.equal(f.previews.get('c').target,0);
 api.toggleSharedGroup();assert.equal(f.previews.get('b').target,1);assert.equal(f.previews.get('c').target,1);
 assert.equal(JSON.stringify(f.m),before);assert.equal(api.pricingModel().accessories,130);
});
test('two independently clear trajectories collide when run simultaneously',()=>{
 const f=setup(),{api}=f;
 const a={id:'a',name:'Anta A',x:500,y:500,z:0,w:20,h:1000,d:20,ry:0},b={id:'b',name:'Anta B',x:706,y:500,z:-500,w:20,h:1000,d:20,ry:0};
 const groups=[{boxes:[a],pivot:{x:0,z:0},angle:Math.PI/2},{boxes:[b],pivot:{x:706,z:0},angle:Math.PI/2}];
 assert.equal(api.sharedSweep(a,[b],groups[0].pivot,1,Math.PI/2).angle,Math.PI/2);
 assert.equal(api.sharedSweep(b,[a],groups[1].pivot,1,Math.PI/2).angle,Math.PI/2);
 const result=api.sharedGroupSweep(groups,[]);
 assert.ok(result.fraction>.4&&result.fraction<.5,result.fraction);assert.equal(result.moving,'Anta A');assert.equal(result.blocker,'Anta B');
 b.y=3000;assert.equal(api.sharedGroupSweep(groups,[]).fraction,1);
});
test('group shares earliest limit from static obstacles, rejects conflicts and loading assets',()=>{
 const f=doubleLeaf(),{api}=f;const group=api.sharedGroupPlans();assert.ok(group.ok);
 const wall={id:'wall',name:'Parete',kind:'wall',x:1400,y:550,z:-400,w:20,h:1000,d:20,ry:0};
 f.m.objects.push(wall);
 const result=api.sharedGroupLimit(group.entries);assert.ok(result.fraction>0&&result.fraction<1);
 assert.equal(result.blocker,'Parete');assert.equal(result.moving,'b');
 const accessory={id:'pending',kind:'accessory',name:'Accessori in caricamento',attachTo:'c',x:-200,y:550,z:30,w:10,h:20,d:10};
 f.m.objects.push(accessory);
 const waiting=api.sharedGroupLimit(group.entries,f.m.objects,o=>o.id==='pending'?{pending:true}:{boxes:[o]});assert.equal(waiting.pending,true);
 f.m.objects.pop();wall.x=f.b.x;wall.z=f.b.z;
 const blocked=api.sharedGroupLimit(group.entries);assert.equal(blocked.fraction,0);assert.equal(blocked.initial,true);
});

test('calibrated movable hinge part detects external collision even with unreviewed internal contacts',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion),{x,z}=plan.pivot;
 f.meshes.set('hinge',{userData:{assetStatus:'shared-original'}});
 const part=(index,role,px,pz,reviewed=false,contacts=[])=>({id:'hinge',name:role+' '+index,x:px,y:400,z:pz,w:4,h:10,d:4,ry:0,hingePart:{index,role,panelId:role==='B'?'b':role==='A'?'a':null,panels:['a','b'],reviewed,contacts}});
 const boxes=[part(0,'A',x-10,z+40),part(1,'B',x,z+40),part(2,'pin',x,z)];
 const bounds=o=>o.id==='hinge'?{split:true,boxes}:{boxes:[o]};
 const free=api.sharedSwingLimit(f.b,plan,f.m.objects,bounds);assert.equal(free.angle,Math.PI/2);assert.equal(free.calibratedHinges,1);assert.equal(free.matingHingesExcluded,0);assert.equal(free.internalUnreviewed.length,1);
 const obstacle={id:'knob',name:'Ostacolo',kind:'accessory',x:x+20,y:400,z:z+Math.sqrt(1200),w:4,h:10,d:4};
 f.m.objects.push(obstacle);
 const result=api.sharedSwingLimit(f.b,plan,f.m.objects,bounds);
 assert.ok(result.angle>.2&&result.angle<.7,result.angle);assert.equal(result.moving,'B 1');assert.equal(result.blocker,'Ostacolo');
 assert.equal(api.sharedSwingLimit(f.b,plan,f.m.objects,()=>({error:'Mesh mancante'})).unsupported,true);
});
test('reviewed internal hinge pairs restrict travel, only explicit contact pairs are skipped',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion),{x,z}=plan.pivot;
 f.meshes.set('hinge',{userData:{assetStatus:'shared-original'}});
 const part=(index,role,px,pz)=>({id:'hinge',name:role+' '+index,x:px,y:400,z:pz,w:4,h:10,d:4,ry:0,hingePart:{index,role,panelId:role==='B'?'b':role==='A'?'a':null,panels:['a','b'],reviewed:true,contacts:[]}});
 const boxes=[part(0,'A',x+20,z+Math.sqrt(1200)),part(1,'B',x,z+40),part(2,'pin',x,z)];
 const bounds=()=>({split:true,boxes});
 const result=api.sharedSwingLimit(f.b,plan,f.m.objects,bounds);
 assert.ok(result.angle>.2&&result.angle<.7,result.angle);assert.equal(result.blocker,'A 0');assert.equal(result.internalUnreviewed.length,0);
 const groupResult=api.sharedGroupLimit([{panel:f.b,plan}],f.m.objects,bounds);assert.ok(groupResult.fraction>0&&groupResult.fraction<1);
 for(const box of boxes)box.hingePart.contacts=[[0,1]];
 assert.equal(api.sharedSwingLimit(f.b,plan,f.m.objects,bounds).angle,Math.PI/2);
 assert.equal(api.sharedGroupLimit([{panel:f.b,plan}],f.m.objects,bounds).fraction,1);
 // A different pin contact is still checked.
 boxes[2].x=boxes[1].x;boxes[2].z=boxes[1].z;
 assert.equal(api.sharedSwingLimit(f.b,plan,f.m.objects,bounds).initial,true);
});
test('declared contacts apply only within the same physical hinge, never between independent hinges',()=>{
 const {api}=setup();
 const a={id:'hinge-1',name:'Piastra mobile A',x:500,y:500,z:0,w:20,h:20,d:20,ry:0,hingePart:{index:0,role:'B',panelId:'b',panels:['a','b'],reviewed:true,contacts:[[0,1]]}};
 const b={id:'hinge-2',name:'Piastra mobile B',x:706,y:500,z:-500,w:20,h:20,d:20,ry:0,hingePart:{index:1,role:'A',panelId:'c',panels:['a','c'],reviewed:true,contacts:[[0,1]]}};
 const groups=[{boxes:[a],pivot:{x:0,z:0},angle:Math.PI/2},{boxes:[b],pivot:{x:706,z:0},angle:Math.PI/2}];
 const result=api.sharedGroupSweep(groups,[]);
 assert.ok(result.fraction>.4&&result.fraction<.5);assert.equal(result.blocker,'Piastra mobile B');
});
test('convex footprint narrows group sweep without disabling collision or identity diagnostics',()=>{
 const {api}=setup(),a={id:'diamond',name:'Cerniera',x:0,y:0,z:0,w:20,h:20,d:20,ry:0,footprint:[[0,-10],[10,0],[0,10],[-10,0]],meshIndex:2};
 const blocker={id:'wall',name:'Parete',x:8,y:0,z:8,w:1,h:10,d:1,ry:0};
 const groups=[{boxes:[a],pivot:{x:0,z:0},angle:.05}];
 assert.equal(api.sharedGroupSweep(groups,[blocker]).fraction,1);
 blocker.x=6.6;blocker.z=6.6;groups[0].angle=Math.PI/4;
 const limit=api.sharedGroupSweep(groups,[blocker]);assert.ok(limit.fraction>0&&limit.fraction<1);
 assert.equal(limit.movingRef.meshIndex,2);assert.equal(limit.blockerRef.id,'wall');
});

test('concave sub-prisms are used in synchronized motion and preserve first interference identity',()=>{
 const {api}=setup();
 const ring={id:'ring',name:'Ghiera',x:0,y:0,z:0,w:40,h:10,d:40,ry:0,meshIndex:3,cells:[[-15,0,10,40],[15,0,10,40],[0,-15,20,10],[0,15,20,10]]};
 const knob={id:'pin',name:'Perno',x:0,y:0,z:0,w:2,h:4,d:2,ry:0};
 const groups=[{boxes:[ring],pivot:{x:0,z:0},angle:Math.PI/2},{boxes:[knob],pivot:{x:0,z:0},angle:-Math.PI/2}];
 assert.equal(api.sharedGroupSweep(groups,[]).fraction,1);
 groups[0].pivot.x=20;
 const result=api.sharedGroupSweep(groups,[]);
 assert.ok(result.fraction>0&&result.fraction<1,result.fraction);assert.equal(result.movingRef.meshIndex,3);assert.equal(result.blockerRef.id,'pin');
});

test('complex concave scenes revert to conservative footprints without altering the input',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);
 const cells=Array.from({length:16},(_,i)=>[i-7.5,0,1,10]);
 for(let i=0;i<5;i++)f.m.objects.push({id:'moving-'+i,name:'Mobile '+i,kind:'accessory',attachTo:'b',x:1700,y:600+i*50,z:30,w:16,h:10,d:10,ry:0,cells});
 for(let i=0;i<5;i++)f.m.objects.push({id:'fixed-'+i,name:'Fisso '+i,kind:'accessory',x:1700,y:3000+i*50,z:30,w:16,h:10,d:10,ry:0,cells});
 const before=JSON.stringify(f.m);
 const result=api.sharedSwingLimit(f.b,plan,f.m.objects,o=>({boxes:[o]}));
 assert.equal(result.concaveFallback,true);assert.equal(result.concaveCount,0);assert.equal(result.angle,Math.PI/2);assert.equal(JSON.stringify(f.m),before);
});

test('simulation clearance is optional for legacy projects, validated and retained without altering DXF',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',swing).ok);delete f.hinge.sharedMotion.clearanceMm;
 assert.equal(api.sharedSwingPlan(f.b,f.hinge.sharedMotion).config.clearanceMm,0);
 api.exportDXF('b');const dxf=f.downloaded.data;
 for(const clearanceMm of [-1,21,NaN,null,'2']){const before=JSON.stringify(f.m);assert.equal(api.setSharedSwing('b',{...swing,clearanceMm}).ok,false);assert.equal(JSON.stringify(f.m),before)}
 assert.ok(api.setSharedSwing('b',{...swing,clearanceMm:2.5}).ok);
 assert.equal(f.hinge.sharedMotion.clearanceMm,2.5);api.exportDXF('b');assert.equal(f.downloaded.data,dxf);
 assert.equal(api.pricingModel().accessories,65);
 const copy=api.duplicateSharedAssembly('b');assert.ok(copy.ok,copy.error);
 assert.equal(f.m.objects.find(o=>o.id!=='hinge'&&o.sharedMotion).sharedMotion.clearanceMm,2.5);
});
test('simultaneous movement uses the larger of the two margins and compares vertical sub-volumes',()=>{
 const {api}=setup(),a={id:'frame',x:0,y:0,z:0,w:20,h:40,d:20,ry:0,volumes:[[0,-15,0,20,10,20],[0,15,0,20,10,20]]},b={id:'pin',x:0,y:0,z:0,w:2,h:2,d:2,ry:0};
 const groups=[{boxes:[a],pivot:{x:0,z:0},angle:Math.PI/2,clearanceMm:1},{boxes:[b],pivot:{x:0,z:0},angle:-Math.PI/2,clearanceMm:0}];
 assert.equal(api.sharedGroupSweep(groups,[]).fraction,1);
 groups[1].clearanceMm=10;const result=api.sharedGroupSweep(groups,[]);
 assert.equal(result.initial,true);assert.equal(result.clearanceMm,10);
 groups[1].clearanceMm=0;b.y=15;assert.equal(api.sharedGroupSweep(groups,[]).initial,true);
});
test('volume complexity falls back conservatively without changing project or source bounds',()=>{
 const f=setup(),{api}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.setSharedSwing('b',{...swing,axisZ:-5}).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion),volumes=Array.from({length:24},(_,i)=>[i-11.5,0,0,1,10,10]);
 for(let i=0;i<4;i++)f.m.objects.push({id:'vm'+i,kind:'accessory',attachTo:'b',x:1700,y:600+i*50,z:30,w:24,h:10,d:10,ry:0,volumes});
 for(let i=0;i<4;i++)f.m.objects.push({id:'vf'+i,kind:'accessory',x:1700,y:3000+i*50,z:30,w:24,h:10,d:10,ry:0,volumes});
 const before=JSON.stringify(f.m),result=api.sharedSwingLimit(f.b,plan,f.m.objects,o=>({boxes:[o]}));
 assert.equal(result.volumeFallback,true);assert.equal(result.volumeCount,0);assert.equal(result.angle,Math.PI/2);assert.equal(JSON.stringify(f.m),before);
});

test('production limits on shared mount block DXF without changing geometry or preventing editing',()=>{
 const f=setup(),{api}=f;assert.equal(api.linkSharedFitting('hinge','b',4,true).ok,true);
 f.b.productionProfile={version:1,reference:'Test sintetico',limits:{edge:30},scope:{thickness:10,material:'clear'}};
 const original=JSON.stringify(f.m);
 assert.equal(api.panelDeliveryIssue(f.b),null);
 assert.match(api.panelDeliveryIssue(f.b,true),/minimo 30 mm/);
 api.exportDXF('b');assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),original);
 f.b.productionProfile.limits.edge=24;
 assert.equal(api.panelDeliveryIssue(f.b,true),null);
 api.exportDXF('b');assert.match(f.downloaded.data,/CIRCLE/);
 f.b.productionProfile.scope.thickness=8;
 assert.match(api.panelDeliveryIssue(f.b,true),/riconferma/);
});

test('production export checks the same preserved bulges written to DXF',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const f=setup(),b=f.b;
 const q=Math.tan(Math.PI/8),points=[[200,100],[100,200],[0,100],[100,0]],bulges=[q,q,q,q];
 b.w=200;b.h=200;b.cadProfile={points,bulges};b.shape=G.tessellateProfile(points,bulges,.35);
 const at=100+90/Math.sqrt(2);b.holes=[{x:at,y:at,r:5}];
 b.productionProfile={version:1,reference:'Synthetic arc test',limits:{edge:5},scope:{thickness:10,material:'clear'}};
 assert.equal(f.api.panelDeliveryIssue(b,true),null);
 f.api.exportDXF('b');assert.match(f.downloaded.data,/LWPOLYLINE/);assert.match(f.downloaded.data,/\n42\n0\.414213/);
 b.productionProfile.limits.edge=5.1;assert.match(f.api.panelDeliveryIssue(b,true),/minimo 5.1 mm/);
});

test('workshop drawing preserves analytic arcs and labels the machining references',()=>{
 const ctx=vm.createContext({Math,Number,esc:String,N:v=>Number(v)});
 ctx.window=ctx;vm.runInContext(fs.readFileSync('public/geometry-core.js','utf8'),ctx);
 const api=vm.runInContext(range('function workshopPath(','function exportWorkshopSheet(')+';({workshopPath,workshopProfileTable,workshopDrawing})',ctx);
 const profile={points:[[0,0],[100,0],[100,200],[0,200]],bulges:[Math.tan(Math.PI/8),0,0,0]};
 const snapshot=JSON.stringify(profile);
 assert.match(api.workshopPath(profile),/A [\d.]+ [\d.]+ 0 0 0 100 0/);
 assert.match(api.workshopProfileTable(profile,'Contorno'),/Arco R 70.711 · 90°/);
 const svg=api.workshopDrawing({w:100,h:200},null,[{x:50,y:100,r:5}],{profiles:{outline:profile,voids:[]}});
 assert.match(svg,/100 mm/);assert.match(svg,/220\.711 mm/);assert.match(svg,/>F1</);assert.match(svg,/>P1</);
 assert.equal(JSON.stringify(profile),snapshot);
});

test('DXF exports a rotated oblong as one closed native profile, not tessellated lines',()=>{
 const f=setup(),h={x:400,y:500,r:8,type:'slot',length:70,angle:37};
 f.b.holes=[h];const before=JSON.stringify(f.m);
 assert.equal(f.api.panelDeliveryIssue(f.b,true),null);
 f.api.exportDXF('b');const d=f.downloaded.data;
 assert.match(d,/\nLWPOLYLINE\n100\nAcDbEntity\n8\nLASTRA_2_ASOLE\n100\nAcDbPolyline\n90\n4\n70\n1\n/);
 assert.equal((d.match(/\n42\n1\n/g)||[]).length,2);
 assert.doesNotMatch(d,/\nLINE\n8\nLASTRA_2_ASOLE\n/);
 assert.equal(JSON.stringify(f.m),before);
});

test('preflight blocks orphaned, cyclic and ambiguous attachments without changing the model',()=>{
 for(const [change,expected] of [
  [f=>{f.hinge.attachTo='missing'},/mancante/],
  [f=>{f.m.objects.push({...f.b})},/duplicato/],
  [f=>{f.a.attachTo=f.hinge.id},/ciclico/],
  [f=>{f.hinge.sharedMount={panelId:'missing'}},/condiviso/],
  [f=>{delete f.hinge.attachTo},/senza lastra/]
 ]){
  const f=setup();assert.equal(f.api.projectAssemblyIssue(),null);change(f);
  assert.match(f.api.projectAssemblyIssue(),expected);const before=JSON.stringify(f.m);
  f.api.exportDXF('b');assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),before);
 }
 const f=setup();assert.equal(f.api.linkSharedFitting('hinge','b',4,true).ok,true);
 assert.equal(f.api.projectAssemblyIssue(),null);f.api.exportDXF();assert.ok(f.downloaded);
});

test('rigid shared component moves three panels through chained hinges, with immutable machining and one undo',()=>{
 const f=setup(objects=>{
  objects.push(pane('c',2508,575),{...structuredClone(hinge),id:'hinge2',attachTo:'b',x:2004,y:450,localY:400});
  objects.push({id:'nested',kind:'accessory',name:'Perno',attachTo:'hinge2',x:2004,y:450,z:20,w:3,h:3,d:3});
  objects.push({id:'outside',kind:'wall',name:'Parete fissa',x:100,y:900,z:100,w:10,h:1000,d:10});
 });
 const {api,m,U}=f;
 assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 assert.ok(api.linkSharedFitting('hinge2','c',4,true).ok);
 const data=()=>JSON.stringify(m.objects.filter(o=>o.kind==='glass').map(p=>({id:p.id,holes:api.technicalHoles(p),shape:api.technicalGlassShape(p)})));
 const before=JSON.stringify(m),count=U.undo.length,geometry=data();
 api.exportDXF();const dxf=f.downloaded.data;
 const group=api.assemblyGroupMembers('b');assert.ok(group.ok,group.error);assert.equal(group.panels.length,3);assert.equal(group.hinges.length,2);
 const result=api.assemblyGroupTransform('b',{x:2100.125,y:650.23,z:-730.45,rx:0,ry:37.5,rz:0});assert.ok(result.ok,result.error);assert.equal(result.count,6);
 assert.equal(U.undo.length,count+1);assert.equal(data(),geometry);
 assert.deepEqual([f.b.x,f.b.y,f.b.z,f.b.ry],[2100.125,650.23,-730.45,37.5]);
 assert.equal(JSON.stringify(m.objects.find(o=>o.id==='outside')),JSON.stringify(JSON.parse(before).objects.find(o=>o.id==='outside')));
 assert.equal(api.panelDeliveryIssue(f.a,true),null);assert.equal(api.panelDeliveryIssue(f.b,true),null);assert.equal(api.panelDeliveryIssue(m.objects.find(o=>o.id==='c'),true),null);
 api.exportDXF();assert.equal(f.downloaded.data,dxf);
 const after=JSON.stringify(m);assert.ok(api.undo());assert.equal(JSON.stringify(m),before);assert.ok(api.redo());assert.equal(JSON.stringify(m),after);
 const noop=api.assemblyGroupTransform('b',{x:2100.125,y:650.23,z:-730.45,rx:0,ry:37.5,rz:0});assert.equal(noop.unchanged,true);assert.equal(JSON.stringify(m),after);assert.equal(U.undo.length,count+1);
});

test('angled heterogeneous hinge with approved side and simulation retains datums through repeated rigid rotations',()=>{
 const f=setup(angular(90,10,0,12)),{api}=f;
 assert.ok(api.linkSharedFitting('hinge','b',10,true,{angle:90,edge:'left',offsetY:25,sheet:secondSheet}).ok);
 assert.ok(api.setSharedSwing('b',swing).ok);
 const snapshot=JSON.stringify(f.hinge.sharedMount),motion=JSON.stringify(f.hinge.sharedMotion);
 api.exportDXF('b');const dxf=f.downloaded.data;
 for(const ry of [15.25,92.75,-137.4,0]){
  const r=api.assemblyGroupTransform('a',{x:800.123,y:700.432,z:300.789,rx:0,ry,rz:0});assert.ok(r.ok,r.error);
  assert.equal(JSON.stringify(f.hinge.sharedMount),snapshot);assert.equal(JSON.stringify(f.hinge.sharedMotion),motion);
  assert.equal(api.panelDeliveryIssue(f.b,true),null);assert.ok(api.sharedSwingPlan(f.b,f.hinge.sharedMotion).ok);
  api.exportDXF('b');assert.equal(f.downloaded.data,dxf);
 }
});

test('invalid group movement is atomic: tilted hinges, external constraints, bad datum, missing object',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 const pose={x:500,y:700,z:0,rx:0,ry:45,rz:0};
 for(const bad of [{...pose,rx:1},{...pose,rz:1},{...pose,x:NaN}]){
  const before=JSON.stringify(m),count=U.undo.length;assert.equal(api.assemblyGroupTransform('a',bad).ok,false);assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,count)
 }
 f.hinge.sharedMount.localY+=1;let before=JSON.stringify(m),count=U.undo.length;
 assert.equal(api.assemblyGroupTransform('a',pose).ok,false);assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,count);
 f.hinge.sharedMount.localY-=1;f.b.stairBinding={key:'external'};before=JSON.stringify(m);
 assert.equal(api.assemblyGroupTransform('a',pose).ok,false);assert.equal(JSON.stringify(m),before);
 delete f.b.stairBinding;f.m.objects=f.m.objects.filter(o=>o.id!=='b');before=JSON.stringify(m);
 assert.equal(api.assemblyGroupTransform('a',pose).ok,false);assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,count);
});

test('rigid placement preview and apply reject wall or glass penetration without changing the model',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 const wall={id:'wall',kind:'wall',name:'Parete',x:2000,y:500,z:500,w:2000,h:1200,d:40,ry:0};
 m.objects.push(wall);const pose={x:1500,y:500,z:500,rx:0,ry:0,rz:0},before=JSON.stringify(m),count=U.undo.length;
 const p=api.assemblyGroupTransform('a',pose,{preview:true});
 assert.equal(p.ok,false);assert.ok(p.collisions.some(c=>c.blockerId==='wall'));assert.equal(JSON.stringify(m),before);
 const blocked=api.assemblyGroupTransform('a',pose);assert.equal(blocked.ok,false);assert.equal(U.undo.length,count);assert.equal(JSON.stringify(m),before);
 wall.kind='glass';wall.name='Lastra esterna';assert.equal(api.assemblyGroupTransform('a',pose).ok,false);
 wall.z=1000;const freeBefore=JSON.stringify(m),free=api.assemblyGroupTransform('a',pose,{preview:true});
 assert.ok(free.ok,free.error);assert.equal(JSON.stringify(m),freeBefore);assert.equal(U.undo.length,count);
 assert.ok(api.assemblyGroupTransform('a',pose).ok);assert.equal(U.undo.length,count+1);
 assert.ok(api.undo());assert.equal(JSON.stringify(m),freeBefore);
});

test('floor contact is allowed, penetration and hardware-only collisions are blocked',()=>{
 const f=setup(),{api,m}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 const floor={id:'floor',kind:'floor',name:'Pavimento',x:1000,y:-50,z:300,w:4000,h:100,d:4000,ry:0};
 m.objects.push(floor);
 const pose={x:500,y:500,z:300,rx:0,ry:0,rz:0};
 assert.ok(api.assemblyGroupTransform('a',pose,{preview:true}).ok);
 assert.equal(api.assemblyGroupTransform('a',{...pose,y:499}).ok,false);
 const obstacle={id:'knob',kind:'accessory',name:'Ostacolo ferramenta',x:1000,y:400,z:320,w:5,h:5,d:5,ry:0};m.objects.push(obstacle);
 const result=api.assemblyGroupTransform('a',pose,{preview:true});
 assert.equal(result.ok,false);assert.ok(result.collisions.some(c=>c.movingId==='hinge'&&c.blockerId==='knob'));
 assert.ok(!result.collisions.some(c=>c.movingId==='a'||c.movingId==='b'));
});

test('oriented placement SAT avoids diagonal AABB false positives; tilted or unsupported geometry is conservative',()=>{
 const f=setup(),{api}=f;
 const a={id:'moving',kind:'glass',name:'Lastra',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:45};
 const b={id:'fixed',kind:'wall',name:'Parete',x:200,y:500,z:200,w:20,h:1000,d:20,ry:0};
 const check=(objects)=>api.assemblyPoseCollision(objects,new Set(['moving']),objects);
 assert.equal(check([a,b]).ok,true); // In axis-aligned bounding boxes, but outside diagonal glass.
 assert.equal(check([a,{...b,z:-200}]).ok,false);
 assert.equal(check([a,{...b,y:2000}]).ok,true);
 const tilt={...b,x:0,z:0,rx:30};assert.equal(check([a,tilt]).ok,false);
 const uncertain=check([a,{...b,curve:{radius:100}}]);assert.equal(uncertain.ok,false);assert.equal(uncertain.unverified,true);
});
test('single free panel placement check validates without changing pose or history until accepted',()=>{
 const f=setup(objects=>objects.push({id:'obstacle',kind:'wall',name:'Parete',x:500,y:500,z:500,w:1000,h:1000,d:80,ry:0}));
 const {api,m,U}=f,pose={x:500,y:500,z:500,rx:0,ry:0,rz:0},before=JSON.stringify(m);
 const result=api.assemblyTransform('a',pose,{checkCollision:true,preview:true});
 assert.equal(result.ok,false);assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,0);
 assert.equal(api.assemblyTransform('a',pose,{checkCollision:true}).ok,false);
 const safe={...pose,z:800};assert.ok(api.assemblyTransform('a',safe,{checkCollision:true,preview:true}).ok);
 assert.equal(JSON.stringify(m),before);assert.ok(api.assemblyTransform('a',safe,{checkCollision:true}).ok);assert.equal(U.undo.length,1);
});

test('placement uses translated and rotated original component bounds beyond the nominal fitting',()=>{
 const f=setup(),{api}=f;
 const source={id:'f',kind:'accessory',name:'Ferramenta GLB',x:0,y:500,z:0,w:10,h:10,d:10,ry:0};
 const target={...source,x:1000,z:1000,ry:90};
 const wall={id:'w',kind:'wall',name:'Parete',x:1000,y:500,z:900,w:10,h:100,d:10,ry:0};
 const bounds=o=>o.id==='f'?{boxes:[{id:o.id,name:'Perno originale',x:100,y:500,z:0,w:30,h:30,d:30,ry:0}]}:{error:'No mesh'};
 assert.equal(api.assemblyPoseCollision([target,wall],new Set(['f']),[source,wall]).ok,true);
 const hit=api.assemblyPoseCollision([target,wall],new Set(['f']),[source,wall],bounds);
 assert.equal(hit.ok,false);assert.equal(hit.collisions[0].moving,'Perno originale');
 const pending=api.assemblyPoseCollision([target,wall],new Set(['f']),[source,wall],()=>({pending:true}));
 assert.equal(pending.ok,false);assert.equal(pending.unverified,true);
});

test('trajectory check detects a thin wall between two clear positions and leaves project unchanged',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 m.objects.push({id:'sweep-wall',kind:'wall',name:'Parete sottile',x:500,y:500,z:500,w:800,h:1100,d:.2,ry:0});
 const pose={x:500,y:500,z:1000,rx:0,ry:0,rz:0},before=JSON.stringify(m),count=U.undo.length;
 assert.ok(api.assemblyGroupTransform('a',pose,{preview:true}).ok);
 const hit=api.assemblyGroupTransform('a',pose,{preview:true,checkPath:true});
 assert.equal(hit.ok,false);assert.equal(hit.pathBlocked,true);assert.ok(hit.fraction>.49&&hit.fraction<.5);
 assert.equal(hit.collisions[0].blockerId,'sweep-wall');assert.equal(JSON.stringify(m),before);
 assert.equal(api.assemblyGroupTransform('a',pose,{checkPath:true}).ok,false);assert.equal(U.undo.length,count);assert.equal(JSON.stringify(m),before);
 m.objects.find(o=>o.id==='sweep-wall').y=3000;
 const safeBefore=JSON.stringify(m),preview=api.assemblyGroupTransform('a',pose,{preview:true,checkPath:true});
 assert.ok(preview.ok,preview.error);assert.equal(preview.pathChecked,true);assert.equal(JSON.stringify(m),safeBefore);
 assert.ok(api.assemblyGroupTransform('a',pose,{checkPath:true}).ok);assert.equal(U.undo.length,count+1);assert.ok(api.undo());assert.equal(JSON.stringify(m),safeBefore);
});
test('continuous translation allows sliding contact and detects vertical crossings',()=>{
 const f=setup(),{api}=f;
 const a={id:'a',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0};
 const floor={id:'floor',x:0,y:-50,z:0,w:3000,h:100,d:3000,ry:0};
 assert.equal(api.assemblyLinearSweep(a,floor,[500,0,500]),null);
 assert.equal(api.assemblyLinearSweep({...a,y:600},floor,[0,-100,0]),null);
 assert.ok(api.assemblyLinearSweep({...a,y:600},floor,[0,-101,0]));
 const ceiling={...floor,y:1250};
 const hit=api.assemblyLinearSweep(a,ceiling,[0,1000,0]);assert.ok(hit);assert.ok(hit.from>.19&&hit.from<.21);
 const wall={id:'wall',x:0,y:500,z:10,w:3000,h:1000,d:10,ry:0};
 assert.equal(api.assemblyLinearSweep(a,wall,[300,0,0]),null);
});

test('rotation interval detects mid-arc interference absent at both endpoints, even at combined translation',()=>{
 const f=setup(),{api}=f;
 const a={id:'a',kind:'glass',name:'Lastra mobile',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0};
 const b={id:'b',kind:'wall',name:'Ostacolo',x:275,y:500,z:-275,w:20,h:1000,d:20,ry:0};
 const ids=new Set(['a']),source=[a,b],candidate=[{...a,ry:90},b];
 assert.ok(api.assemblyPoseCollision(candidate,ids,source).ok);assert.ok(api.assemblyPoseCollision(source,ids,source).ok);
 const hit=api.assemblyPathCollision(candidate,ids,'a',source);
 assert.equal(hit.ok,false);assert.ok(hit.fraction>.4&&hit.fraction<.6);assert.equal(hit.collisions[0].blockerId,'b');
 const combined=[{...a,x:200,ry:90},{...b,x:375}];
 const combinedSource=[a,combined[1]];
 assert.ok(api.assemblyPoseCollision(combined,ids,combinedSource).ok);
 const hit2=api.assemblyPathCollision(combined,ids,'a',combinedSource);assert.equal(hit2.ok,false);assert.ok(hit2.pathBlocked);
 const elevated=[a,{...b,y:2500}],clear=[{...a,ry:90},elevated[1]];
 assert.ok(api.assemblyPathCollision(clear,ids,'a',elevated).ok);
 const floor={...b,y:-50,x:0,z:0,w:3000,h:100,d:3000};assert.ok(api.assemblyPathCollision([{...a,ry:90},floor],ids,'a',[a,floor]).ok);
});
test('path check refuses non-rigid moves and unsupported axes; final-only placement stays available',()=>{
 const f=setup(),{api}=f;
 const a={id:'a',kind:'glass',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0};
 const b={id:'b',kind:'accessory',x:100,y:500,z:0,w:20,h:20,d:20,ry:0};
 const ids=new Set(['a','b']);
 assert.equal(api.assemblyPathCollision([{...a,x:100},{...b,x:201}],ids,'a',[a,b]).unverified,true);
 assert.equal(api.assemblyPathCollision([{...a,x:100},{...b,x:200,ry:10}],ids,'a',[a,b]).unverified,true);
 assert.equal(api.assemblyPathCollision([{...a,rx:30},b],ids,'a',[a,b]).unverified,true);
 assert.equal(api.assemblyPathCollision([{...a,ry:720},b],ids,'a',[a,b]).unverified,true);
 assert.ok(api.assemblyPoseCollision([{...a,rx:30},b],ids,[a,b]).ok);
});

test('preview returns detached solver envelopes and identical rigid motion at intermediate poses',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 m.objects.push({id:'preview-wall',kind:'wall',name:'Ostacolo',x:500,y:600,z:500,w:800,h:1500,d:1,ry:0});
 const before=JSON.stringify(m),count=U.undo.length;
 const target={x:f.a.x,y:f.a.y,z:1000,rx:0,ry:0,rz:0};
 const hit=api.assemblyGroupTransform('a',target,{preview:true,checkPath:true});
 assert.equal(hit.pathBlocked,true);const view=hit.placementPreview;
 assert.ok(view);assert.ok(view.blockerIds.includes('preview-wall'));assert.equal(view.motion.fraction,hit.fraction);
 assert.equal(view.moving.length,3);assert.equal(view.fixed[0].id,'preview-wall');
 const box=view.moving.find(b=>b.id==='a'),mid=api.assemblyMotionPose(box,view.motion.pivot,view.motion.move,view.motion.angle,.5);
 assert.equal(mid.z,500);box.x=999999;assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,count);
 const end=api.assemblyGroupTransform('a',target,{preview:true});
 assert.ok(end.ok);assert.equal(end.placementPreview.motion,null);assert.equal(end.placementPreview.moving.find(b=>b.id==='a').z,1000);
 assert.equal(JSON.stringify(m),before);
});
test('preview rotation uses the same Y pivot and oriented corners; retains reported obstacles when scene is dense',()=>{
 const {api}=setup(),a={id:'a',x:100,y:500,z:0,w:40,h:60,d:10,ry:0},pivot={x:0,y:500,z:0};
 const b=api.assemblyMotionPose(a,pivot,[20,10,40],Math.PI/2,1);
 assert.ok(Math.abs(b.x-20)<1e-8);assert.equal(b.y,510);assert.equal(b.z,-60);assert.equal(b.ry,90);
 const corners=api.assemblyPreviewCorners(b);assert.equal(corners.length,8);assert.ok(Math.abs(Math.max(...corners.map(p=>p[0]))-25)<1e-8);
 const fixed=Array.from({length:300},(_,i)=>({...a,id:'f'+i,x:1000+i*100}));
 const v=api.assemblyPreviewData([a],fixed,[{movingId:'a',blockerId:'f299'}],{pivot,move:[0,0,0],angle:Math.PI/2,fraction:0});
 assert.equal(v.fixed.length,239);assert.ok(v.fixed.some(b=>b.id==='f299'));assert.equal(v.omitted,61);
 assert.equal(v.motion.fraction,0);
});

test('alternative route is verified at every segment and applied atomically only after revalidation',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 m.objects.push({id:'route-wall',kind:'wall',name:'Parete',x:500,y:600,z:500,w:800,h:1500,d:1,ry:0});
 const before=JSON.stringify(m),count=U.undo.length,target={x:f.a.x,y:f.a.y,z:1000,rx:0,ry:0,rz:0};
 assert.equal(api.assemblyGroupTransform('a',target,{checkPath:true,preview:true}).ok,false);
 const alt=api.assemblyGroupTransform('a',target,{checkPath:true,preview:true,findRoute:true});
 assert.ok(alt.ok,alt.error);assert.ok(alt.alternativeRoute.length>2);assert.ok(alt.routeLength>1000);
 assert.equal(alt.placementPreview.motion.route.length,alt.alternativeRoute.length);assert.equal(JSON.stringify(m),before);
 assert.equal(U.undo.length,count);
 const a=alt.placementPreview.moving.find(b=>b.id==='a'),route=alt.alternativeRoute,way=api.assemblyRoutePose(a,route,1/(route.length-1));
 assert.ok(Math.abs(way.x-route[1].x)<1e-8&&Math.abs(way.y-route[1].y)<1e-8&&Math.abs(way.z-route[1].z)<1e-8);
 m.objects.push({id:'new-wall',kind:'wall',name:'Nuovo ostacolo',x:route[1].x,y:route[1].y,z:route[1].z,w:50,h:50,d:50,ry:0});
 const changed=JSON.stringify(m);const rejected=api.assemblyGroupTransform('a',target,{checkPath:true,route});
 assert.equal(rejected.ok,false);assert.equal(rejected.routeInvalid,true);assert.equal(JSON.stringify(m),changed);assert.equal(U.undo.length,count);
 m.objects.pop();assert.equal(JSON.stringify(m),before);
 const wrong=structuredClone(route);wrong[wrong.length-1].z+=1;assert.equal(api.assemblyGroupTransform('a',target,{checkPath:true,route:wrong}).ok,false);
 assert.equal(U.undo.length,count);
 const done=api.assemblyGroupTransform('a',target,{checkPath:true,route});assert.ok(done.ok,done.error);assert.equal(f.a.z,1000);assert.equal(f.b.z,1000);assert.equal(U.undo.length,count+1);
 assert.ok(api.undo());assert.equal(JSON.stringify(m),before);
});
test('bounded alternative search does not bypass an invalid final pose or claim a sealed wall is passable',()=>{
 const f=setup(),{api}=f,a={id:'a',kind:'glass',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0},wall={id:'b',kind:'wall',x:0,y:500,z:500,w:40000,h:40000,d:10,ry:0};
 const end=[{...a,z:1000},wall],ids=new Set(['a']);
 const result=api.assemblyPathCollision(end,ids,'a',[a,wall],null,true,{findRoute:true});assert.equal(result.ok,false);assert.equal(result.routeSearch.found,false);assert.equal(result.alternativeRoute,undefined);
 const g=setup();g.m.objects.push({...wall,z:1000});const target={x:g.a.x,y:g.a.y,z:1000,rx:0,ry:0,rz:0};
 assert.equal(g.api.assemblyTransform('a',target,{checkPath:true,findRoute:true,preview:true}).ok,false);
});
test('route planner can separate yaw from translation or detour around a mid-arc obstruction',()=>{
 const {api}=setup(),a={id:'a',kind:'glass',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0},wall={id:'b',kind:'wall',x:275,y:500,z:-275,w:20,h:1000,d:20,ry:0},ids=new Set(['a']);
 const r=api.assemblyPathCollision([{...a,ry:90},wall],ids,'a',[a,wall],null,true,{findRoute:true});
 assert.ok(r.ok,r.error);assert.ok(r.alternativeRoute.length>2);assert.equal(r.alternativeRoute.at(-1).ry,90);
 const final=api.assemblyRoutePose(r.placementPreview.moving[0],r.alternativeRoute,1);assert.equal(final.ry,90);assert.equal(final.x,0);assert.equal(final.z,0);
 const invalid=structuredClone(r.alternativeRoute);invalid[1].ry=100;assert.equal(api.assemblyPathCollision([{...a,ry:90},wall],ids,'a',[a,wall],null,false,{route:invalid}).ok,false);
});

test('manufactured triangular glass avoids empty-corner false positives in placement and sweep',()=>{
 const {api}=setup(),glass={...pane('g',500),shape:[[0,0],[1000,0],[0,1000]]},pin={id:'pin',kind:'accessory',x:800,y:800,z:-100,w:20,h:20,d:20,ry:0},ids=new Set(['pin']);
 const start=[pin,glass],end=[{...pin,z:100},glass];
 const result=api.assemblyPathCollision(end,ids,'pin',start);assert.ok(result.ok,result.error);assert.ok(result.detailed.includes('g'));
 assert.ok(api.assemblyPoseCollision([{...pin,z:0},glass],ids,start).ok);
 assert.equal(api.assemblyPoseCollision([{...pin,x:100,y:100,z:0},glass],ids,[pin,glass]).ok,false);
 assert.equal(api.assemblyPathCollision([{...pin,x:100,y:100,z:100},glass],ids,'pin',[{...pin,x:100,y:100},glass]).ok,false);
});
test('conservative circle and oblique slot voids permit clear normal passage and block rim collisions',()=>{
 const {api}=setup(),ids=new Set(['pin']);
 for(const hole of [{x:500,y:500,r:80},{type:'slot',x:500,y:500,r:40,length:220,angle:30}]){
  const g={...pane('g',500),holes:[hole]},pin={id:'pin',kind:'accessory',x:500,y:500,z:-100,w:20,h:20,d:20,ry:0};
  const volumes=api.assemblyGlassVolumes(g,[g]);assert.ok(volumes?.length>2,'detail available');
  const start=[pin,g],end=[{...pin,z:100},g];
  assert.ok(api.assemblyPathCollision(end,ids,'pin',start).ok);
  assert.ok(api.assemblyPoseCollision([{...pin,z:0},g],ids,start).ok);
  const rim={...pin,y:hole.r+500-5};
  assert.equal(api.assemblyPoseCollision([{...rim,z:0},g],ids,[rim,g]).ok,false);
  assert.equal(api.assemblyPathCollision([{...rim,z:100},g],ids,'pin',[rim,g]).ok,false);
  const movingGlass=[pin,{...g,z:100}],initial=[{...pin,z:0},{...g,z:-100}];
  assert.ok(api.assemblyPathCollision([initial[0],movingGlass[1]],new Set(['g']),'g',initial).ok);
 }
});
test('edge notch and internal cutout are derived from supplied mounting data, not live model',()=>{
 const {api}=setup(),g={...pane('g',500)},part={...hinge,id:'cut',attachTo:'g',x:-1000,y:500,z:0,localX:1000,localY:500,technicalSpec:{cutouts:[[[-100,-100],[10,-100],[10,100],[-100,100]],[[-400,-50],[-300,-50],[-300,50],[-400,50]]],holes:[]}},pin={id:'pin',kind:'accessory',x:950,y:500,z:-100,w:20,h:20,d:20,ry:0},ids=new Set(['pin']);
 assert.ok(api.assemblyGlassVolumes(g,[g,part])?.length>2);
 for(const x of [950,650]){
  const a={...pin,x};assert.ok(api.assemblyPathCollision([{...a,z:100},g,part],ids,'pin',[a,g,part]).ok);
 }
 const solid={...pin,x:880};assert.equal(api.assemblyPathCollision([{...solid,z:100},g,part],ids,'pin',[solid,g,part]).ok,false);
 assert.equal(api.assemblyPathCollision([{...pin,z:100},g],ids,'pin',[pin,g]).ok,false);
});
test('GLB subvolume void is respected during sweep, with conservative fallback for arc profiles',()=>{
 const {api}=setup(),pin={id:'pin',kind:'glass',x:0,y:500,z:-100,w:20,h:20,d:10,ry:0},asset={id:'asset',kind:'accessory',x:0,y:500,z:0,w:200,h:200,d:20,ry:0},ids=new Set(['pin']);
 const provider=()=>({boxes:[{...asset,volumes:[[-75,0,0,50,200,20],[75,0,0,50,200,20]]}]});
 const hit=api.assemblyPathCollision([{...pin,z:100},asset],ids,'pin',[pin,asset],provider);assert.ok(hit.ok,hit.error);assert.ok(hit.detailed.includes('asset'));
 const solid={...pin,x:75};assert.equal(api.assemblyPathCollision([{...solid,z:100},asset],ids,'pin',[solid,asset],provider).ok,false);
 const arc={...pane('g',500),holes:[{x:500,y:500,r:80}],cadProfile:{bulges:[.2,0,0,0]}},probe={...pin,x:500};
 assert.equal(api.assemblyGlassVolumes(arc,[arc]),null);
 assert.equal(api.assemblyPathCollision([{...probe,z:100},arc],ids,'pin',[probe,arc]).ok,false);
});
test('material coverage remains conservative across sloped slab seams and circular voids',()=>{
 const {api}=setup(),g={...pane('g',500),shape:[[0,0],[1000,0],[0,1000]],holes:[{x:200,y:200,r:55}]},volumes=api.assemblyGlassVolumes(g,[g]);
 assert.ok(volumes?.length>2);
 for(let y=5;y<995;y+=11)for(let x=5;x<995-y;x+=13){
  if(Math.hypot(x-200,y-200)<55)continue;
  assert.ok(volumes.some(v=>Math.abs(x-500-v[0])<=v[3]/2+1e-8&&Math.abs(y-500-v[1])<=v[4]/2+1e-8),'missing material '+x+','+y);
 }
 const flat={...pane('flat',500),holes:[{x:500,y:500,r:80}]},pin={id:'pin',kind:'glass',x:500,y:500,z:-100,w:20,h:20,d:10,ry:0};
 assert.ok(api.assemblyPathCollision([{...pin,z:100,ry:90},flat],new Set(['pin']),'pin',[pin,flat]).ok);
});

test('final clearance distinguishes collision, contact, and true diagonal distances in XYZ',()=>{
 const {api}=setup(),a={id:'a',kind:'glass',x:0,y:500,z:0,w:20,h:20,d:20,ry:0},b={id:'b',kind:'wall',x:23,y:524,z:0,w:20,h:20,d:20,ry:0},ids=new Set(['a']);
 // Horizontal gap 3, vertical gap 4: Euclidean minimum 5 mm.
 assert.ok(Math.abs(api.assemblyEnvelopeDistance(a,b)-5)<1e-8);
 const equal=api.assemblyPoseCollision([a,b],ids,[a,b],null,true,5);assert.ok(equal.ok);assert.equal(equal.nearest.distanceMm,5);
 const failing=api.assemblyPoseCollision([a,b],ids,[a,b],null,true,5.1);assert.equal(failing.ok,false);assert.equal(failing.clearanceCount,1);assert.equal(failing.penetrationCount,0);assert.equal(failing.collisions[0].kind,'clearance');
 const contact={...b,x:20,y:500};assert.ok(api.assemblyPoseCollision([a,contact],ids,[a,contact],null,true,0).ok);
 assert.equal(api.assemblyPoseCollision([a,contact],ids,[a,contact],null,true,.1).clearanceCount,1);
 const collision={...contact,x:19.5};assert.equal(api.assemblyPoseCollision([a,collision],ids,[a,collision],null,true,1).penetrationCount,1);
 const rotated={...b,x:20+Math.sqrt(200),y:500,ry:45};assert.ok(Math.abs(api.assemblyEnvelopeDistance(a,rotated)-10)<1e-8);
});
test('continuous clearance blocks a mid-path near miss, allows equality on a parallel path, and rechecks alternate route',()=>{
 const {api}=setup(),a={id:'a',kind:'glass',x:0,y:500,z:0,w:20,h:20,d:10,ry:0},b={id:'b',kind:'wall',x:22,y:500,z:500,w:20,h:500,d:20,ry:0},ids=new Set(['a']);
 const start=[a,b],end=[{...a,z:1000},b];
 assert.ok(api.assemblyPathCollision(end,ids,'a',start).ok);
 assert.ok(api.assemblyPathCollision(end,ids,'a',start,null,true,{clearanceMm:2}).ok);
 const hit=api.assemblyPathCollision(end,ids,'a',start,null,true,{clearanceMm:3});
 assert.equal(hit.ok,false);assert.equal(hit.collisions[0].kind,'clearance');assert.ok(hit.fraction>.45&&hit.fraction<.5);
 const route=api.assemblyPathCollision(end,ids,'a',start,null,true,{clearanceMm:3,findRoute:true});assert.ok(route.ok,route.error);assert.ok(route.alternativeRoute.length>2);
 assert.ok(api.assemblyPathCollision(end,ids,'a',start,null,false,{clearanceMm:3,route:route.alternativeRoute}).ok);
 // Lower than requested initial clearance must not be bypassed by a detour.
 const near={...b,z:0},initial=[a,near],final=[end[0],near];
 assert.equal(api.assemblyPathCollision(final,ids,'a',initial,null,true,{clearanceMm:3,findRoute:true}).ok,false);
});
test('configured clearance is applied to machined voids and rigid rotation, not only final collision',()=>{
 const {api}=setup(),a={id:'a',kind:'glass',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0},wall={id:'wall',kind:'wall',x:280,y:500,z:-300,w:10,h:1000,d:10,ry:0},ids=new Set(['a']);
 // A separate pure yaw case: the vertically separated bodies have a 3 mm gap.
 const high={...wall,y:1503,x:275,z:-275};
 const start=[a,high],end=[{...a,ry:90},high];assert.ok(api.assemblyPathCollision(end,ids,'a',start,null,false,{clearanceMm:3}).ok);
 assert.equal(api.assemblyPathCollision(end,ids,'a',start,null,false,{clearanceMm:4}).ok,false);
 const glass={...pane('g',500),holes:[{x:500,y:500,r:80}]},pin={id:'pin',kind:'glass',x:500,y:500,z:-100,w:20,h:20,d:10,ry:0},pids=new Set(['pin']);
 const start2=[pin,glass],end2=[{...pin,z:100,ry:90},glass];
 assert.ok(api.assemblyPathCollision(end2,pids,'pin',start2,null,false,{clearanceMm:20}).ok);
 assert.equal(api.assemblyPathCollision(end2,pids,'pin',start2,null,false,{clearanceMm:80}).ok,false);
});
test('invalid margins and insufficient final clearance leave project and history untouched, including unchanged group',()=>{
 const f=setup(),{api,m,U}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 m.objects.push({id:'margin-wall',kind:'wall',x:500,y:500,z:19,w:800,h:1000,d:10,ry:0});
 const before=JSON.stringify(m),count=U.undo.length,v={x:f.a.x,y:f.a.y,z:0,rx:0,ry:0,rz:0};
 for(const n of [-1,101,NaN,'5',null]){assert.equal(api.assemblyGroupTransform('a',v,{clearanceMm:n}).ok,false)}
 const r=api.assemblyGroupTransform('a',v,{clearanceMm:10});assert.equal(r.ok,false);assert.ok(r.clearanceCount>0);
 assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,count);
});

test('geometry report distinguishes final, direct, alternative, blocked and unverified checks and captures evaluated positions',()=>{
 const f=setup(),{api,m}=f;assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 m.objects.push({id:'report-wall',kind:'wall',name:'Parete',x:500,y:600,z:500,w:800,h:1500,d:1,ry:0});
 const target={x:f.a.x,y:f.a.y,z:1000,rx:0,ry:0,rz:0},ctx={title:'Commessa A',createdAt:'2026-12-22T11:00:00.000Z',projectId:'p1',revision:'Bozza',panelId:'a',panelName:'Lastra A',start:f.a,requested:target,checkPath:true,clearanceMm:0};
 const blocked=api.assemblyGroupTransform('a',target,{preview:true,checkPath:true});
 const report=api.assemblyReportSnapshot(ctx,blocked);
 assert.equal(report.finalStatus,'clear');assert.equal(report.pathStatus,'blocked');assert.equal(report.overall,'blocked');assert.equal(report.conflicts[0].blockerId,'report-wall');assert.equal(report.failedSegment,1);assert.equal(report.checkedTarget.z,1000);assert.ok(report.finalPairs>0);assert.ok(report.pathPairs>0);
 const before=JSON.stringify(report);m.objects[0].z=9;target.z=999;assert.equal(JSON.stringify(report),before);m.objects[0].z=0;target.z=1000;
 const alt=api.assemblyGroupTransform('a',target,{preview:true,checkPath:true,findRoute:true});assert.ok(alt.ok,alt.error);
 const altReport=api.assemblyReportSnapshot({...ctx,findRoute:true},alt);assert.equal(altReport.overall,'clear');assert.equal(altReport.pathStatus,'clear');assert.ok(altReport.route.length>2);assert.ok(altReport.routeSearch.found);assert.equal(altReport.directObstacle.blockerId,'report-wall');
 const finalOnly=api.assemblyReportSnapshot({...ctx,checkPath:false},api.assemblyGroupTransform('a',target,{preview:true}));assert.equal(finalOnly.pathStatus,'not_requested');assert.equal(finalOnly.overall,'clear');
 const rejected=api.assemblyGroupTransform('a',{...target,z:500},{preview:true,checkPath:true});
 const rejectedReport=api.assemblyReportSnapshot({...ctx,requested:{...target,z:500}},rejected);assert.equal(rejectedReport.finalStatus,'blocked');assert.equal(rejectedReport.pathStatus,'not_run');
 const failure=api.assemblyReportSnapshot(ctx,{ok:false,error:'Motore non disponibile'});assert.equal(failure.overall,'unverified');assert.equal(failure.finalStatus,'not_run');assert.equal(failure.pathStatus,'not_run');assert.equal(failure.checkedTarget,null);
});
test('report export includes every final conflict, is printable and escapes HTML and spreadsheet formulas',()=>{
 const f=setup(),{api}=f,a={...pane('only',500),name:'<script>alert(1)</script>'};
 const obstacles=Array.from({length:15},(_,i)=>({id:'wall-'+i,kind:'wall',name:i===0?'=HYPERLINK("https://example.invalid")':'Parete '+i,x:500,y:500,z:0,w:200,h:200,d:10,ry:0}));
 const ctx={title:'=SUM(1;2) <img src=x onerror=alert(1)>',createdAt:'2026-12-22T11:00:00.000Z',projectId:'p',revision:'Bozza',panelId:'only',panelName:a.name,start:a,requested:a,checkPath:false,clearanceMm:0};
 const hit=api.assemblyPoseCollision([a,...obstacles],new Set(['only']),[a,...obstacles],null,true);
 assert.equal(hit.pairCount,15);assert.equal(hit.collisions.length,12);assert.equal(hit.reportConflicts.length,15);
 const report=api.assemblyReportSnapshot(ctx,{...hit,finalStatus:'blocked',pathStatus:'not_requested',finalPairs:hit.checked,checkedTarget:a});
 assert.equal(report.conflicts.length,15);
 const csv=api.assemblyReportCsv(report),html=api.assemblyReportHtml(report);
 assert.ok(csv.startsWith('﻿'));assert.match(csv,/"'=SUM\(1;2\)/);assert.match(csv,/"'=HYPERLINK/);assert.match(csv,/wall-14/);assert.match(csv,/\r\n/);
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>|<img src=x/);assert.match(html,/Stampa \/ salva PDF/);assert.match(html,/wall-14/);
 assert.match(api.assemblyReportFilename(report),/^controllo-geometrico-[a-zA-Z0-9_-]+$/);
 assert.equal(api.assemblyReportRows(report).filter(r=>r[0]==='Incompatibilità').length,15);
});

test('saved shared shower assembly roundtrip preserves manufacturing geometry, cost and undo after a verified move',()=>{
 const original=setup(angular(90,10,0,12));
 assert.ok(original.api.linkSharedFitting('hinge','b',10,true,{angle:90,edge:'left',offsetY:25,sheet:secondSheet}).ok);
 const saved=JSON.stringify(original.m),reopened=setup(o=>o.splice(0,o.length,...JSON.parse(saved).objects));
 const {api,m,U}=reopened;
 const shapes=()=>JSON.stringify([api.technicalGlassShape(reopened.a),api.technicalGlassShape(reopened.b),api.technicalHoles(reopened.a),api.technicalHoles(reopened.b)]);
 const before=JSON.stringify(m),geometry=shapes(),cost=api.pricingModel().accessories;
 api.exportDXF('b');const dxf=reopened.downloaded.data;
 const target={x:reopened.a.x+600,y:reopened.a.y+50,z:1200,rx:0,ry:90,rz:0};
 assert.ok(api.assemblyGroupTransform('a',target,{preview:true,checkPath:true,clearanceMm:5}).ok);
 assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,0);
 const moved=api.assemblyGroupTransform('a',target,{checkPath:true,clearanceMm:5});
 assert.ok(moved.ok,moved.error);assert.equal(shapes(),geometry);assert.equal(api.pricingModel().accessories,cost);
 api.exportDXF('b');assert.equal(reopened.downloaded.data,dxf);
 assert.ok(api.undo());assert.equal(JSON.stringify(m),before);assert.ok(api.redo());assert.equal(shapes(),geometry);
});

test('large sparse placement keeps the exact nearest pair while pruning expensive distance calculations',()=>{
 const {api}=setup(),moving=Array.from({length:60},(_,i)=>({...pane('m'+i,i*1100),ry:i%4*13}));
 const fixed=Array.from({length:140},(_,i)=>({...pane('f'+i,i*1200),z:3000+i*10,ry:i%5*11}));
 const all=[...moving,...fixed],ids=new Set(moving.map(o=>o.id));
 const r=api.assemblyPoseCollision(all,ids,all,null,true,5);
 assert.ok(r.ok,r.error);assert.equal(r.checked,8400);
 // Independent exhaustive evaluation: no broad phase used in the reference.
 let nearest=null;
 for(const a of moving)for(const b of fixed){
  const distanceMm=api.assemblyEnvelopeDistance(a,b);
  if(!nearest||distanceMm<nearest.distanceMm)nearest={movingId:a.id,blockerId:b.id,distanceMm};
 }
 assert.equal(r.nearest.movingId,nearest.movingId);assert.equal(r.nearest.blockerId,nearest.blockerId);assert.equal(r.nearest.distanceMm,nearest.distanceMm);
 assert.ok(r.distanceStats.pairsMeasured<100);assert.equal(r.distanceStats.pairsMeasured+r.distanceStats.pairsPruned,8400);
 const route=[{x:0,y:500,z:0,ry:0},{x:0,y:500,z:900,ry:0}];
 const sweep=api.assemblyRouteSweep(moving,fixed,route,{used:0,limit:100000,pairs:0,pairLimit:200000},5);
 assert.equal(sweep.earliest,undefined);assert.equal(sweep.checked,8400);assert.equal(sweep.sweepStats.pairsPruned,8400);
});
test('broad phase preserves exhaustive conflict and nearest results for detailed and rotated parts',()=>{
 const {api}=setup(),glass={...pane('g',500),holes:[{x:500,y:500,r:80}],shape:[[0,0],[1000,0],[1000,1000],[0,1000]]};
 const asset={id:'asset',kind:'accessory',x:1600,y:500,z:0,w:200,h:200,d:20,ry:25};
 const pins=Array.from({length:12},(_,i)=>({id:'pin'+i,kind:'glass',x:400+i*115,y:500,z:i%3*12,w:20,h:20,d:10,ry:i*17}));
 const walls=Array.from({length:12},(_,i)=>({id:'wall'+i,kind:'wall',x:900+i*140,y:500,z:40+i*20,w:40,h:200,d:20,ry:i*11}));
 const all=[...pins,glass,asset,...walls],ids=new Set(pins.map(o=>o.id));
 const provider=()=>({boxes:[{...asset,volumes:[[-75,0,0,50,200,20],[75,0,0,50,200,20]]}]});
 const pack=api.assemblyCollisionEnvelopes(all,ids,all,provider);assert.ok(pack.ok);
 let closest=null;const expected=new Map(),margin=6;
 for(const a of pack.moving)for(const b of pack.fixed){
  let distance=Infinity;
  for(const p of api.assemblySweepParts(a))for(const q of api.assemblySweepParts(b))distance=Math.min(distance,api.assemblyEnvelopeDistance(p,q));
  if(!closest||distance<closest.distanceMm)closest={movingId:a.id,blockerId:b.id,distanceMm:distance};
  const hit=api.assemblyPairPenetrates(a,b);
  if(hit||distance<margin-1e-8)expected.set(a.id+'|'+b.id,{kind:hit?'collision':'clearance',distanceMm:distance});
 }
 const r=api.assemblyPoseCollision(all,ids,all,provider,true,margin);
 assert.equal(r.pairCount,expected.size);assert.equal(r.nearest.distanceMm,closest.distanceMm);assert.equal(r.nearest.movingId,closest.movingId);assert.equal(r.nearest.blockerId,closest.blockerId);
 for(const c of r.reportConflicts){const e=expected.get(c.movingId+'|'+c.blockerId);assert.ok(e);assert.equal(c.kind,e.kind);assert.equal(c.distanceMm,e.distanceMm)}
 assert.ok(r.distanceStats.pairsPruned>0);
});
test('swept bounds keep interior angular obstacles, tangencies and exact margin cases in the narrow phase',()=>{
 const {api}=setup(),a={id:'a',kind:'glass',x:0,y:500,z:0,w:1000,h:1000,d:10,ry:0},wall={id:'wall',kind:'wall',x:300,y:500,z:-300,w:10,h:1000,d:10,ry:0};
 const far={...wall,id:'far',z:10000};
 const route=[{x:0,y:500,z:0,ry:0},{x:0,y:500,z:0,ry:90}],budget=()=>({used:0,limit:100000,pairs:0,pairLimit:200000});
 const r=api.assemblyRouteSweep([a],[far,wall],route,budget());assert.equal(r.earliest.blockerId,'wall');
 const reference=api.assemblyRotationSweep(a,wall,route[0],[0,0,0],Math.PI/2,budget());assert.equal(r.earliest.from,reference.from);assert.equal(r.sweepStats.pairsPruned,1);
 const pin={...a,w:20,h:20,d:20},near={...wall,x:25,y:500,z:500,w:20,h:20,d:20};
 const direct=[route[0],{...route[0],z:1000}];
 const safe=api.assemblyRouteSweep([pin],[near],direct,budget(),5);assert.equal(safe.earliest,undefined);assert.equal(safe.sweepStats.pairsMeasured,1);
 const unsafe=api.assemblyRouteSweep([pin],[near],direct,budget(),5.1);assert.equal(unsafe.earliest.kind,'clearance');
});

test('3D scheduler coalesces invalidations, sleeps at rest, resumes animations and cancels pending frames',()=>{
 const create=vm.runInNewContext(range('function createStudioFrameScheduler(','function initStudio(')+';createStudioFrameScheduler');
 const queue=new Map(),deltas=[];let serial=0,active=true,moving=false;
 const scheduler=create(fn=>{queue.set(++serial,fn);return serial},id=>queue.delete(id),()=>active,dt=>{deltas.push(dt);return moving});
 const frame=at=>{const [id,fn]=queue.entries().next().value;queue.delete(id);fn(at)};
 for(let i=0;i<50;i++)scheduler.invalidate();
 assert.equal(queue.size,1);frame(10);assert.equal(deltas.length,1);assert.equal(queue.size,0);
 moving=true;scheduler.invalidate();frame(10000);assert.equal(deltas.at(-1),0);assert.equal(queue.size,1);
 frame(10016);assert.ok(deltas.at(-1)>0&&deltas.at(-1)<.1);assert.equal(queue.size,1);
 moving=false;frame(10032);assert.equal(queue.size,0);
 scheduler.invalidate();active=false;frame(10048);assert.equal(deltas.length,4);
 active=true;scheduler.invalidate();scheduler.stop();assert.equal(queue.size,0);scheduler.invalidate();assert.equal(queue.size,0);
});
test('3D resource disposal deduplicates geometry/material/texture and retains borrowed original GLB maps',()=>{
 const count=new Map(),resource=(id,texture=false)=>({isTexture:texture,dispose:()=>count.set(id,(count.get(id)||0)+1)});
 const shared=resource('shared',true),owned=resource('owned',true),procedural=resource('procedural',true),geo=resource('geometry');
 const a={...resource('matA'),map:shared,normalMap:shared},b={...resource('matB'),map:owned,bumpMap:owned,roughnessMap:procedural};
 const root={traverse(fn){fn({geometry:geo,material:a,userData:{sharedStudioMaps:true}});fn({geometry:geo,material:[b,b],userData:{}})}};
 const dispose=vm.runInNewContext(range('function disposeStudioResources(','function disposeModel(')+';disposeStudioResources',{materialCache:new Map([['wood',procedural]]),porcelainMaterials:new Map()});
 dispose([root]);
 assert.equal(count.get('geometry'),1);assert.equal(count.get('matA'),1);assert.equal(count.get('matB'),1);assert.equal(count.get('owned'),1);
 assert.equal(count.has('shared'),false);assert.equal(count.has('procedural'),false);
 dispose([{traverse(fn){fn({material:{...resource('sourceMat'),map:shared}})}}],true);assert.equal(count.get('shared'),1);
});
test('technical GLB cache deduplicates active loads, releases retired sources and ignores obsolete failed requests',async()=>{
 const pending=[],released=[];
 const context={techGLBCache:new Map(),fetch:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),THREE:{GLTFLoader:class{parse(bytes,path,ok){ok({scene:{userData:{},id:bytes}})}}},disposeStudioResources:roots=>released.push(...roots.map(o=>o.id))};
 const api=vm.runInNewContext(range('function retireTechnicalGLB(','async function loadTechnicalGLB(')+';({cachedTechnicalGLB,retireTechnicalGLB,pruneTechnicalGLB})',context);
 const first=api.cachedTechnicalGLB('one');assert.equal(api.cachedTechnicalGLB('one'),first);assert.equal(pending.length,1);
 api.retireTechnicalGLB('one');const next=api.cachedTechnicalGLB('one');assert.notEqual(first,next);
 pending[0].reject(Error('obsolete'));await first.catch(()=>{});assert.equal(api.cachedTechnicalGLB('one'),next);
 pending[1].resolve({ok:true,arrayBuffer:async()=>2});await next;
 api.pruneTechnicalGLB(new Set(['one']));assert.equal(context.techGLBCache.size,1);
 api.pruneTechnicalGLB(new Set());await Promise.resolve();assert.equal(context.techGLBCache.size,0);assert.deepEqual(released,[2]);
 const late=api.cachedTechnicalGLB('late');api.pruneTechnicalGLB(new Set());pending[2].resolve({ok:true,arrayBuffer:async()=>3});await late;await Promise.resolve();assert.deepEqual(released,[2,3]);assert.equal(context.techGLBCache.size,0);
});

test('stale saved exact profile blocks manufacturing before DXF download',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const f=setup(),b=f.b;
 const points=[[0,0],[200,0],[200,150],[0,150]],bulges=[0,0,1,0];
 b.w=200;b.h=250;b.shape=G.tessellateProfile(points,bulges,.35);
 b.cadProfile={points,bulges:[0,0,.5,0]};
 const snapshot=JSON.stringify(f.m);
 assert.match(f.api.panelDeliveryIssue(b,true),/Profilo CAD non coerente/);
 f.api.exportDXF('b');assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),snapshot);
 b.cadProfile={points,bulges};assert.equal(f.api.panelDeliveryIssue(b,true),null);
 f.api.exportDXF('b');assert.match(f.downloaded.data,/LWPOLYLINE/);
});

test('internal fitting cut preserves native outer arcs for either sampled winding',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 for(const reverse of [false,true]){
  const f=setup(),b=f.b;
  const points=[[0,0],[200,0],[200,150],[0,150]],bulges=[0,0,1,0];
  b.w=200;b.h=250;b.cadProfile={points,bulges};
  b.shape=G.tessellateProfile(points,bulges,.35);if(reverse)b.shape.reverse();
  f.m.objects.push({id:'cut',kind:'accessory',name:'Scasso interno',attachTo:'b',localX:100,localY:80,technicalSpec:{holes:[],cutouts:[[[-15,-10],[15,-10],[15,10],[-15,10]]]}});
  const shape=f.api.technicalGlassShape(b);
  assert.equal(shape.edgeNotch,false);assert.equal(shape.voids.length,1);
  assert.equal(f.api.panelDeliveryIssue(b,true),null);
  const snapshot=JSON.stringify(f.m);f.api.exportDXF('b');
  assert.match(f.downloaded.data,/\nLWPOLYLINE\n100\nAcDbEntity\n8\nLASTRA_2\n/);
  assert.match(f.downloaded.data,/\n42\n1\n/);assert.match(f.downloaded.data,/LASTRA_2_TAGLI/);
  assert.equal(JSON.stringify(f.m),snapshot);
 }
});

test('multi-panel DXF keeps exact 100 mm clearance between curved extents and preserves single-panel local origin',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const f=setup(objects=>objects.splice(2,1));
 const q=Math.tan(Math.PI/8);
 for(const [panel,cx] of [[f.a,100],[f.b,80]]){
  const points=Array.from({length:4},(_,i)=>{const a=(17+i*90)*Math.PI/180;return [cx+100*Math.cos(a),100+100*Math.sin(a)]});
  const bulges=Array(4).fill(q);
  panel.w=199.8;panel.h=199.8;panel.cadProfile={points,bulges};panel.shape=G.tessellateProfile(points,bulges,.35);panel.holes=[{x:cx,y:100,r:5}];
 }
 const read=data=>{
  const rows=data.split('\n'),entities=[];let current=null;
  for(let i=0;i<rows.length-1;i+=2){const k=Number(rows[i]),v=rows[i+1];if(k===0){current={type:v,groups:[]};entities.push(current)}else if(current)current.groups.push([k,v]);}
  const group=(e,k)=>e.groups.find(g=>g[0]===k)?.[1];
  const get=layer=>entities.find(e=>group(e,8)===layer);
  const poly=layer=>{const e=get(layer);assert.equal(e.type,'LWPOLYLINE');assert.equal(group(e,70),'1');const points=[],bulges=[];for(const [k,v] of e.groups){if(k===10)points.push([Number(v)]);if(k===20)points.at(-1).push(Number(v));if(k===42)bulges.push(Number(v));}return {points,bulges};};
  const hole=layer=>{const e=get(layer);return [Number(group(e,10)),Number(group(e,20)),Number(group(e,40))]};
  return {poly,hole};
 };
 const before=JSON.stringify(f.m);
 assert.equal(f.api.panelDeliveryIssue(f.a,true),null);assert.equal(f.api.panelDeliveryIssue(f.b,true),null);
 f.api.exportDXF();const both=read(f.downloaded.data),a=G.profileBounds(both.poly('LASTRA_1')),b=G.profileBounds(both.poly('LASTRA_2'));
 assert.ok(Math.abs(b.minX-a.maxX-100)<1e-8);
 assert.ok(Math.abs(both.hole('LASTRA_2_FORI')[0]-400)<1e-8);assert.deepEqual(both.hole('LASTRA_2_FORI').slice(1),[100,5]);
 f.api.exportDXF('b');const single=read(f.downloaded.data);
 assert.deepEqual(single.hole('LASTRA_2_FORI'),[80,100,5]);assert.deepEqual(single.poly('LASTRA_2'),f.b.cadProfile);
 assert.equal(JSON.stringify(f.m),before);
});

test('collision envelopes include exact arc protrusions outside nominal size, even after rotation',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry,{api}=setup();
 const points=Array.from({length:4},(_,i)=>{const a=(22+i*90)*Math.PI/180;return [100+100*Math.cos(a),100+100*Math.sin(a)]});
 const bulges=Array(4).fill(Math.tan(Math.PI/8)),shape=G.tessellateProfile(points,bulges,.35),w=Math.max(...shape.map(p=>p[0]));
 assert.ok(w<199.8);
 const g={id:'g',kind:'glass',name:'Vetro curvo nel piano',x:w/2,y:w/2,z:0,w,h:w,d:10,ry:0,shape,cadProfile:{points,bulges}};
 const probe={id:'pin',kind:'profile',x:199.9,y:100,z:0,w:.1,h:4,d:2,ry:0},ids=new Set(['pin']);
 const start=[{...probe,z:-20},g],end=[{...probe,z:20},g];
 const pack=api.assemblyCollisionEnvelopes([probe,g],ids,[probe,g]);
 assert.ok(pack.ok,pack.error);assert.ok(Math.abs(pack.fixed[0].x+pack.fixed[0].w/2-200)<1e-8);
 assert.equal(api.assemblyPoseCollision([probe,g],ids,[probe,g]).penetrationCount,1);
 const path=api.assemblyPathCollision(end,ids,'pin',start);assert.equal(path.pathBlocked,true);
 const rotated={...g,ry:90},touch={...probe,x:g.x,z:-(199.9-g.w/2)};
 assert.equal(api.assemblyPoseCollision([touch,rotated],ids,[touch,rotated]).penetrationCount,1);
 const broken={...g,cadProfile:{points,bulges:[0,0,0,0]}};
 const bad=api.assemblyPoseCollision([probe,broken],ids,[probe,broken]);assert.equal(bad.ok,false);assert.equal(bad.unverified,true);
});

test('shared swing includes protruding exact contour of a fixed obstacle',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry,f=setup(),{api}=f;
 assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);assert.ok(api.setSharedSwing('b',swing).ok);
 const plan=api.sharedSwingPlan(f.b,f.hinge.sharedMotion);assert.ok(plan.ok);
 const points=[[0,0],[100,0],[100,100],[0,100]],bulges=[0,1,0,0],shape=G.tessellateProfile(points,bulges,.35);
 const g={id:'arc',kind:'glass',x:4000,y:500,z:0,w:149.8,h:100,d:10,ry:0,shape,cadProfile:{points,bulges}};
 const pack=api.sharedMotionEnvelopes([{panel:f.b,plan}],[...f.m.objects,g]);
 assert.ok(pack.moving);const obstacle=pack.blockers.find(o=>o.id==='arc');
 assert.equal(obstacle.w,150);assert.ok(Math.abs(obstacle.x-4000.1)<1e-8);
 assert.ok(pack.approximate.includes('arc'));
});

test('candidate shared fitting validation reads proposed machining, not the live project',()=>{
 const f=setup(),{api}=f;
 const snapshot=JSON.stringify(f.m);
 assert.ok(api.sharedMountPlan(f.hinge,'b',4,true).ok);
 const candidate=structuredClone(f.m.objects);candidate.push({id:'extra',kind:'accessory',name:'Foratura concorrente',attachTo:'b',localX:60,localY:350,technicalSpec:{holes:[{x:0,y:0,r:6}]}});
 const invalid=api.sharedMountPlan(candidate.find(o=>o.id==='hinge'),'b',4,true,400,candidate);
 assert.equal(invalid.ok,false);assert.match(invalid.error,/Conflitto/);
 assert.equal(JSON.stringify(f.m),snapshot);assert.equal(f.U.undo.length,0);
});

test('duplicate rotated shared group keeps relative datums and undo redo without rounding drift',()=>{
 const f=setup(angular(90,10,0,12)),{api}=f;
 assert.ok(api.linkSharedFitting('hinge','b',10,true,{angle:90,edge:'left',offsetY:25,sheet:secondSheet}).ok);
 assert.ok(api.setSharedSwing('b',swing).ok);
 assert.ok(api.assemblyGroupTransform('a',{x:800.123,y:700.432,z:300.789,rx:0,ry:37.5,rz:0}).ok);
 const snapshot=JSON.stringify(f.m),history=f.U.undo.length,dx=f.b.x-f.a.x,dz=f.b.z-f.a.z;
 const result=api.duplicateSharedAssembly('a');assert.ok(result.ok,result.error);
 const copy=f.m.objects.find(o=>o.sharedMount&&o.id!=='hinge'),a=f.m.objects.find(o=>o.id===copy.attachTo),b=f.m.objects.find(o=>o.id===copy.sharedMount.panelId);
 assert.ok(Math.abs(b.x-a.x-dx)<2e-8);assert.ok(Math.abs(b.z-a.z-dz)<2e-8);
 assert.equal(api.panelDeliveryIssue(a,true),null);assert.equal(api.panelDeliveryIssue(b,true),null);
 assert.ok(api.sharedSwingPlan(b,copy.sharedMotion).ok);assert.equal(api.pricingModel().accessories,130);
 const after=JSON.stringify(f.m);assert.equal(f.U.undo.length,history+1);assert.ok(api.undo());assert.equal(JSON.stringify(f.m),snapshot);assert.ok(api.redo());assert.equal(JSON.stringify(f.m),after);
});

test('scene mount index preserves machining and avoids repeated full scans',()=>{
 const {api}=setup(),panes=Array.from({length:200},(_,i)=>pane('p'+i,i*1000));
 let reads=0;
 const parts=panes.flatMap((p,i)=>[0,1].map(j=>({
  ...hinge,id:'f'+i+'-'+j,localX:100+j*150,localY:200,
  get attachTo(){reads++;return p.id},
  ...(j===0?{sharedMount:{panelId:panes[(i+1)%panes.length].id,localX:700,localY:500}}:{})
 })));
 const objects=[...panes,...parts];
 const scan=()=>JSON.stringify(panes.map(p=>[api.technicalHoles(p,null,[],objects),api.technicalCutouts(p,null,[],objects)]));
 const baseline=scan(),baselineReads=reads;reads=0;
 const indexed=api.withPanelMountIndex(objects,scan),indexedReads=reads;
 assert.equal(indexed,baseline);
 assert.ok(baselineReads>=160000);
 assert.ok(indexedReads<4000, 'indexed '+indexedReads+' vs '+baselineReads);
 console.log('Mount owner reads:',baselineReads,'->',indexedReads);
});

test('scene mount index isolates candidates, pending mounts and later edits',()=>{
 const f=setup(),{api,m}=f;
 assert.ok(api.linkSharedFitting('hinge','b',4,true).ok);
 const pending={...hinge,id:'pending',attachTo:'b',localX:100,localY:50};
 const candidate=[...m.objects.filter(o=>o.id!=='hinge'),pending];
 const ids=(list)=>Array.from(list,o=>o.id);
 assert.throws(()=>api.withPanelMountIndex(m.objects,()=>{
  assert.deepEqual(ids(api.panelMounts('b')),['hinge']);
  assert.deepEqual(ids(api.panelMounts('b',candidate)),['pending']);
  assert.deepEqual(Array.from(api.technicalHoles(f.b,null,[pending]),h=>h.technicalInstanceId),['hinge','pending']);
  assert.deepEqual(api.technicalCutouts(f.b,null,[pending]).length,2);
  assert.throws(()=>api.withPanelMountIndex(candidate,()=>{throw Error('nested')}),/nested/);
  assert.deepEqual(ids(api.panelMounts('b')),['hinge']);
  throw Error('rebuild failed');
 }),/rebuild failed/);
 f.hinge.sharedMount=null;f.hinge.attachTo='b';m.objects.push({...pending,id:'new'});
 assert.deepEqual(ids(api.panelMounts('b')),['hinge','new']);
 assert.deepEqual(ids(api.panelMounts('a')),[]);
});

test('rigid independent panel drag updates only its existing mesh',()=>{
 const {api}=setup(),o=pane('free',500),start={x:o.x,y:o.y,z:o.z};
 let count=0;const mesh={position:{x:510,y:520,z:30,set(x,y,z){Object.assign(this,{x,y,z});count++}}};
 const preview=api.studioDragPreview(o,[o],'libero',mesh);
 for(let i=1;i<=120;i++){o.x=start.x+i;o.y=start.y-i/2;o.z=start.z+2*i;assert.ok(api.applyStudioDragPreview(preview,o,start,mesh))}
 assert.equal(count,120);assert.deepEqual([mesh.position.x,mesh.position.y,mesh.position.z],[630,460,270]);
 assert.equal(api.applyStudioDragPreview(preview,o,start,{position:mesh.position}),false);
 assert.equal(api.applyStudioDragPreview(preview,{...o,x:NaN},start,mesh),false);
 for(const alteration of [{attachTo:'parent'},{curve:{}},{sharedMount:{}},{doorBinding:{}},{openingType:'slide'},{foldRoot:'root'},{technicalId:'part'},{kind:'wall'}]){
  assert.equal(api.studioDragPreview({...o,...alteration},[o],'libero',mesh),null);
 }
 for(const dependent of [{attachTo:o.id},{sharedMount:{panelId:o.id}},{foldPartner:o.id}]){
  assert.equal(api.studioDragPreview(o,[o,dependent],'libero',mesh),null);
 }
 assert.equal(api.studioDragPreview(o,[o],'doccia',mesh),null);
 assert.equal(api.studioDragPreview(o,[o],'libero',null),null);
});

test('machine envelope and machining maxima block DXF export without altering the project',()=>{
 const f=setup(),b=f.b;
 b.holes=[{x:250,y:200,r:10},{x:750,y:400,r:8,type:'slot',length:50,angle:25}];
 b.productionProfile={version:1,reference:'Macchina sintetica',limits:{maxWidth:999,maxHeight:1000,maxDiameter:20,maxSlotLength:50},scope:{thickness:10,material:'clear'}};
 const original=JSON.stringify(f.m);
 assert.equal(f.api.panelDeliveryIssue(b),null);assert.match(f.api.panelDeliveryIssue(b,true),/massimo 999 mm/);
 f.api.exportDXF('b');assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),original);
 b.productionProfile.limits.maxWidth=1000;b.productionProfile.limits.maxSlotLength=49;
 assert.match(f.api.panelDeliveryIssue(b,true),/massimo 49 mm/);
 f.api.exportDXF('b');assert.equal(f.downloaded,null);
 b.productionProfile.limits.maxSlotLength=50;assert.equal(f.api.panelDeliveryIssue(b,true),null);
 f.api.exportDXF('b');assert.match(f.downloaded.data,/CIRCLE/);assert.match(f.downloaded.data,/LWPOLYLINE/);
});

test('tolerances block a nominally valid DXF but preserve original machining when reduced',()=>{
 const f=setup(),b=f.b;
 b.holes=[{x:21,y:500,r:5}];
 b.productionProfile={version:1,reference:'Tolleranza prova',limits:{edge:16},tolerances:{contour:.2,position:.3,diameter:.2},scope:{thickness:10,material:'clear'}};
 const original=JSON.stringify(f.m);
 assert.equal(f.api.panelDeliveryIssue(b),null);
 assert.match(f.api.panelDeliveryIssue(b,true),/15.400 mm, minimo 16 mm \(nominale 16.000 mm\)/);
 f.api.exportDXF('b');assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),original);
 b.productionProfile.limits.edge=15.4;assert.equal(f.api.panelDeliveryIssue(b,true),null);
 f.api.exportDXF('b');assert.match(f.downloaded.data,/\n10\n21\n20\n500\n30\n0\n40\n5/);
});

test('approved DXF and workshop sheet share project, job, revision and panel identifiers',()=>{
 const f=setup();assert.ok(f.api.linkSharedFitting('hinge','b',4,true).ok);
 const approved={projectId:'project-1',jobId:'job-2',revision:7,title:'Test',jobTitle:'Commessa',approvedAt:'2026-12-23'};
 const before=JSON.stringify(f.m);
 f.api.exportDXF('b','dxf',approved);
 assert.match(f.downloaded.name,/-r7-pproject-1-jjob-2-lastra-2\.dxf$/);
 assert.match(f.downloaded.data,/jobId="job-2"/);
 assert.match(f.downloaded.data,/layer=LASTRA_2 panel_id="b"/);
 assert.match(f.downloaded.data,/revision=7/);
 f.api.exportWorkshopSheet('b',approved);
 assert.match(f.downloaded.name,/-r7-pproject-1-jjob-2-lastra-2\.html$/);
 for(const value of ['Revisione approvata 7','Progetto ID: project-1','Commessa ID: job-2','Lastra ID: b','ID hinge','lato B','2026-12-23'])assert.ok(f.downloaded.data.includes(value),value);
 const last=f.downloaded;f.api.exportWorkshopSheet('missing',approved);assert.equal(f.downloaded,last);
 assert.equal(JSON.stringify(f.m),before);
});

test('archive mode captures files without triggering local download or modifying project',()=>{
 const f=setup();assert.ok(f.api.linkSharedFitting('hinge','b',4,true).ok);
 const approved={projectId:'project-1',jobId:'job-2',revision:7,title:'Test',jobTitle:'Commessa',capture:true};
 const before=JSON.stringify(f.m);
 const dxf=f.api.exportDXF('b','dxf',approved),html=f.api.exportWorkshopSheet('b',approved);
 assert.match(dxf.filename,/lastra-2\.dxf$/);assert.match(dxf.data,/CIRCLE/);assert.match(html.filename,/lastra-2\.html$/);assert.match(html.data,/Commessa ID: job-2/);
 const marker=html.data.match(/<!--VetroStudio trace=([^<>]*?)-->/);assert.ok(marker);
 assert.deepEqual(JSON.parse(decodeURIComponent(marker[1])),{projectId:'project-1',jobId:'job-2',revision:7,panels:[{id:'b',layer:'LASTRA_2'}]});

 assert.equal(f.downloaded,null);assert.equal(JSON.stringify(f.m),before);
});

test('renderer initialization fails safely when WebGL or Three.js is unavailable',()=>{
 for(const library of [null,{WebGLRenderer:function(){throw Error('WebGL unavailable')}}]){
  const canvas={},notice={hidden:true},message={},calls=[];
  const ctx=vm.createContext({T:()=>library,$id:id=>({canvas3d:canvas,vsRenderError:notice,vsRenderErrorText:message})[id],
   disposeStudio:()=>calls.push('dispose'),renderSidebar:()=>calls.push('sidebar'),renderProps:()=>calls.push('properties'),updatePricing:()=>calls.push('pricing'),saveState:()=>calls.push('state'),console:{warn:()=>{}}});
  vm.runInContext(range('function setStudioRenderNotice(','function select(id)')+';initStudio()',ctx);
  assert.equal(notice.hidden,false);assert.match(message.textContent,library?/WebGL/:/Three\.js/);
  assert.deepEqual(calls,['dispose','sidebar','properties','pricing','state']);
  vm.runInContext("setStudioRenderNotice()",ctx);assert.equal(notice.hidden,true);
 }
});
