'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
(async()=>{})();
test('actual inclined edges, two perpendicular offsets, slots and validation',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const p=[[0,0],[1200,700],[1200,1850],[0,1850]],h={x:100,y:200,r:15};
 const lock={first:0,second:3,d1:100,d2:60,ref:'center'};
 const near=(a,b)=>assert.ok(Math.abs(a-b)<.002,a+' != '+b);
 const result=G.locateFromEdges(p,[],h,lock);near(result.x,60);near(G.edgeDistance(p,[],0,result),100);assert.ok(G.validate(p,[result]).ok);
 const changed=[[0,0],[1200,500],[1200,1850],[0,1850]];const next=G.locateFromEdges(changed,[],result,lock);near(next.x,60);near(G.edgeDistance(changed,[],0,next),100);
 const outer={...lock,ref:'outer'};const circle=G.locateFromEdges(p,[],h,outer);near(circle.x,75);near(G.edgeDistance(p,[],0,circle,'outer'),100);
 const slot={...h,type:'slot',length:80,angle:35};const placed=G.locateFromEdges(p,[],slot,outer);near(G.edgeDistance(p,[],0,placed,'outer'),100);near(G.edgeDistance(p,[],3,placed,'outer'),60);
 assert.ok(G.validate(p,[placed]).ok);assert.throws(()=>G.locateFromEdges(p,[],h,{...lock,first:1,second:3}),/paralleli/);assert.throws(()=>G.locateFromEdges(p,[.2],h,lock),/rettilineo/);
 const reverse=[...p].reverse();const reversed=G.locateFromEdges(reverse,[],h,{...lock,first:2,second:3});near(reversed.x,result.x);near(reversed.y,result.y);
 const normalized=G.normalize(p,[{...result,edgePlacement:lock}]);assert.deepEqual(normalized.holes[0].edgePlacement,lock);
});

test('horizontal and vertical measurements from inclined edges preserve actual requested distances',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const p=[[0,0],[1200,700],[1200,1850],[0,1850]],h={x:100,y:200,r:15};
 const lock={first:0,second:3,d1:100,d2:100,ref:'center',axis1:'y',axis2:'x'};
 const near=(a,b)=>assert.ok(Math.abs(a-b)<.002,a+' != '+b);
 const result=G.locateFromEdges(p,[],h,lock);near(result.x,100);near(result.y,100+700/12);assert.ok(G.validate(p,[result]).ok);
 const vertical=G.edgeDimension(p,[],0,result,'y'),horizontal=G.edgeDimension(p,[],3,result,'x');
 near(vertical.start[0],vertical.end[0]);near(vertical.end[1]-vertical.start[1],100);
 near(horizontal.start[1],horizontal.end[1]);near(horizontal.end[0]-horizontal.start[0],100);
 const changed=[[0,0],[1200,500],[1200,1850],[0,1850]],next=G.locateFromEdges(changed,[],result,lock);
 near(next.x,100);near(next.y,100+500/12);
 const outer={...lock,ref:'outer'};const placed=G.locateFromEdges(p,[],h,outer);near(G.edgeDistance(p,[],0,placed,'outer','y'),100);near(G.edgeDistance(p,[],3,placed,'outer','x'),100);
 assert.throws(()=>G.locateFromEdges(p,[],h,{...lock,axis1:'x',axis2:'x'}),/orizzontale/);
 assert.throws(()=>G.locateFromEdges(p,[],h,{...lock,first:1}),/paralleli/);
 assert.throws(()=>G.locateFromEdges(p,[],h,{...lock,first:1,second:2}),/parallelo/);
});

test('adjacent right and inclined bottom references allow extension past the physical edge',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const p=[[0,0],[1200,700],[1200,1850],[0,1850]],h={x:100,y:200,r:15};
 const lock={first:1,second:0,d1:200,d2:100,ref:'center',axis1:'x',axis2:'y'};
 const result=G.locateFromEdges(p,[],h,lock);
 assert.ok(Math.abs(result.x-1000)<.002);assert.ok(Math.abs(result.y-(100+700*1000/1200))<.002);
 assert.ok(G.validate(p,[result]).ok);
 const shortRight=[[0,0],[1200,700],[1200,1850],[0,1850]];
 const nearCorner=G.locateFromEdges(shortRight,[],h,{...lock,d1:400});
 assert.ok(nearCorner.y<700);
 assert.ok(G.validate(shortRight,[nearCorner]).ok);
 assert.ok(Math.abs(G.edgeDistance(shortRight,[],1,nearCorner,'center','x')-400)<.002);
 assert.equal(G.validate(p,[G.locateFromEdges(p,[],h,{...lock,d1:1400})]).ok,false);
});

test('production control calculates real capsule clearances and independent limits',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const shape={outline:[[0,0],[200,0],[200,150],[0,150]],voids:[[[100,60],[120,60],[120,80],[100,80]]]};
 const holes=[{x:30,y:50,r:5},{x:70,y:50,r:5,type:'slot',length:30,angle:0}];
 const cuts=[shape.voids[0],[[140,60],[160,60],[160,80],[140,80]]];
 const profile={version:1,reference:'Fixture sintetica',limits:{diameter:10,edge:25,holes:20,void:20,cutEdge:55,cuts:21}};
 const snapshot=JSON.stringify([shape,holes,cuts,profile]),r=G.productionCheck(shape,holes,cuts,profile);
 assert.equal(r.minima.diameter.value,10);assert.equal(r.minima.edge.value,25);assert.equal(r.minima.holes.value,20);
 assert.ok(Math.abs(r.minima.void.value-(Math.hypot(20,10)-5))<1e-8);
 assert.equal(r.minima.cutEdge.value,60);assert.equal(r.minima.cuts.value,20);
 assert.deepEqual(r.failedKeys,['void','cuts']);assert.equal(JSON.stringify([shape,holes,cuts,profile]),snapshot);
 assert.equal(G.productionCheck(shape,holes,cuts).issues.length,0);
 assert.throws(()=>G.productionProfile({...profile,limits:{edge:-1}}),/Limite/);
 assert.throws(()=>G.productionProfile({...profile,reference:''}),/riferimento/);
});
test('capsules detect crossing concave edges and internal cutouts even with no configured profile',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const outline=[[0,0],[100,0],[100,100],[60,100],[60,40],[40,40],[40,100],[0,100]];
 const crossing={x:50,y:70,r:3,type:'slot',length:80,angle:0};
 assert.ok(G.productionCheck({outline,voids:[]},[crossing]).issues.some(i=>i.key==='edge'&&i.conflict));
 const shape={outline:[[0,0],[100,0],[100,100],[0,100]],voids:[[[50,50],[65,50],[65,65],[50,65]]]};
 assert.ok(G.productionCheck(shape,[{x:47,y:55,r:4}]).issues.some(i=>i.key==='void'&&i.conflict));
 assert.ok(G.productionCheck(shape,[{x:52,y:55,r:1}]).issues.some(i=>i.key==='void'&&i.conflict));
 const tangent=G.productionCheck(shape,[{x:10,y:15,r:5},{x:20,y:15,r:5}]);
 assert.ok(tangent.issues.some(i=>i.key==='holes'&&i.conflict));
 const tilted=G.productionCheck({outline:shape.outline,voids:[]},[{x:30,y:30,r:5,type:'slot',length:30,angle:45}],[],null,true);
 assert.equal(tilted.approximate,true);assert.ok(Math.abs(tilted.minima.edge.value-(25-10/Math.sqrt(2)))<1e-8);
});
