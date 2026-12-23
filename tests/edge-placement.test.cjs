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

test('analytic circle and slot clearances use arcs instead of inscribed polygon chords, including reversed winding',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const b=Math.tan(Math.PI/8),points=[[100,0],[0,100],[-100,0],[0,-100]],bulges=[b,b,b,b],circle={points,bulges};
 const shape={outline:G.tessellateProfile(points,bulges,2),voids:[]};
 const at=90/Math.sqrt(2),hole={x:at,y:at,r:5},profile={version:1,reference:'Fixture sintetica',limits:{edge:5}};
 const r=G.productionCheck(shape,[hole],[],profile,false,{outline:circle});
 assert.ok(Math.abs(r.minima.edge.value-5)<1e-8);assert.equal(r.issueCount,0);
 assert.ok(G.productionCheck(shape,[hole],[],profile,true).minima.edge.value<5);
 const reverse={points:[...points].reverse(),bulges:[-b,-b,-b,-b]};
 assert.equal(G.productionCheck(shape,[hole],[],profile,false,{outline:reverse}).issueCount,0);
 const slot={x:60,y:0,r:5,type:'slot',length:60,angle:0};
 assert.ok(Math.abs(G.productionCheck(shape,[slot],[],null,false,{outline:circle}).minima.edge.value-10)<1e-8);
 const tangent={...slot,x:70};
 const conflict=G.productionCheck(shape,[tangent],[],null,false,{outline:circle});
 assert.equal(conflict.issues[0].conflict,true);assert.deepEqual(conflict.issues[0].targets,{holes:[0],contour:true});
 const outside=G.productionCheck(shape,[{x:110,y:0,r:2}],[],null,false,{outline:circle});
 assert.ok(outside.issues.some(i=>i.conflict));
});
test('analytic arc-to-arc and line-to-arc distances cover internal voids, crossings and containment',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry,b=Math.tan(Math.PI/8);
 const circ=(x,y,r)=>({points:[[x+r,y],[x,y+r],[x-r,y],[x,y-r]],bulges:[b,b,b,b]});
 const poly=c=>G.tessellateProfile(c.points,c.bulges,.5);
 const outer=circ(0,0,100),voidA=circ(40,0,10),voidB=circ(70,0,10);
 const shape={outline:poly(outer),voids:[poly(voidA),poly(voidB)]};
 const profiles={outline:outer,voids:[voidA,voidB],cuts:[voidA,voidB]};
 const report=G.productionCheck(shape,[{x:20,y:0,r:4}],shape.voids,null,false,profiles);
 assert.ok(Math.abs(report.minima.void.value-6)<1e-8);
 assert.ok(Math.abs(report.minima.cutEdge.value-20)<1e-8);
 assert.ok(Math.abs(report.minima.cuts.value-10)<1e-8);
 const slot={x:40,y:0,r:2,length:50,angle:0,type:'slot'};
 assert.ok(G.productionCheck(shape,[slot],shape.voids,null,false,profiles).issues.some(i=>i.key==='void'&&i.conflict));
 const overlap=circ(45,0,10),inside=circ(40,0,2);
 for(const other of [overlap,inside,circ(60,0,10)]){
  assert.equal(G.productionCheck(shape,[],[poly(voidA),poly(other)],null,false,{...profiles,cuts:[voidA,other]}).minima.cuts.value,0);
 }
 const rectangular={outline:[[0,0],[200,0],[200,200],[0,200]],voids:[poly(circ(30,40,10))]};
 assert.ok(Math.abs(G.productionCheck(rectangular,[],[],null,false,{voids:[circ(30,40,10)]}).minima.cutEdge.value-20)<1e-8);
});

test('exact capsule validation catches contacts missed by inscribed circles and slots',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const square=[[0,0],[500,0],[500,500],[0,500]],theta=Math.PI/48;
 const a={x:200,y:200,r:50},b={x:200+99.95*Math.cos(theta),y:200+99.95*Math.sin(theta),r:50};
 assert.equal(G.validate(square,[a,b]).ok,false);
 assert.equal(G.validate(square,[a,{...b,x:200+100.1*Math.cos(theta),y:200+100.1*Math.sin(theta)}]).ok,true);
 const slot={x:250,y:200,r:5,type:'slot',length:220,angle:0};
 const voids=[[[235,180],[265,180],[265,220],[235,220]]];
 assert.match(G.validate(square,[slot],voids).error,/scasso interno/);
 const void2=[[[340,202],[360,202],[360,240],[340,240]]];
 assert.match(G.validate(square,[slot],void2).error,/scasso interno/);
 assert.equal(G.validate(square,[{...slot,y:150}],voids).ok,true);
 // Concave contour: both endpoints are inside, but the cutting axis crosses a notch.
 const notch=[[0,0],[500,0],[500,500],[270,500],[270,175],[230,175],[230,500],[0,500]];
 assert.equal(G.validate(notch,[slot]).ok,false);
 const valid=G.validate(square,[],voids);assert.equal(valid.areaMm2,250000-1200);
});

