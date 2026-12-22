'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('three'),ctx=vm.createContext({ArrayBuffer,DataView,Uint8Array,TextEncoder,TextDecoder,Math,Number});
ctx.window=ctx;
vm.runInContext(fs.readFileSync('public/shared-hinge-calibration.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('public/technical-preview.js','utf8'),ctx);
const api=ctx.VSSharedHinge;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const fixture=()=>{
 const root=new THREE.Group(),nested=new THREE.Group();root.add(nested);nested.position.set(1,2,3);
 const nodes=['plateA','plateB','pin'].map((name,i)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(4,20,3));mesh.name=name;mesh.position.set(i*4,5,0);nested.add(mesh);return mesh});
 const raw={version:1,a:[0,0,0],b:[4,0,0],axisStart:[2,0,-5],axisEnd:[2,50,-5],rotation:[0,0,0],scale:1,edgeA:'right',edgeB:'left',yaw:0,thicknessA:10,thicknessB:10,parts:nodes.map((n,i)=>({...api.identity(n),role:['A','B','pin'][i]}))};
 const installation={id:'hinge',a:{id:'a',datum:[1000,400,0],edge:'right',yaw:0,thickness:10},b:{id:'b',datum:[1004,400,0],edge:'left',yaw:0,thickness:10},pivot:{x:1002,z:-5}};
 return {root,nodes,raw,installation};
};
test('real original GLB mesh hierarchy is placed at both measured datums with separate rigid parts',()=>{
 const {root,nodes,raw,installation}=fixture();
 const result=api.build(THREE,root,raw,installation,[1000,400,5]);
 const {group}=result;
 assert.equal(group.children.length,3);assert.equal(group.children[0].userData.sharedPanel,'a');assert.equal(group.children[1].userData.sharedPanel,'b');assert.equal(group.children[2].userData.sharedPanel,undefined);
 const origin=new THREE.Group();origin.position.set(1000,400,5);origin.add(group);origin.updateWorldMatrix(true,true);
 const mobile=group.children[1].children[0],p=mobile.getWorldPosition(new THREE.Vector3());
 near(p.x,1005);near(p.y,407);near(p.z,3);
 assert.notEqual(mobile.geometry,nodes[1].geometry);assert.notEqual(mobile.material,nodes[1].material);
 group.children[1].rotation.y=Math.PI/2;origin.updateWorldMatrix(true,true);
 const fixed=group.children[0].children[0].getWorldPosition(new THREE.Vector3());near(fixed.x,1001);near(fixed.z,3);
 near(nodes[1].position.x,4);assert.equal(nodes[1].parent.name,'');
 assert.deepEqual(Array.from(result.axis[0]),[1002,400,-5]);
});
test('fit handles raw GLB units and rotated installation without arbitrary mirroring',()=>{
 const {raw,installation}=fixture();
 for(const k of ['a','b','axisStart','axisEnd'])raw[k]=raw[k].map(n=>n/1000);raw.scale=1000;
 installation.a.yaw=90;installation.b.yaw=90;installation.b.datum=[1000,400,-4];installation.pivot={x:995,z:-2};
 const result=api.fit(THREE,raw,installation);near(result.axis[0][0],995);near(result.axis[0][2],-2);
});
test('missing roles, changed meshes, mismatched datum, thickness, edge and axis refuse original display',()=>{
 const f=fixture(),{raw,installation,root}=f;
 assert.throws(()=>api.validate({...raw,parts:raw.parts.map(p=>({...p,role:'A'}))}),/entrambi/);
 assert.throws(()=>api.match(root,{...raw,parts:raw.parts.map((p,i)=>i===0?{...p,vertices:999}:p)}),/mesh/);
 assert.throws(()=>api.fit(THREE,raw,{...installation,b:{...installation.b,datum:[1008,400,0]}}),/datum B/);
 assert.throws(()=>api.fit(THREE,raw,{...installation,a:{...installation.a,thickness:12}}),/spessori/);
 assert.throws(()=>api.fit(THREE,raw,{...installation,a:{...installation.a,edge:'left'}}),/Bordi/);
 assert.throws(()=>api.fit(THREE,raw,{...installation,pivot:{x:1002,z:-2}}),/asse di apertura/);
 assert.throws(()=>api.fit(THREE,{...raw,axisEnd:[3,50,-5]},installation),/verticale/);
});
function glb(doc){
 const bytes=new TextEncoder().encode(JSON.stringify(doc)),n=(bytes.length+3)&~3,out=new Uint8Array(20+n+12),v=new DataView(out.buffer);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,out.length,true);v.setUint32(12,n,true);v.setUint32(16,0x4e4f534a,true);
 out.fill(32,20,20+n);out.set(bytes,20);v.setUint32(20+n,4,true);v.setUint32(24+n,0x004e4942,true);out.set([1,2,3,4],28+n);return out.buffer;
}
function parse(bytes){const v=new DataView(bytes),n=v.getUint32(12,true);return {doc:JSON.parse(new TextDecoder().decode(bytes.slice(20,20+n))),tail:Array.from(new Uint8Array(bytes,20+n))}}
test('GLB patch persists or explicitly removes shared calibration without changing geometry, nodes or binary data',()=>{
 const {raw}=fixture(),doc={asset:{version:'2.0'},nodes:[{name:'plateA',mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{count:24}]};
 const source=glb(doc),single={enabled:false,values:[],plane:'front'},patch=ctx.VSTechPreview.patchGlb;
 const edited=patch(source,single,[],raw),parsed=parse(edited.buffer);
 assert.equal(parsed.doc.asset.extras.vsSharedHingeCalibration.version,1);assert.deepEqual(parsed.doc.nodes,doc.nodes);assert.deepEqual(parsed.doc.meshes,doc.meshes);assert.deepEqual(parsed.tail,parse(source).tail);
 const preserved=parse(patch(edited.buffer,single,[]).buffer);assert.deepEqual(preserved.doc.asset.extras.vsSharedHingeCalibration,parsed.doc.asset.extras.vsSharedHingeCalibration);
 const reset=parse(patch(edited.buffer,single,[],null).buffer);assert.equal(reset.doc.asset.extras.vsSharedHingeCalibration,undefined);assert.deepEqual(reset.tail,parsed.tail);
});
test('Studio swaps schematic only after matching calibrated original, otherwise retains schematic',async()=>{
 const code=fs.readFileSync('public/studio.js','utf8'),start=code.indexOf('async function loadSharedTechnicalGLB('),end=code.indexOf('function drawScene(',start);
 const f=fixture(),source=f.root,cache=new Map(),scene=new THREE.Group(),placeholder=new THREE.Group(),reference=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));placeholder.position.set(1000,400,5);placeholder.add(reference);scene.add(placeholder);
 const object={id:'hinge',technicalId:'real-hinge',sharedMount:{panelId:'b'}};
 source.userData.vsSharedHingeCalibration=f.raw;
 let install=f.installation;
 let disposed=0;reference.geometry.addEventListener('dispose',()=>disposed++);reference.material.addEventListener('dispose',()=>disposed++);
 const context=vm.createContext({materialCache:new Map(),porcelainMaterials:new Map(),window:{THREE:{GLTFLoader:true},VSSharedHinge:api},T:()=>THREE,V:{studio:true},techGLBCache:cache,cachedTechnicalGLB:key=>{const p=Promise.resolve(source);cache.set(key,p);return p},sharedInstallation:()=>install,highlight:()=>{},renderProps:()=>{},U:{selected:object.id}});
 const disposal=code.slice(code.indexOf('function disposeStudioResources('),code.indexOf('function disposeModel('));
 const load=vm.runInContext(disposal+code.slice(start,end)+';loadSharedTechnicalGLB',context);
 await load(object,placeholder);assert.equal(placeholder.userData.assetStatus,'shared-original');assert.equal(placeholder.children.length,3);assert.equal(reference.parent,null);assert.equal(disposed,2);
 const other=new THREE.Group(),schematic=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));other.position.copy(placeholder.position);other.add(schematic);scene.add(other);
 install={...install,pivot:{x:999,z:0}};
 await load(object,other);assert.equal(other.userData.assetStatus,'shared-review');assert.equal(other.children[0],schematic);assert.match(other.userData.sharedReason,/asse di apertura/);
});

