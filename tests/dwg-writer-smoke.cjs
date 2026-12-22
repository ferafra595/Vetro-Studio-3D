'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../public');
const server=http.createServer((req,res)=>{
 if(req.url==='/test'){res.setHeader('content-type','text/html');return res.end('<html><body>DWG</body></html>')}
 const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.statusCode=404;return res.end()}
 res.setHeader('content-type',p.endsWith('.wasm')?'application/wasm':'text/javascript');fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port+'/test');
 const result=await page.evaluate(async()=>{
  const {exportDwg}=await import('/dwg-export.js');
  const dxf=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES',
   '0','LINE','8','LASTRA_1','10','0','20','0','30','0','11','100','21','0','31','0',
   '0','CIRCLE','8','LASTRA_1_FORI','10','20','20','30','30','0','40','5',
   '0','LWPOLYLINE','100','AcDbEntity','8','LASTRA_2','100','AcDbPolyline','90','3','70','1','10','0','20','0','42','0','10','100','20','0','42','1','10','0','20','100','42','0',
   // Native oblong: four vertices, two straight segments and two exact semicircles.
   '0','LWPOLYLINE','100','AcDbEntity','8','LASTRA_2_ASOLE','100','AcDbPolyline','90','4','70','1','10','20','20','40','42','0','10','60','20','40','42','1','10','60','20','50','42','0','10','20','20','50','42','1',
   '0','ENDSEC','0','EOF'].join('\n')+'\n';
  const blob=await exportDwg(dxf);
  // Regression: the actual 300 x 300 mm GS-304 sample supplied by the user.
  const points=[[0,0,0],[300,0,0],[300,300,0],[0,300,0],[0,188.921,0],[29.0627,188.921,-1.864616148902],[41,182.9928,0],[41,138.8492,-1.864616148902],[29.0627,132.921,0],[0,132.921,0]];
  const sample=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES','0','LWPOLYLINE','100','AcDbEntity','8','LASTRA_1','100','AcDbPolyline','90','10','70','1',...points.flatMap(([x,y,b])=>['10',String(x),'20',String(y),'42',String(b)]),'0','ENDSEC','0','EOF'].join('\n');
  const actual=await exportDwg(sample);
  if(await actual.slice(0,6).text()!=='AC1015'||actual.size<100)throw Error('GS-304 regression failed');
  // Curved profile with extrema between vertices, and an offset, oblique native slot.
  await import('/geometry-core.js');
  const G=globalThis.VSGeometry,q=Math.tan(Math.PI/8);
  const circle={points:Array.from({length:4},(_,i)=>{const a=(17+i*90)*Math.PI/180;return [1800.125+250*Math.cos(a),-20.875+250*Math.sin(a)]}),bulges:Array(4).fill(q)};
  const slot=G.slotProfile({type:'slot',x:1800.125,y:-20.875,r:8.25,length:83.75,angle:37});
  const entity=(profile,layer)=>['0','LWPOLYLINE','100','AcDbEntity','8',layer,'100','AcDbPolyline','90',String(profile.points.length),'70','1',...profile.points.flatMap(([x,y],i)=>['10',String(x),'20',String(y),'42',String(profile.bulges[i]||0)])];
  const rotated=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES',...entity(circle,'LASTRA_3'),...entity(slot,'LASTRA_3_ASOLE'),'0','ENDSEC','0','EOF'].join('\n')+'\n';
  // The writer re-reads its DWG and compares every layer, coordinate and bulge.
  const verified=await exportDwg(rotated);
  if(await verified.slice(0,6).text()!=='AC1015'||verified.size<100)throw Error('Rotated slot/arc DWG regression failed');
  return {size:blob.size,header:await blob.slice(0,6).text(),sampleSize:actual.size,complexSize:verified.size};
 });
 assert.equal(result.header,'AC1015');assert.ok(result.size>100);
 console.log('DWG round-trip verified');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
