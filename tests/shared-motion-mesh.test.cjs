'use strict';
// Exercise the production envelope extraction with the same Three.js version as Studio.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('three');
const code=fs.readFileSync('public/studio.js','utf8');
const range=(start,end)=>code.slice(code.indexOf(start),code.indexOf(end,code.indexOf(start)));
const renderMeshes=new Map(),ctx=vm.createContext({renderMeshes,T:()=>THREE,N:(v,d=0)=>Number.isFinite(+v)?+v:d,Math});
const {sharedRenderedBounds,sharedSweep}=vm.runInContext(range('function sharedSweep(','function sharedSwingLimit(')+';({sharedRenderedBounds,sharedSweep})',ctx);
const box=(x,y,z,w=10,h=20,d=30)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d));mesh.position.set(x,y,z);return mesh};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
function checkContains(mesh,envelope){
 mesh.updateWorldMatrix(true,false);mesh.geometry.computeBoundingBox();
 const {min,max}=mesh.geometry.boundingBox;
 const r=-envelope.ry*Math.PI/180;
 const center=new THREE.Vector3(envelope.x,envelope.y,envelope.z),axis=new THREE.Vector3(0,1,0);
 for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
  const p=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld).sub(center).applyAxisAngle(axis,r);
  assert.ok(Math.abs(p.x)<=envelope.w/2+1e-6);assert.ok(Math.abs(p.y)<=envelope.h/2+1e-6);assert.ok(Math.abs(p.z)<=envelope.d/2+1e-6);
 }
}
test('real mesh envelopes account for hierarchy, yaw, scale, tilt and calibrated offsets',()=>{
 const scene=new THREE.Group(),root=new THREE.Group(),mount=new THREE.Group();
 scene.add(root);root.add(mount);root.position.set(200,300,400);root.rotation.y=Math.PI/3;
 mount.position.set(23,-17,41);mount.scale.setScalar(1.7);mount.rotation.x=.4;
 const first=box(0,0,20),second=box(0,100,20);mount.add(first,second);
 root.userData.assetStatus='original';renderMeshes.set('handle',root);
 const envelope=sharedRenderedBounds({id:'handle',kind:'accessory',name:'Maniglia',ry:60});
 assert.equal(envelope.approximate,false);assert.equal(envelope.boxes.length,2);
 checkContains(first,envelope.boxes[0]);checkContains(second,envelope.boxes[1]);
 assert.ok(envelope.boxes.every(b=>b.ry===60&&b.w>=17));
 // The calibrated mount transform is not modified during measurement.
 near(mount.position.z,41);near(mount.scale.x,1.7);near(root.rotation.y,Math.PI/3);
});
test('large assemblies are bounded by a conservative union; loading and missing meshes are not guessed',()=>{
 const root=new THREE.Group();root.userData.assetStatus='original';renderMeshes.set('many',root);
 for(let i=0;i<25;i++)root.add(box(i*20,i*5,i*2));
 const result=sharedRenderedBounds({id:'many',kind:'accessory',ry:0});
 assert.equal(result.boxes.length,1);assert.equal(result.approximate,true);
 for(const mesh of root.children)checkContains(mesh,result.boxes[0]);
 root.userData.assetStatus='loading';assert.equal(sharedRenderedBounds({id:'many'}).pending,true);
 assert.ok(sharedRenderedBounds({id:'missing'}).error);
 root.userData.assetStatus='fallback';root.clear();root.add(box(0,0,0));
 assert.equal(sharedRenderedBounds({id:'many',kind:'accessory'}).approximate,true);
});
test('actual offset mesh collides during opening even when its nominal dimensions would miss',()=>{
 const mount=new THREE.Group();mount.userData.assetStatus='original';mount.position.set(1900,550,0);
 mount.add(box(0,0,100,10,20,10));renderMeshes.set('offset',mount);
 const moving=sharedRenderedBounds({id:'offset',kind:'accessory',name:'Maniglia',ry:0}).boxes[0];
 near(moving.z,100);
 const obstacle={id:'fixed',name:'Pomolo fisso',x:1904,y:550,z:65,w:12,h:20,d:12,ry:0},pivot={x:1002,z:-5};
 const result=sharedSweep(moving,[obstacle],pivot,1,Math.PI/2);
 assert.ok(result.angle>0&&result.angle<.15);assert.equal(result.blocker,'Pomolo fisso');
});
test('actual Three.js group preview preserves stationary hinge pads and restores all closed poses',()=>{
 const objects=[
  {id:'a',kind:'glass',x:0,y:500,z:0},
  {id:'b',kind:'glass',x:500,y:500,z:0},
  {id:'c',kind:'glass',x:-500,y:500,z:0},
  {id:'handle',kind:'accessory',attachTo:'b',x:750,y:550,z:30},
  {id:'hinge',kind:'accessory',attachTo:'a',sharedMount:{panelId:'b'},x:0,y:500,z:0}
 ];
 const meshes=new Map(objects.map(o=>{const mesh=new THREE.Group();mesh.position.set(o.x,o.y,o.z);return [o.id,mesh]}));
 const hinge=meshes.get('hinge'),mobile=box(30,0,5),fixed=box(-30,0,5),pin=box(0,0,0);
 hinge.add(mobile,fixed,pin);
 for(const [pad,id] of [[mobile,'b'],[fixed,'a']]){pad.userData.sharedPanel=id;pad.userData.closedPosition=pad.position.clone();pad.userData.closedYaw=pad.rotation.y}
 const states=new Map([
  ['b',{shared:true,group:true,value:0,target:1,plan:{pivot:{x:0,z:0},config:{direction:1}},limit:{angle:Math.PI/2}}],
  ['c',{shared:true,group:true,value:0,target:1,plan:{pivot:{x:0,z:0},config:{direction:-1}},limit:{angle:Math.PI/3}}]
 ]);
 const context=vm.createContext({renderMeshes:meshes,doorPreviews:states,model:()=>({objects}),T:()=>THREE,N:(v,d=0)=>Number.isFinite(+v)?+v:d,Math,legacyHandle:()=>false,closedTrackOffset:()=>0,U:{selected:'b'},renderProps:()=>{}});
 const preview=vm.runInContext(range('function attachmentTree(','function push(')+range('function previewDoors(','function highlight(')+';previewDoors',context);
 const before=JSON.stringify(objects);
 preview(.5);
 near(states.get('b').value,.5);near(states.get('c').value,.5);
 near(meshes.get('b').position.z,-500*Math.sin(Math.PI/4));near(meshes.get('c').position.z,-500*Math.sin(Math.PI/6));
 near(meshes.get('handle').position.x,750*Math.cos(Math.PI/4)+30*Math.sin(Math.PI/4));
 near(fixed.position.x,-30);near(pin.position.x,0);assert.notEqual(mobile.position.x,30);
 preview(.5);
 near(meshes.get('b').position.z,-500);near(meshes.get('c').position.z,-500*Math.sin(Math.PI/3));
 for(const state of states.values())state.target=0;
 preview(1);
 assert.equal(states.size,0);
 for(const o of objects){const mesh=meshes.get(o.id);near(mesh.position.x,o.x);near(mesh.position.y,o.y);near(mesh.position.z,o.z);near(mesh.rotation.y,0)}
 near(mobile.position.x,30);near(mobile.position.z,5);near(fixed.position.x,-30);assert.equal(JSON.stringify(objects),before);
});

