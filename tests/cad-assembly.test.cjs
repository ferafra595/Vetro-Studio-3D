'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const code=fs.readFileSync('public/studio.js','utf8');
const range=(a,b)=>{const start=code.indexOf(a),end=code.indexOf(b,start);assert.ok(start>=0&&end>start);return code.slice(start,end)};
function fixture(objects){
 const m={objects:structuredClone(objects),studio:{category:'libero',settings:{}}},U={selected:'p',undo:[],redo:[]},S={current:{model:m},view:'designer'};
 let seq=0,refreshes=0;
 const env={m,U,S,structuredClone,Math,JSON,model:()=>m,glassPanels:()=>m.objects.filter(o=>o.kind==='glass'||o.kind==='mirror'),uid:()=>`copy-${++seq}`,mm:n=>Math.round(n*10)/10,N:(v,d=0)=>Number.isFinite(+v)?+v:d,T:()=>null,catalog:{},$id:()=>null,doorPreviews:new Map(),refresh:()=>refreshes++};
 const api=vm.runInNewContext(range('function historySnapshot()','function push(')+range('function sharedFittings(','function sharedPanelEligible(')+range('function assemblyTransform(','// Assign manufacturing panels')+range('function panelVector(','function moveTechnicalAccessory(')+range('const cadGlassMaterials=','window.VSCADBridge=')+range('function projectAssemblyIssue(','function productionReport(')+';({assemblyTransform,cadManagePanel,undo,redo,remember,attachmentTree})',env);
 return {m,U,api,get refreshes(){return refreshes}};
}
const panel={id:'p',kind:'glass',name:'Lastra',x:500,y:500,z:0,w:1000,h:1000,d:10,rx:0,ry:0,rz:0,holes:[{x:100,y:100,r:5,patternId:'series'}]};
const fitting={id:'f',kind:'accessory',name:'Accessorio',attachTo:'p',x:100,y:200,z:5,w:20,h:20,d:10,localX:100,localY:200,technicalSpec:{holes:[{x:0,y:0,r:4}]}};
const child={id:'c',kind:'accessory',attachTo:'f',x:110,y:205,z:8,w:4,h:4,d:4};
const pose={x:600,y:800,z:40,rx:0,ry:0,rz:0};
test('transitive translation preserves relative positions and machining regardless of storage order',()=>{
 const {m,U,api}=fixture([child,fitting,panel]);const before=JSON.stringify(m);
 assert.equal(api.assemblyTransform('p',pose).ok,true);
 const by=id=>m.objects.find(o=>o.id===id);
 assert.deepEqual([by('f').x,by('f').y,by('f').z],[200,500,45]);
 assert.deepEqual([by('c').x,by('c').y,by('c').z],[210,505,48]);
 assert.equal(JSON.stringify(by('f').technicalSpec),JSON.stringify(fitting.technicalSpec));
 assert.equal(U.undo.length,1);const after=JSON.stringify(m);
 assert.ok(api.undo());assert.equal(JSON.stringify(m),before);
 assert.ok(api.redo());assert.equal(JSON.stringify(m),after);
});
test('technical accessories rotate in local coordinates without altering holes',()=>{
 const {m,api}=fixture([fitting,panel]);assert.ok(api.assemblyTransform('p',{...pose,ry:90}).ok);
 const f=m.objects[0];assert.deepEqual([f.x,f.y,f.z,f.ry],[605,500,440,90]);
 assert.equal(f.localX,100);assert.equal(f.localY,200);assert.equal(JSON.stringify(m.objects[1].holes),JSON.stringify(panel.holes));
});
test('cyclic assembly is rejected atomically for transform, duplication and deletion',()=>{
 const {m,U,api}=fixture([{...panel,attachTo:'c'},fitting,child]);const before=JSON.stringify(m);
 for(const result of [api.assemblyTransform('p',pose),api.cadManagePanel('duplicate','p'),api.cadManagePanel('delete','p',{confirmLinked:true})]){
  assert.equal(result.ok,false);assert.match(result.error,/ciclico/);
 }
 assert.equal(JSON.stringify(m),before);assert.equal(U.undo.length,0);
});
test('duplicate remaps every nested attachment and undo/redo restore the whole project',()=>{
 const {m,U,api}=fixture([child,panel,fitting]);const before=JSON.stringify(m);
 const result=api.cadManagePanel('duplicate','p');assert.ok(result.ok);
 const copy=m.objects.find(o=>o.id===result.id),part=m.objects.find(o=>o.attachTo===copy.id),nested=m.objects.find(o=>o.attachTo===part.id);
 assert.ok(nested);assert.notEqual(copy.holes[0].patternId,panel.holes[0].patternId);
 assert.equal(nested.x-part.x,child.x-fitting.x);assert.equal(m.objects.length,6);
 const after=JSON.stringify(m);assert.ok(api.undo());assert.equal(JSON.stringify(m),before);
 assert.ok(api.redo());assert.equal(JSON.stringify(m),after);
 assert.ok(api.undo());assert.equal(api.cadManagePanel('delete','p').ok,false);
 assert.ok(api.cadManagePanel('delete','p',{confirmLinked:true}).ok);assert.equal(m.objects.length,0);assert.equal(U.redo.length,0);
 assert.ok(api.undo());assert.equal(JSON.stringify(m),before);
});
test('undo restores absent type and redo restores the new type',()=>{
 const {m,api}=fixture([panel]);api.remember();m.type='scala';assert.ok(api.undo());assert.equal(Object.hasOwn(m,'type'),false);assert.ok(api.redo());assert.equal(m.type,'scala');
});

