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
 const preview=vm.runInContext(range('function attachmentTree(','function push(')+range('let sharedCollisionReport=','// A rendered hardware envelope')+range('function previewDoors(','function highlight(')+';previewDoors',context);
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

test('vertex support footprint safely removes empty box corners and retains actual collisions',()=>{
 const root=new THREE.Group(),diamond=new THREE.Mesh(new THREE.CylinderGeometry(10,10,20,4));
 root.userData.assetStatus='original';root.add(diamond);renderMeshes.set('diamond',root);
 const p=sharedRenderedBounds({id:'diamond',kind:'accessory',name:'Pomolo',ry:0}).boxes[0];
 assert.ok(p.footprint?.length>=4&&p.footprint.length<=8);
 const original=diamond.geometry.attributes.position;
 // Every projected vertex lies on the inside of every oriented polygon edge.
 for(let i=0;i<original.count;i++){
  const v=new THREE.Vector3().fromBufferAttribute(original,i).applyMatrix4(diamond.matrixWorld);
  const x=v.x-p.x,z=v.z-p.z;
  for(let j=0;j<p.footprint.length;j++){
   const a=p.footprint[j],b=p.footprint[(j+1)%p.footprint.length];
   assert.ok((b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0])>=-1e-5);
  }
 }
 const corner={id:'obstacle',name:'Ostacolo',x:8,y:0,z:8,w:1,h:10,d:1,ry:0},pivot={x:0,z:0};
 assert.equal(sharedSweep({...p,footprint:undefined,cells:undefined,volumes:undefined},[corner],pivot,1,.05).initial,true);
 assert.equal(sharedSweep(p,[corner],pivot,1,.05).angle,.05);
 corner.x=6.6;corner.z=6.6;
 const collision=sharedSweep(p,[corner],pivot,1,Math.PI/4);
 assert.ok(collision.angle>0&&collision.angle<Math.PI/4,collision.angle);assert.equal(collision.blockerRef.id,'obstacle');
 root.userData.assetStatus='fallback';
 assert.equal(sharedRenderedBounds({id:'diamond',kind:'accessory',ry:0}).boxes[0].footprint,undefined);
});

test('collision overlays isolate same-hinge mesh identities, follow the pose and dispose without model changes',()=>{
 const scene=new THREE.Scene(),modelGroup=new THREE.Group(),root=new THREE.Group(),a=box(0,0,0),b=box(60,0,0);
 scene.add(modelGroup);modelGroup.add(root);root.add(a,b);
 let invalidations=0;
 const meshes=new Map([['h',root]]),context=vm.createContext({renderMeshes:meshes,T:()=>THREE,V:{studio:true,scene,frameScheduler:{invalidate:()=>invalidations++}},renderProps:()=>{}});
 const api=vm.runInContext(range('function requestStudioRender(','function toggleDoor(')+range('let sharedCollisionReport=','// A rendered hardware envelope')+';({showSharedCollisionReport,clearSharedCollisionReport,updateSharedCollisionOverlay,sharedCollisionTarget,report:()=>sharedCollisionReport})',context);
 assert.equal(api.sharedCollisionTarget({id:'h',meshIndex:1}),b);
 api.showSharedCollisionReport({movingRef:{id:'h',meshIndex:1,name:'Piastra'},blockerRef:{id:'h',meshIndex:0,name:'Perno'}},['pane']);
 const helpers=api.report().helpers;assert.equal(helpers.length,2);
 assert.equal(helpers[0].object,b);assert.equal(helpers[1].object,a);
 assert.equal(modelGroup.children.length,1);assert.equal(root.children.length,2);assert.equal(scene.children.length,3);
 const old=Array.from(helpers[0].geometry.attributes.position.array);
 b.position.x+=20;api.updateSharedCollisionOverlay();
 assert.notDeepEqual(Array.from(helpers[0].geometry.attributes.position.array),old);
 let disposed=0;for(const h of helpers){h.geometry.addEventListener('dispose',()=>disposed++);h.material.addEventListener('dispose',()=>disposed++)}
 api.clearSharedCollisionReport();assert.equal(disposed,4);assert.equal(scene.children.length,1);assert.equal(api.report(),null);
 assert.equal(b.position.x,80);assert.equal(root.children.length,2);assert.equal(invalidations,2);
});