test('native slot profile has two exact semicircles and preserves rotated dimensions',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 for(const angle of [0,37,90,-45,180]){
  const h={x:123,y:456,r:7,type:'slot',length:83,angle};
  const source=JSON.stringify(h),p=G.slotProfile(h);
  assert.deepEqual(p.bulges,[0,1,0,1]);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
  for(const i of [1,3]){const arc=G.arcGeometry(p.points[i],p.points[(i+1)%4],p.bulges[i]);near(arc.angle,Math.PI);near(arc.radius,h.r)}
  near(Math.hypot(p.points[0][0]-p.points[1][0],p.points[0][1]-p.points[1][1]),h.length-2*h.r);
  near(p.points.reduce((n,q)=>n+q[0],0)/4,h.x);near(p.points.reduce((n,q)=>n+q[1],0)/4,h.y);
  assert.ok(G.signedArea(p.points)>0);assert.equal(JSON.stringify(h),source);
 }
 assert.throws(()=>G.slotProfile({type:'slot',x:0,y:0,r:5,length:10,angle:0}),/Asola/);
});

test('exact profile consistency accepts CAD samples and rejects mismatched points or bulges',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const points=[[0,0],[200,0],[200,150],[0,150]],bulges=[0,0,1,0],profile={points,bulges};
 for(const tol of [.35,.18,.2,.025]){
  const outline=G.tessellateProfile(points,bulges,tol);
  assert.equal(G.profileConsistency(outline,profile).ok,true);
  assert.equal(G.profileConsistency(G.normalize(outline).points,profile).ok,true);
  assert.equal(G.profileConsistency([...outline.slice(3),...outline.slice(0,3)].reverse(),profile).ok,true);
 }
 const outline=G.tessellateProfile(points,bulges,.35);
 assert.equal(G.profileConsistency(outline,{points,bulges:[0,0,.7,0]}).ok,false);
 assert.equal(G.profileConsistency(outline,{points,bulges:[0,0,NaN,0]}).ok,false);
 assert.equal(G.profileConsistency(outline,{points:points.map(p=>[p[0]+1,p[1]]),bulges}).ok,false);
 assert.equal(G.profileConsistency(points,{points,bulges:[0,0,0,0]}).ok,true);
});

test('internal cutouts must remain disjoint and strictly inside the exact manufacturing contour',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const outer=[[0,0],[100,0],[100,100],[0,100]];
 const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 for(const p of [box(100,20,10,10),box(101,20,10,10),box(95,20,10,10)]){
  const report=G.productionCheck({outline:outer,voids:[p]});
  assert.ok(report.issues.some(i=>i.key==='cutEdge'&&i.conflict));
 }
 assert.equal(G.productionCheck({outline:outer,voids:[box(20,20,10,10)]}).issueCount,0);
 const report=G.productionCheck({outline:outer,voids:[box(20,20,10,10),box(25,25,10,10)]});
 assert.ok(report.issues.some(i=>i.key==='cuts'&&i.conflict));
});

test('analytic extents include cardinal extrema absent from sampled vertices',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const points=Array.from({length:4},(_,i)=>{const a=(17+i*90)*Math.PI/180;return [123+100*Math.cos(a),-27+100*Math.sin(a)]});
 const q=Math.tan(Math.PI/8),bulges=Array(4).fill(q),profile={points,bulges};
 const exact=G.profileBounds(profile),sampled=G.tessellateProfile(points,bulges,.35);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
 near(exact.minX,23);near(exact.maxX,223);near(exact.minY,-127);near(exact.maxY,73);near(exact.width,200);near(exact.height,200);
 assert.ok(Math.max(...sampled.map(p=>p[0]))<exact.maxX-.001);
 const reversed=G.profileBounds({points:[...points].reverse(),bulges:bulges.map(b=>-b)});
 for(const k of Object.keys(exact))near(exact[k],reversed[k]);
 // A major 270-degree arc must include the extrema of the long sweep only.
 const major={points:[[0,0],[100,0],[50,20]],bulges:[2,0,0]},m=G.profileBounds(major);
 near(m.minX,-12.5);near(m.maxX,112.5);near(m.minY,-100);near(m.maxY,20);
 assert.throws(()=>G.profileBounds({points:[[0,0],[1,1],[Infinity,0]],bulges:[]}),/Profilo/);
});