test('contact review normalizes valid cross-role pairs and rejects invalid or duplicate exemptions',()=>{
 const {raw,root,installation}=fixture();
 assert.equal(api.validate(raw).collisionReviewed,false);
 const reviewed={...raw,collisionReviewed:true,contacts:[[2,1]]};
 const c=api.validate(reviewed);
 assert.deepEqual(JSON.parse(JSON.stringify(c.contacts)),[[1,2]]);
 const result=api.build(THREE,root,reviewed,installation,[1000,400,5]);
 assert.equal(result.collisionReviewed,true);assert.equal(result.group.children[1].children[0].userData.sharedPartIndex,1);assert.equal(result.group.children[2].children[0].userData.sharedPartRole,'pin');
 for(const contacts of [[[0,0]],[[1,3]],[[1,2],[2,1]],[[0,'1']]])assert.throws(()=>api.validate({...reviewed,contacts}),/Contatto/);
 const single={enabled:false,values:[],plane:'front'},patch=ctx.VSTechPreview.patchGlb;
 const data=parse(patch(glb({asset:{version:'2.0'}}),single,[],reviewed).buffer).doc.asset.extras.vsSharedHingeCalibration;
 assert.equal(data.collisionReviewed,true);assert.deepEqual(data.contacts,[[1,2]]);
});