test('closed extruded hardware preserves a through-hole and still stops at the actual surrounding material',()=>{
 const shape=new THREE.Shape();shape.moveTo(-20,-20);shape.lineTo(-20,20);shape.lineTo(20,20);shape.lineTo(20,-20);shape.closePath();
 const hole=new THREE.Path();hole.moveTo(-10,-10);hole.lineTo(10,-10);hole.lineTo(10,10);hole.lineTo(-10,10);hole.closePath();shape.holes.push(hole);
 const geometry=new THREE.ExtrudeGeometry(shape,{depth:10,bevelEnabled:false}),mesh=new THREE.Mesh(geometry),root=new THREE.Group();
 mesh.rotation.x=Math.PI/2;root.userData.assetStatus='original';root.add(mesh);renderMeshes.set('ring',root);
 const p=sharedRenderedBounds({id:'ring',kind:'accessory',name:'Ghiera',ry:0}).boxes[0];
 assert.ok(p.cells?.length>=4&&p.cells.length<=16,'closed ring should preserve its central opening');
 const knob={id:'pin',name:'Perno',x:p.x,y:p.y,z:p.z,w:2,h:4,d:2,ry:0},pivot={x:p.x,z:p.z};
 assert.equal(sharedSweep({...p,cells:undefined,volumes:undefined},[knob],pivot,1,Math.PI/2).initial,true);
 assert.equal(sharedSweep(p,[knob],pivot,1,Math.PI/2).angle,Math.PI/2);
 // Moving the ring around an external axis brings solid material into the pin.
 const hit=sharedSweep(p,[knob],{x:p.x+20,z:p.z},1,Math.PI/2);
 assert.ok(hit.angle>0&&hit.angle<Math.PI/2,hit.angle);assert.equal(hit.blockerRef.id,'pin');
 knob.x+=15;assert.equal(sharedSweep(p,[knob],pivot,1,Math.PI/2).initial,true);
 // All projected triangles, not just vertices, are covered by at least one cell.
 const attr=geometry.attributes.position;
 for(let i=0;i<attr.count;i+=3){
  const points=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(attr,i+j).applyMatrix4(mesh.matrixWorld));
  for(let u=0;u<=4;u++)for(let v=0;v<=4-u;v++){
   const point=points[0].clone().multiplyScalar(1-(u+v)/4).addScaledVector(points[1],u/4).addScaledVector(points[2],v/4);
   assert.ok(p.cells.some(([x,z,w,d])=>Math.abs(point.x-p.x-x)<=w/2+1e-6&&Math.abs(point.z-p.z-z)<=d/2+1e-6));
  }
 }
 // The hole is not inferred when a face is missing (not a closed shell).
 const open=new THREE.BufferGeometry();open.setAttribute('position',new THREE.BufferAttribute(attr.array.slice(9),3));mesh.geometry=open;
 const fallback=sharedRenderedBounds({id:'ring',kind:'accessory',ry:0}).boxes[0];
 assert.equal(fallback.cells,undefined);
});

test('open triangular surfaces and fallback assets do not receive a concave solid refinement',()=>{
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(40,40));mesh.rotation.x=Math.PI/2;
 const root=new THREE.Group();root.userData.assetStatus='original';root.add(mesh);renderMeshes.set('open',root);
 assert.equal(sharedRenderedBounds({id:'open',kind:'accessory',ry:0}).boxes[0].cells,undefined);
 root.userData.assetStatus='fallback';mesh.geometry=new THREE.BoxGeometry(40,40,40);
 assert.equal(sharedRenderedBounds({id:'open',kind:'accessory',ry:0}).boxes[0].cells,undefined);
});

