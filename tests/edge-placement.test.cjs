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