const independentReference=()=>({source:'fisica',product:'TEST-01',document:'Fixture sintetica, non prova fisica',reviewer:'Test automatico',date:'2026-12-18',tolerance:.1,reference:{x:12,y:20,z:3,datumDistance:4,axisLength:50}});
test('quantitative review uses oriented vertices, scale and independently measured dimensions',()=>{
 const {root,raw}=fixture(),ref=independentReference(),metric=api.measure(THREE,root,raw);
 assert.deepEqual(JSON.parse(JSON.stringify(metric.dimensions)),ref.reference);
 const record=api.recordVerification(THREE,root,raw,ref);
 assert.equal(api.verify(THREE,root,{...raw,verification:record}).status,'documented');
 const rotated=api.measure(THREE,root,{...raw,rotation:[0,90,0],scale:2});
 near(rotated.dimensions.x,6);near(rotated.dimensions.z,24);near(rotated.dimensions.y,40);near(rotated.dimensions.datumDistance,8);
 assert.throws(()=>api.recordVerification(THREE,root,raw,{...ref,reference:{...ref.reference,x:12.11}}),/fuori tolleranza/);
 assert.throws(()=>api.recordVerification(THREE,root,raw,{...ref,date:'2026-02-30'}),/Data/);
 assert.throws(()=>api.recordVerification(THREE,root,raw,{...ref,reviewer:''}),/reviewer/);
 assert.throws(()=>api.recordVerification(THREE,root,raw,{...ref,tolerance:0}),/Tolleranza/);
});
test('review detects same-count geometry, transforms, index, datums and contact-profile changes',()=>{
 const {root,raw,nodes,installation}=fixture();
 const record=api.recordVerification(THREE,root,raw,independentReference()),reviewed={...raw,verification:record};
 assert.equal(api.verify(THREE,root,raw).status,'unverified');
 assert.equal(api.verify(THREE,root,{...reviewed,b:[4.1,0,0]}).status,'stale');
 assert.equal(api.verify(THREE,root,{...reviewed,collisionReviewed:true,contacts:[[0,2]]}).status,'stale');
 nodes[0].position.x+=.01;assert.equal(api.verify(THREE,root,reviewed).status,'stale');nodes[0].position.x-=.01;
 const position=nodes[0].geometry.attributes.position;const x=position.getX(0);position.setX(0,x+.01);
 assert.equal(api.verify(THREE,root,reviewed).status,'stale');position.setX(0,x);
 const index=nodes[0].geometry.index,v=index.getX(0);index.setX(0,index.getX(1));
 assert.equal(api.verify(THREE,root,reviewed).status,'stale');index.setX(0,v);
 const bad={...reviewed,verification:{...record,reference:{...record.reference,x:40}}};
 assert.equal(api.verify(THREE,root,bad).status,'mismatch');
 assert.equal(api.build(THREE,root,bad,installation,[1000,400,5]).verification.status,'mismatch');
 const source=glb({asset:{version:'2.0'}}),patched=ctx.VSTechPreview.patchGlb(source,{enabled:false,values:[],plane:'front'},[],reviewed);
 assert.deepEqual(parse(patched.buffer).doc.asset.extras.vsSharedHingeCalibration.verification,JSON.parse(JSON.stringify(record)));
 assert.deepEqual(parse(patched.buffer).tail,parse(source).tail);
});