test('volumetric closed shell distinguishes a horizontal tunnel from its solid surroundings and filled interior',()=>{
 const shape=new THREE.Shape();shape.moveTo(-20,-20);shape.lineTo(-20,20);shape.lineTo(20,20);shape.lineTo(20,-20);shape.closePath();
 const hole=new THREE.Path();hole.moveTo(-10,-10);hole.lineTo(10,-10);hole.lineTo(10,10);hole.lineTo(-10,10);hole.closePath();shape.holes.push(hole);
 const geometry=new THREE.ExtrudeGeometry(shape,{depth:10,bevelEnabled:false}),mesh=new THREE.Mesh(geometry),root=new THREE.Group();
 root.userData.assetStatus='original';root.add(mesh);renderMeshes.set('horizontal-ring',root);
 const p=sharedRenderedBounds({id:'horizontal-ring',kind:'accessory',name:'Ghiera',ry:0}).boxes[0];
 assert.ok(p.volumes?.length>=4&&p.volumes.length<=24,'closed horizontal tunnel should keep vertically distinct prisms');
 const pin={id:'pin',name:'Perno',x:p.x,y:p.y,z:p.z,w:2,h:2,d:2,ry:0},pivot={x:p.x,z:p.z};
 assert.equal(sharedSweep({...p,volumes:undefined},[pin],pivot,1,.1).initial,true);
 assert.equal(sharedSweep(p,[pin],pivot,1,Math.PI/2).angle,Math.PI/2);
 // Interior volume, not merely the triangulated boundary, must be occupied.
 pin.y+=15;assert.equal(sharedSweep(p,[pin],pivot,1,.1).initial,true);
 pin.y=p.y;pin.x+=15;assert.equal(sharedSweep(p,[pin],pivot,1,.1).initial,true);
 // Every sampled point of every triangle is retained, including vertical faces.
 const attr=geometry.attributes.position;
 for(let i=0;i<attr.count;i+=3){
  const points=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(attr,i+j).applyMatrix4(mesh.matrixWorld));
  for(let u=0;u<=4;u++)for(let v=0;v<=4-u;v++){
   const point=points[0].clone().multiplyScalar(1-(u+v)/4).addScaledVector(points[1],u/4).addScaledVector(points[2],v/4);
   assert.ok(p.volumes.some(([x,y,z,w,h,d])=>Math.abs(point.x-p.x-x)<=w/2+1e-6&&Math.abs(point.y-p.y-y)<=h/2+1e-6&&Math.abs(point.z-p.z-z)<=d/2+1e-6));
  }
 }
 const open=new THREE.BufferGeometry();open.setAttribute('position',new THREE.BufferAttribute(attr.array.slice(9),3));mesh.geometry=open;
 assert.equal(sharedRenderedBounds({id:'horizontal-ring',kind:'accessory',ry:0}).boxes[0].volumes,undefined);
});

test('configured clearance checks both height and footprint, without changing geometry',()=>{
 const a={id:'a',x:0,y:0,z:0,w:10,h:10,d:10,ry:0},b={id:'b',x:12,y:0,z:0,w:10,h:10,d:10,ry:0},pivot={x:0,z:0};
 assert.equal(sharedSweep(a,[b],pivot,1,.01,0).angle,.01);
 const horizontal=sharedSweep(a,[b],pivot,1,.01,3);assert.equal(horizontal.initial,true);assert.equal(horizontal.clearanceMm,3);
 b.x=0;b.y=12;
 assert.equal(sharedSweep(a,[b],pivot,1,.01,0).angle,.01);
 assert.equal(sharedSweep(a,[b],pivot,1,.01,3).initial,true);
 b.y=14;assert.equal(sharedSweep(a,[b],pivot,1,.01,3).angle,.01);
});

test('mirror caps and polished perimeter have separate materials without changing geometry',()=>{
 const split=vm.runInNewContext(range('function splitMirrorFaces(','function createMesh(')+';splitMirrorFaces');
 const shape=new THREE.Shape();shape.moveTo(-20,-40);shape.lineTo(20,-40);shape.lineTo(20,40);shape.lineTo(-20,40);shape.closePath();
 const geo=new THREE.ExtrudeGeometry(shape,{depth:6,bevelEnabled:false});
 const positions=Array.from(geo.attributes.position.array),normals=Array.from(geo.attributes.normal.array);
 split(geo);
 assert.deepEqual(Array.from(geo.attributes.position.array),positions);
 assert.deepEqual(Array.from(geo.attributes.normal.array),normals);
 assert.deepEqual([...new Set(geo.groups.map(g=>g.materialIndex))].sort(),[0,1,2]);
 let count=0;
 for(const g of geo.groups){
  assert.equal(g.start,count);count+=g.count;
  for(let i=g.start;i<g.start+g.count;i++){
   const z=geo.attributes.normal.getZ(i);
   assert.equal(g.materialIndex,z>.9?0:z<-.9?2:1);
  }
 }
 assert.equal(count,geo.attributes.normal.count);
});