test('CAD mirror and rotation transform the oblong axis, not its diameter or length',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),code=fs.readFileSync('public/cad2d.js','utf8');
 const start=code.indexOf('function transformedSlotAngle('),end=code.indexOf('function fillet(',start);
 const s={pts:[[0,0],[200,0],[200,200],[0,200]],bulges:[0,0,.2,0],holes:[{type:'slot',x:60,y:70,r:5,length:40,angle:37}]};
 const ctx={s,Math,round:v=>Math.round(v*1000)/1000,record:()=>{},clearEdgeLocks:()=>{},bounds:()=>({minX:0,maxX:200,minY:0,maxY:200}),fit:()=>{}};
 const transform=vm.runInNewContext(code.slice(start,end)+';transform',ctx);
 transform(([x,y])=>[-x,y],true);assert.equal(s.holes[0].angle,143);assert.equal(s.holes[0].x,140);assert.equal(s.bulges[2],-.2);
 transform(([x,y])=>[-x,y],true);assert.equal(s.holes[0].angle,37);assert.equal(s.holes[0].x,60);assert.equal(s.bulges[2],.2);
 transform(([x,y])=>[x,-y],true);assert.equal(s.holes[0].angle,143);
 transform(([x,y])=>[-y,x]);assert.equal(s.holes[0].angle,53);assert.equal(s.holes[0].r,5);assert.equal(s.holes[0].length,40);
});

test('CAD circular-chord resize does not accept a wrong target dimension',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry,fs=require('node:fs'),vm=require('node:vm');
 const code=fs.readFileSync('public/cad2d.js','utf8'),start=code.indexOf('function resize(axis,v)'),end=code.indexOf('function selectFitting',start);
 const s={pts:[[0,0],[100,0],[100,100],[0,100]],bulges:[0,1,0,0],holes:[],anchors:{}};
 let history=0,status='';
 const ctx={s,G:()=>G,Math,num:Number,round:v=>Math.round(v*1000)/1000,exactBounds:()=>G.profileBounds({points:s.pts,bulges:s.bulges}),render:()=>{},setStatus:v=>status=v,mutate:fn=>{history++;fn()}};
 const api=vm.runInNewContext(code.slice(start,end)+';({resize,dimensions})',ctx);
 assert.equal(api.dimensions().w,150);const saved=JSON.stringify(s);
 api.resize('x',300);assert.equal(history,0);assert.equal(JSON.stringify(s),saved);assert.match(status,/non è ottenibile/);
 s.bulges=[];api.resize('x',300);assert.equal(history,1);assert.equal(api.dimensions().w,300);
});

test('machine limits compare local exact envelope and largest drill/slot, including equality',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const shape={outline:[[0,0],[300,0],[300,200],[0,200]],voids:[]};
 const holes=[{x:60,y:60,r:5},{x:120,y:60,r:10},{x:200,y:120,r:8,type:'slot',length:50,angle:37}];
 const profile={version:1,reference:'Fixture macchina',limits:{maxWidth:299,maxHeight:200,maxDiameter:19,maxSlotLength:49}};
 const before=JSON.stringify([shape,holes,profile]),r=G.productionCheck(shape,holes,[],profile);
 assert.deepEqual(r.failedKeys,['maxWidth','maxDiameter','maxSlotLength']);
 assert.deepEqual([r.maxima.maxWidth.value,r.maxima.maxHeight.value,r.maxima.maxDiameter.value,r.maxima.maxSlotLength.value],[300,200,20,50]);
 assert.equal(r.minima.diameter.value,10);assert.ok(r.affected.contour);assert.deepEqual(r.affected.holes,[1,2]);assert.ok(r.issues.every(i=>i.direction==='max'));
 assert.equal(JSON.stringify([shape,holes,profile]),before);
 const equal={...profile,limits:{maxWidth:300,maxHeight:200,maxDiameter:20,maxSlotLength:50}};
 assert.equal(G.productionCheck(shape,holes,[],equal).issueCount,0);
 assert.equal(G.productionCheck(shape,[],[],equal).maxima.maxSlotLength,undefined);
 assert.ok(G.productionCheck(shape,[],[],{...profile,limits:{maxHeight:199}}).issues.some(i=>i.key==='maxHeight'));
});

