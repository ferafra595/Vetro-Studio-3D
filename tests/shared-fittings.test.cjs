'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const code=fs.readFileSync('public/studio.js','utf8');
const range=(a,b)=>{const start=code.indexOf(a),end=code.indexOf(b,start);assert.ok(start>=0&&end>start);return code.slice(start,end)};
const pane=(id,x,y=500)=>({id,kind:'glass',name:id,x,y,z:0,w:1000,h:1000,d:10,rx:0,ry:0,rz:0,holes:[]});
const hinge={id:'hinge',kind:'accessory',name:'Cerniera in linea',accessoryType:'cerniera',technicalUnitPrice:65,attachTo:'a',mountEdge:'right',localX:1000,localY:400,x:1000,y:400,z:5,w:70,h:65,d:35,technicalSpec:{holes:[{x:-60,y:0,r:6}],cutouts:[[[-30,-20],[0,-20],[0,20],[-30,20]]],edgeNotch:true}};
function setup(modify=()=>{}){
 const m={objects:structuredClone([pane('a',500),pane('b',1504,550),hinge]),studio:{category:'libero',settings:{}}},U={selected:'a',undo:[],redo:[]},S={current:{model:m},view:'designer'};
 modify(m.objects);let seq=0,downloaded=null;
 const ctx=vm.createContext({m,U,S,structuredClone,Math,JSON,model:()=>m,glassPanels:()=>m.objects.filter(o=>o.kind==='glass'),uid:()=>`copy-${++seq}`,mm:n=>Math.round(n*10)/10,N:(v,d=0)=>Number.isFinite(+v)?+v:d,T:()=>null,catalog:{},$id:()=>null,doorPreviews:new Map(),refresh:()=>{},doorOpening:p=>p.openingType==='swing'?{}:null,deliveryRevision:()=> 'Bozza',deliveryFilename:()=> 'shared',download:(name,data)=>{downloaded={name,data}},toast:()=>{}});
 ctx.window=ctx;vm.runInContext(fs.readFileSync('public/geometry-core.js','utf8'),ctx);vm.runInContext(fs.readFileSync('public/vendor/polygon-clipping/polygon-clipping.umd.min.js','utf8'),ctx);vm.runInContext(fs.readFileSync('public/technical-glass-boolean.js','utf8'),ctx);
 const source=range('function historySnapshot()','function push(')+range('const cutCoordinate=','function technicalPlacement(')+range('function orientTechnicalItem(','function orientHardware(')+range('function assemblyTransform(','// Assign manufacturing panels')+range('const cadGlassMaterials=','window.VSCADBridge=')+range('function pricingModel()','function initProject()')+range('function panelDeliveryIssue(','let deliveryReview;')+'let exportDXF;'+range('exportDXF=function','let dwgExportPending');
 const api=vm.runInContext(source+';({duplicateSharedAssembly,linkSharedFitting,unlinkSharedFitting,moveSharedFitting,technicalHoles,technicalGlassShape,panelDeliveryIssue,pricingModel,cadManagePanel,assemblyTransform,undo,redo,exportDXF})',ctx);
 return {m,U,api,get downloaded(){return downloaded},get a(){return m.objects.find(p=>p.id==='a')},get b(){return m.objects.find(p=>p.id==='b')},get hinge(){return m.objects.find(p=>p.id==='hinge')}};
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