test('calibrated hinge bounds retain identities, panel ownership and original mesh envelopes',()=>{
 const root=new THREE.Group();root.userData.assetStatus='shared-original';root.userData.sharedCollisionReviewed=true;root.userData.sharedContacts=[[0,2]];
 const roleMeshes=['A','B','pin'].map((role,i)=>{const mesh=box(i*30,20,10);mesh.name='Part '+i;mesh.userData.sharedPartIndex=i;mesh.userData.sharedPartRole=role;root.add(mesh);return mesh});
 renderMeshes.set('shared',root);
 const o={id:'shared',name:'Cerniera',kind:'accessory',attachTo:'a',sharedMount:{panelId:'b'},ry:45};
 const result=sharedRenderedBounds(o);
 assert.equal(result.split,true);assert.equal(result.boxes.length,3);assert.equal(result.approximate,false);
 assert.deepEqual(Array.from(result.boxes,b=>b.hingePart.panelId),['a','b',null]);
 for(const [i,mesh] of roleMeshes.entries()){checkContains(mesh,result.boxes[i]);assert.equal(result.boxes[i].hingePart.index,i);assert.equal(result.boxes[i].hingePart.reviewed,true)}
 roleMeshes[2].userData.sharedPartIndex=0;
 assert.ok(sharedRenderedBounds(o).error);
});
