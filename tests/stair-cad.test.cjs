'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('parametric staircase glazing uses actual reference slope and custom split',async()=>{
 await import('../public/geometry-core.js');const G=globalThis.VSGeometry;
 const code=fs.readFileSync('public/studio.js','utf8'),start=code.indexOf('function runStairs('),end=code.indexOf('function buildShower(',start);
 assert.ok(start>=0&&end>start);
 let seq=0;const mm=n=>Math.round(n*10)/10,N=(v,d=0)=>Number.isFinite(+v)?+v:d;
 const VEC=(x,z)=>({x,z}),shift=(p,d,a)=>VEC(p.x+d.x*a,p.z+d.z*a);
 const push=(a,kind,name,x,y,z,w,h,d,ext={})=>{const o={id:'p'+(++seq),kind,name,x:mm(x),y:mm(y),z:mm(z),w:mm(w),h:mm(h),d:mm(d),rx:0,ry:0,rz:0,...ext};a.push(o);return o};
 const run=vm.runInNewContext(code.slice(start,end)+';runStairs',{window:{VSGeometry:G},N,mm,VEC,shift,push,Math});
 const cfg={steps:12,rise:175,tread:285,width:1050,railHeight:1050,thickness:12,layout:'straight',fix:'borchie',placement:'wall',side:'auto',maxPanel:1050};
 const guards=[];run(cfg,g=>guards.push(g));
 const g=guards.find(v=>v.name==='Rampa 1');assert.equal(g.span,3420);assert.equal(g.slope,175/285);assert.equal(g.defaultCount,4);
 const spec=(width,bolts)=>({width,height:1200,bolts,diameter:18,drop:64,inset:350});
 const custom={...cfg,cadGuards:{[g.key]:{gap:10,panels:[spec(1000,2),spec(1400,3),spec(990,2)]}}};
 const objects=run(custom),panels=objects.filter(o=>o.stairBinding);
 assert.equal(panels.length,3);assert.deepEqual(Array.from(panels,p=>p.w),[1000,1400,990]);
 assert.equal(objects.filter(o=>o.stairBolt).length,7);
 for(const p of panels){
  assert.ok(G.validate(p.shape,p.holes).ok);
  assert.equal(p.holes.length,objects.filter(o=>o.stairBolt&&o.attachTo===p.id).length);
  assert.ok(p.holes.every(h=>objects.some(o=>o.id===h.stairBoltId&&o.attachTo===p.id)));
  const top=p.shape.slice(-2);assert.ok(Math.abs((top[0][1]-top[1][1])/p.w-g.slope)<1e-8);
  assert.ok(Math.abs(p.stairBinding.slope-g.slope)<1e-8);
 }
 assert.throws(()=>run({...custom,cadGuards:{[g.key]:{gap:10,panels:[spec(1000,0),spec(1000,0)]}}}),/larghezze/);
 const reverse=[];run({...cfg,placement:'free',side:'left'},v=>reverse.push(v));assert.ok(reverse.some(v=>v.slope<0));
 const profileGuards=[];run({...cfg,fix:'profilo'},v=>profileGuards.push(v));const pg=profileGuards[0];
 const profile=run({...cfg,fix:'profilo',cadGuards:{[pg.key]:{gap:10,panels:[spec((pg.span-20)/2,0),spec((pg.span-20)/2,0)]}}});
 assert.equal(profile.filter(p=>p.stairBinding).length,2);
});