test('single assembly rejects unsafe coordinates and corrupted source poses without history mutation',()=>{
 for(const bad of [{x:1e308},{x:1e7+1},{ry:36001},{rz:Infinity},{x:null}]){
  const f=fixture([panel,fitting,child]),before=JSON.stringify(f.m);
  assert.equal(f.api.assemblyTransform('p',{...pose,...bad}).ok,false);
  assert.equal(JSON.stringify(f.m),before);assert.equal(f.U.undo.length,0);assert.equal(f.refreshes,0);
 }
 for(const items of [[{...panel,x:null},fitting],[panel,{...fitting,x:NaN}],[panel,fitting,{...child,x:1e7}]]){
  const f=fixture(items),before=JSON.stringify(f.m);
  assert.equal(f.api.assemblyTransform('p',pose).ok,false);
  assert.equal(JSON.stringify(f.m),before);assert.equal(f.U.undo.length,0);
 }
});
test('single assembly rejects duplicate IDs, orphan references and independently moving a child pane',()=>{
 for(const items of [
  [panel,fitting,{...child,id:'p'}],
  [panel,fitting,{...child,attachTo:'gone'}],
  [panel,fitting,{...child,id:'orphan',attachTo:'orphan'}],
  [{...panel,attachTo:'parent'},{...panel,id:'parent'},fitting]
 ]){
  const f=fixture(items),before=JSON.stringify(f.m);
  assert.equal(f.api.assemblyTransform('p',pose).ok,false);
  assert.equal(JSON.stringify(f.m),before);assert.equal(f.U.undo.length,0);
 }
});
test('unchanged positioning does not consume undo or discard redo',()=>{
 const f=fixture([panel,fitting,child]);
 assert.ok(f.api.assemblyTransform('p',pose).ok);assert.ok(f.api.undo());
 const before=JSON.stringify(f.m),result=f.api.assemblyTransform('p',{x:panel.x,y:panel.y,z:panel.z,rx:0,ry:0,rz:0});
 assert.ok(result.ok);assert.ok(result.unchanged);assert.equal(JSON.stringify(f.m),before);
 assert.equal(f.U.undo.length,0);assert.equal(f.U.redo.length,1);assert.ok(f.api.redo());
});
test('delete removes indirect secondary mounts and nested fittings, preserves other pane and supports undo/redo',()=>{
 const second={...panel,id:'second',attachTo:'p',x:1600};
 const other={...panel,id:'other',x:2700};
 const shared={...fitting,id:'shared',attachTo:'other',sharedMount:{panelId:'second'}};
 const nested={...child,id:'nested',attachTo:'shared'};
 const f=fixture([panel,second,other,shared,nested]),before=JSON.stringify(f.m);
 assert.equal(f.api.cadManagePanel('delete','p').ok,false);
 assert.equal(JSON.stringify(f.m),before);
 assert.ok(f.api.cadManagePanel('delete','p',{confirmLinked:true}).ok);
 assert.deepEqual(Array.from(f.m.objects,o=>o.id),['other']);
 assert.equal(f.U.undo.length,1);assert.ok(f.api.undo());assert.equal(JSON.stringify(f.m),before);
 assert.ok(f.api.redo());assert.deepEqual(Array.from(f.m.objects,o=>o.id),['other']);
});