test('machine envelope uses analytic arc extrema and remains backward compatible with legacy profiles',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const exact={points:[[0,0],[100,0],[50,20]],bulges:[2,0,0]},shape={outline:G.tessellateProfile(exact.points,exact.bulges,.35),voids:[]};
 const b=G.profileBounds(exact);assert.ok(b.width>100);
 const report=G.productionCheck(shape,[],[],{version:1,reference:'Macchina X',limits:{maxWidth:100}},false,{outline:exact});
 assert.equal(report.maxima.maxWidth.value,b.width);assert.equal(report.issues[0].key,'maxWidth');assert.equal(report.issues[0].direction,'max');
 const old=G.productionProfile({version:1,reference:'Legacy',limits:{edge:20}});assert.equal(old.limits.maxWidth,null);assert.equal(old.limits.edge,20);assert.equal(G.productionCheck(shape,[],[],old,false,{outline:exact}).issueCount,0);
 for(const limits of [{maxHeight:0},{maxWidth:30001},{maxSlotLength:-1},{maxDiameter:'12'},{diameter:20,maxDiameter:19}])assert.throws(()=>G.productionProfile({version:1,reference:'Test',limits}),/Limite|Diametro/);
});

test('bilateral workshop tolerances apply worst-case envelopes without changing nominal geometry',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const shape={outline:[[0,0],[300,0],[300,200],[0,200]],voids:[]};
 const holes=[{x:30,y:50,r:5},{x:70,y:50,r:5,type:'slot',length:30,angle:0}];
 const profile={version:1,reference:'Fixture tolleranze',limits:{edge:24,holes:19,maxWidth:300,maxHeight:201,diameter:9,maxDiameter:10,maxSlotLength:30},tolerances:{contour:.5,position:.5,diameter:1,slotLength:2}};
 const before=JSON.stringify([shape,holes,profile]),r=G.productionCheck(shape,holes,[],profile);
 assert.equal(r.maxima.maxWidth.value,301);assert.equal(r.maxima.maxWidth.nominal,300);
 assert.equal(r.maxima.maxHeight.value,201);assert.equal(r.minima.diameter.value,9);assert.equal(r.maxima.maxDiameter.value,11);
 assert.equal(r.maxima.maxSlotLength.value,32);
 assert.equal(r.minima.edge.nominal,25);assert.equal(r.minima.edge.value,23.5);
 assert.equal(r.minima.holes.nominal,20);assert.equal(r.minima.holes.value,16.5);
 assert.deepEqual(new Set(r.failedKeys),new Set(['maxWidth','maxDiameter','maxSlotLength','edge','holes']));
 assert.ok(r.affected.contour);assert.deepEqual(r.affected.holes,[0,1]);assert.equal(JSON.stringify([shape,holes,profile]),before);
 const zero={...profile,tolerances:{contour:0,position:0,diameter:0,slotLength:0}};
 const flat=G.productionCheck(shape,holes,[],zero);assert.equal(flat.issueCount,0);assert.equal(flat.minima.edge.value,25);
 const legacy=G.productionCheck(shape,holes,[],{...profile,tolerances:undefined});
 assert.deepEqual(legacy.minima,flat.minima);assert.deepEqual(legacy.maxima,flat.maxima);
});

test('tolerance-only profiles detect possible contacts and internal cut proximity without configured distances',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const outer=[[0,0],[100,0],[100,100],[0,100]];
 const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 const raw={version:1,reference:'Scostamento bordo',limits:{},tolerances:{contour:1,position:.5,diameter:1,slotLength:0}};
 const hole={x:7,y:40,r:5};
 const r=G.productionCheck({outline:outer,voids:[]},[hole],[],raw);
 assert.equal(r.minima.edge.nominal,2);assert.equal(r.minima.edge.value,0);assert.ok(r.issues.some(i=>i.key==='edge'&&i.toleranceConflict));
 const voidA=box(30,30,10,10),voidB=box(41,30,10,10);
 const cuts=G.productionCheck({outline:outer,voids:[voidA,voidB]},[],[],raw);
 assert.ok(cuts.issues.some(i=>i.key==='cuts'&&i.toleranceConflict));assert.deepEqual(cuts.affected.voids,[0,1]);
 assert.equal(G.productionCheck({outline:outer,voids:[]},[hole]).issueCount,0);
 for(const tolerances of [{contour:-1},{diameter:101},{position:'1'},[],true])assert.throws(()=>G.productionProfile({...raw,tolerances}),/Tolleranz/);
 assert.equal(G.productionProfile({...raw,tolerances:{contour:0}}).tolerances.position,null);
});

test('arc envelope includes contour uncertainty at analytic extrema',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const exact={points:[[0,0],[100,0],[50,20]],bulges:[2,0,0]},shape={outline:G.tessellateProfile(exact.points,exact.bulges,.35),voids:[]};
 const width=G.profileBounds(exact).width;
 const r=G.productionCheck(shape,[],[],{version:1,reference:'Arco',limits:{maxWidth:width+.4},tolerances:{contour:.25}},false,{outline:exact});
 assert.equal(r.maxima.maxWidth.nominal,width);assert.equal(r.maxima.maxWidth.value,width+.5);assert.equal(r.issues[0].key,'maxWidth');
});
