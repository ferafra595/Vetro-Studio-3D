/* Browser smoke test for the vendored DWG/STEP WebAssembly modules.
   Tests loading, not the precision of a customer's manufacturing geometry. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const publicRoot=path.resolve(__dirname,'../public');
const types={'.wasm':'application/wasm','.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8'};
const server=http.createServer((req,res)=>{
 if(req.url==='/__smoke'){res.setHeader('content-type','text/html');return res.end('<!doctype html><html><head><meta charset="utf-8"></head><body>CAD WASM Smoke</body></html>')}
 const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const file=path.resolve(publicRoot,'.'+pathname);
 if(!file.startsWith(publicRoot+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end('Not found')}
 res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/__smoke');
  const dwg=await page.evaluate(async()=>{
    const mod=await import('/vendor/libredwg/dist/libredwg-web.js');
    if(typeof mod.LibreDwg?.create!=='function')throw Error('LibreDWG wrapper not exported');
    const db=await mod.LibreDwg.create(new URL('/vendor/libredwg/wasm',location.href).href);
    if(typeof db.dwg_read_data!=='function')throw Error('LibreDWG read API unavailable');
    return true;
  });
  assert.equal(dwg,true);
  await page.addScriptTag({url:'/vendor/occt/occt-import-js.js'});
  const step=await page.evaluate(async()=>{
    if(typeof window.occtimportjs!=='function')throw Error('OCCT factory missing');
    const kernel=await window.occtimportjs({locateFile:name=>'/vendor/occt/'+name});
    return typeof kernel.ReadStepFile==='function';
  });
  assert.equal(step,true);
  await page.addScriptTag({url:'/cad-browser-import.js'});
  const materials=await page.evaluate(()=>{
   const triangle={attributes:{position:{array:[0,0,0,20,0,0,0,30,0]}},index:{array:[0,1,2]},color:[.2,.3,.4]};
   const names=['GS-304-P1','DIN 7991','tesnenie','plast insert','unknown'];
   const result=window.VSCADBrowser.blobGlb(names.map(name=>({...triangle,name})));
   const view=new DataView(result.bytes.buffer,result.bytes.byteOffset,result.bytes.byteLength);
   const length=view.getUint32(12,true);
   const json=JSON.parse(new TextDecoder().decode(result.bytes.slice(20,20+length)));
   return {count:result.components,names:json.nodes.map(n=>n.name),roles:json.materials.map(m=>m.extras.vsMaterialRole),metals:json.materials.map(m=>m.pbrMetallicRoughness.metallicFactor),colors:json.materials.map(m=>m.pbrMetallicRoughness.baseColorFactor),bounds:json.accessors.filter(a=>a.type==='VEC3').map(a=>a.max)};
  });
  assert.equal(materials.count,5);
  assert.deepEqual(materials.names,['GS-304-P1','DIN 7991','tesnenie','plast insert','unknown']);
  assert.deepEqual(materials.roles,['metal','fastener','gasket','polymer','unknown']);
  assert.deepEqual(materials.metals,[.91,.91,0,0,.6]);
  assert.ok(materials.colors.every(c=>c.join(',')==='0.2,0.3,0.4,1'));
  assert.ok(materials.bounds.every(b=>b.join(',')==='20,30,0'));
  console.log('PASS STEP material roles preserve source colors, component names and geometry');
  await page.addScriptTag({url:'/shared-hinge-calibration.js'});
  await page.addScriptTag({url:'/technical-preview.js'});
  const patch=await page.evaluate(()=>{
   const triangle={name:'Plate',attributes:{position:{array:[0,0,0,20,0,0,0,30,0]}},index:{array:[0,1,2]},color:[.2,.3,.4]};
   const before=window.VSCADBrowser.blobGlb([triangle]).bytes;
   const source=before.buffer.slice(before.byteOffset,before.byteOffset+before.byteLength);
   const parse=b=>{const n=new DataView(b).getUint32(12,true);return {json:JSON.parse(new TextDecoder().decode(b.slice(20,20+n))),tail:Array.from(new Uint8Array(b,20+n))}};
   const original=parse(source);
   const after=window.VSTechPreview.patchGlb(source,{enabled:true,values:[10,20,30,90,0,-45],plane:'center'},[{name:'Plate',finish:'rubber'}]);
   const edited=parse(after.buffer);
   const reset=parse(window.VSTechPreview.patchGlb(after.buffer,{enabled:false,values:[],plane:'front'},[]).buffer);
   let invalid=false;try{window.VSTechPreview.patchGlb(source,{enabled:true,values:[0,0,0,361,0,0],plane:'center'},[])}catch{invalid=true}
   return {calibration:edited.json.asset.extras.vsMountCalibration,reset:!reset.json.asset.extras.vsMountCalibration,binary:JSON.stringify(original.tail)===JSON.stringify(edited.tail),nodes:JSON.stringify(original.json.nodes)===JSON.stringify(edited.json.nodes),accessors:JSON.stringify(original.json.accessors)===JSON.stringify(edited.json.accessors),metal:edited.json.materials[edited.json.meshes[0].primitives[0].material].pbrMetallicRoughness.metallicFactor,invalid};
  });
  assert.deepEqual(patch.calibration,{version:1,anchor:[10,20,30],rotation:[90,0,-45],plane:'center'});
  assert.equal(patch.metal,0);
  assert.ok(patch.reset&&patch.binary&&patch.nodes&&patch.accessors&&patch.invalid);
  console.log('PASS GLB mounting and finishes preserve binary geometry, nodes and accessor dimensions');


  await page.addScriptTag({url:'/vendor/polygon-clipping/polygon-clipping.umd.min.js'});
  await page.addScriptTag({url:'/technical-glass-boolean.js'});
  const notch=await page.evaluate(()=>{
    const r=window.VSGlassCut.difference([[0,0],[100,0],[100,100],[0,100]],[[[-10,20],[20,20],[20,40],[-10,40]]]);
    return {area:r.removedArea,voids:r.voids.length,edge:r.edgeNotch};
  });
  assert.ok(Math.abs(notch.area-400)<1e-6);
  assert.equal(notch.voids,0);
  assert.equal(notch.edge,true);
  assert.deepEqual(errors,[]);
  console.log('PASS: browser loaded LibreDWG and OCCT WASM successfully on same origin');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