test('selection highlights every glass material, preserves emissive GLB finishes and restores them exactly',()=>{
 const selected={selected:null},nodes=new Map(),api=vm.runInNewContext(range('const selectionEmissive=','function positionCamera(')+';highlight',{renderMeshes:nodes,U:selected,T:()=>THREE,requestStudioRender(){}});
 const face=new THREE.MeshPhysicalMaterial({color:0xffffff,emissive:0x100101,emissiveIntensity:2});
 const edge=new THREE.MeshPhysicalMaterial({color:0x226666});
 const original=face.emissive.clone(),oldIntensity=face.emissiveIntensity;
 const glass=new THREE.Mesh(new THREE.BoxGeometry(10,20,6),[face,edge]),calibrated=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({emissive:0x123456,emissiveIntensity:3}));
 calibrated.userData.calibratedHardware=true;
 nodes.set('glass',glass);nodes.set('calibrated',calibrated);
 api();assert.ok(face.emissive.equals(original));assert.equal(face.emissiveIntensity,oldIntensity);
 selected.selected='glass';api();assert.ok(edge.emissive.getHex()!==0);assert.ok(!face.emissive.equals(original));
 const once=face.emissive.clone();api();assert.ok(once.equals(face.emissive),'repeated selection must not accumulate glow');
 selected.selected='calibrated';api();assert.ok(face.emissive.equals(original));assert.equal(face.emissiveIntensity,oldIntensity);assert.equal(edge.emissive.getHex(),0);
 assert.equal(calibrated.material.emissive.getHex(),0x123456);assert.equal(calibrated.material.emissiveIntensity,3);
});

test('studio glass shader extends actual Three.js r128 without redeclaring the reflectedLight struct',()=>{
 const patch=vm.runInNewContext(range('function studioGlassShader(','// ExtrudeGeometry groups both caps')+';studioGlassShader');
 const shader={fragmentShader:THREE.ShaderLib.physical.fragmentShader};
 assert.match(shader.fragmentShader,/ReflectedLight reflectedLight/);
 patch(shader);
 assert.match(shader.fragmentShader,/vec3 vsStudioReflectedLight =/);
 assert.match(shader.fragmentShader,/gl_FragColor = vec4\( outgoingLight \* 0\.54 \+ vsStudioReflectedLight/);
 assert.doesNotMatch(shader.fragmentShader,/vec3 reflectedLight\s*=/);
 assert.equal((shader.fragmentShader.match(/gl_FragColor = vec4\(/g)||[]).length,1);
});

test('rectangular mirror catalog entry builds a rectangle instead of an invalid curved profile',()=>{
 const buildMirror=vm.runInNewContext(range('function buildMirror(','function build(cat,')+';buildMirror');
 const objects=[];buildMirror((kind,name,x,y,z,w,h,d,extra)=>{const o={kind,name,x,y,z,w,h,d,...extra};objects.push(o);return o},'rettangolo');
 const mirror=objects.find(o=>o.kind==='mirror');
 assert.equal(mirror.w,1100);assert.equal(mirror.h,1700);assert.equal(mirror.d,6);
 assert.equal(mirror.shape,undefined);assert.equal(mirror.cadProfile,undefined);
});

test('GS304 calibrated finishes distinguish metal, screws and seals while preserving manual material overrides',()=>{
 const finish=vm.runInNewContext(range('function finishGS304(','function stationaryPartAtRest(')+';finishGS304',{T:()=>THREE,hardwareMaterial:()=>new THREE.MeshStandardMaterial({color:0x8a9196,metalness:.91,roughness:.32,envMapIntensity:1.15})});
 const root=new THREE.Group(),make=(name,manual=false)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffffff}));m.name=name;if(manual)m.material.userData.vsManualFinish=true;root.add(m);return m};
 const plate=make('GS-304-D-B-990-1-S-B P2'),seal=make('Tesnenie - vlozka'),screw=make('M6x16_DIN 7991'),manual=make('GS-304-D-B-990-1-S-B P1',true);
 const original=manual.material,geometry=plate.geometry;
 finish(root);
 assert.equal(plate.geometry,geometry);assert.equal(plate.material.metalness,.91);assert.equal(plate.material.envMapIntensity,.9);
 assert.equal(seal.material.metalness,0);assert.ok(seal.material.color.r<plate.material.color.r);assert.equal(screw.material.metalness,.91);
 assert.equal(manual.material,original);
});
