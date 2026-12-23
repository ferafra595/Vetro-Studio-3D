'use strict';
// Browser regression of management UI with deterministic synthetic API responses.
// No production data, credentials or external services are used.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../public');
const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
const jobs=[{id:'j1',title:'Vetrata cucina',client_name:'Rossi',status:'produzione',due_date:today,gross_cents:10000,paid_cents:0},{id:'j2',title:'Porta studio',client_name:'Bianchi',status:'completata',gross_cents:20000,paid_cents:20000}];
const agenda=[{id:'a1',title:'Montaggio Rossi',kind:'montaggio',job_id:'j1',job_title:'Vetrata cucina',status:'programmato',starts_at:today+'T09:00:00Z',ends_at:today+'T10:00:00Z'},{id:'a2',title:'Evento storico',kind:'appuntamento',status:'completato',starts_at:today+'T08:00:00Z',ends_at:today+'T09:00:00Z'}];
const stock=[{id:'s1',sku:'GL-01',name:'Lastra test',kind:'lastra',on_hand:5,reserved:1,unit_cost_cents:1200,min_qty:1,width_mm:1000,height_mm:2000,thickness_mm:8},{id:'s2',sku:'MAN-01',name:'Maniglia test',kind:'ferramenta',on_hand:0,reserved:0,unit_cost_cents:1000,min_qty:1}];
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end('Not found')}res.setHeader('content-type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':'application/octet-stream');fs.createReadStream(file).pipe(res)});
(async()=>{let browser;try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1')return route.abort();if(!u.pathname.startsWith('/api/'))return route.continue();let data={items:[]};switch(u.pathname){case '/api/me':data={role:'tenant',staffRole:'titolare',email:'test@example.invalid',tenantName:'Test',capabilities:{enterprise:true}};break;case '/api/tenant/preferences':data={data:{}};break;case '/api/business/jobs':data={items:jobs};break;case '/api/business/agenda':data={items:agenda};break;case '/api/business/stock':data={items:stock};break;case '/api/business/analytics':data={from:today,to:today,net:0,incoming:0,outgoing:0,cashFlow:0,direct:0,purchases:0,receivable:0,overdue:0,payable:0,supplierOverdue:0,active:1,lateJobs:[],stockValue:0,accepted:0,quotes:0,doneOps:0,operations:0,blockedOps:0,obsoleteOps:0,months:[],jobStates:{},upcoming:[],lowStock:[],jobs:[],clients:[]};break;}return route.fulfill({json:data})});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.getByText('Controllo aziendale',{exact:true}).waitFor();
 await page.evaluate(()=>navigate('jobs'));await page.locator('#bj_search').waitFor();
 await page.locator('#bj_search').fill('Rossi');assert.match(await page.locator('#bj_results').innerText(),/Vetrata cucina/);assert.doesNotMatch(await page.locator('#bj_results').innerText(),/Porta studio/);
 await page.locator('#bj_search').fill('');await page.locator('.bj-filter[data-filter="closed"]').click();assert.match(await page.locator('#bj_results').innerText(),/Porta studio/);
 await page.evaluate(()=>navigate('agenda'));await page.locator('#ba_results').waitFor();assert.match(await page.locator('#ba_results').innerText(),/Montaggio Rossi/);assert.doesNotMatch(await page.locator('#ba_results').innerText(),/Evento storico/);
 await page.getByRole('button',{name:'Storico',exact:true}).click();assert.match(await page.locator('#ba_results').innerText(),/Evento storico/);
 await page.getByRole('button',{name:'Nuovo evento',exact:true}).click();assert.equal(await page.locator('#ba_job option').count(),2);await page.evaluate(()=>closeModal());
 await page.evaluate(()=>navigate('stock'));await page.locator('#iv_search').waitFor();await page.locator('#iv_search').fill('MAN-01');assert.match(await page.locator('#iv_result_count').innerText(),/1 di 2/);await page.getByRole('button',{name:'Azzera filtri'}).click();assert.match(await page.locator('#iv_result_count').innerText(),/2 di 2/);
 await page.locator('.iv-more-actions summary').click();assert.equal(await page.locator('.iv-more-actions').getAttribute('open'),'');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal page overflow at '+viewport.width);
 assert.deepEqual(errors,[]);console.log('PASS management UI '+viewport.width+'px');
 // Production archive and package flow with actual browser file generation.
 const panel={id:'qa-pane',label:'Lastra preflight',kind:'glass',w:1000,h:1200,d:10,holes:1,cutouts:0,operations:['taglio','foratura','controllo']};
 const prodJob={id:'qa-job',title:'Commessa preflight',client_name:'Test',project_id:'qa-project',project_title:'Progetto preflight',revision:7,status:'produzione',due_date:today,approved:true,panels:[panel],operations:panel.operations.map((operation,i)=>({id:'qa-op-'+i,panel_id:panel.id,panel_label:panel.label,operation,status:'da_fare'})),done:0,total:3,blocked:0,progress:0,delivery:[]};
 const payload={project:{id:'qa-project',title:'Progetto preflight',revision:7,model:{objects:[{id:panel.id,kind:'glass',name:panel.label,w:1000,h:1200,d:10,x:0,y:600,z:0,rx:0,ry:0,rz:0,shape:[[0,0],[1000,0],[1000,1200],[0,1200]],holes:[{x:200,y:300,r:8}]}]}},job:{id:prodJob.id,title:prodJob.title},panels:[panel],approved_at:today};
 const archived=[],{zipFiles}=await import('../production-package.js');let scopedArchive=false,packageCalled=false;
 await page.route('**/api/business/production**',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.pathname==='/api/business/production')return route.fulfill({json:{items:[prodJob],operators:[]}});
  if(u.pathname.endsWith('/technical'))return route.fulfill({json:payload});
  if(u.pathname.endsWith('/archive')&&req.method()==='POST'){
   const format=u.searchParams.get('format'),body=req.postDataBuffer(),text=body.toString();
   assert.equal(u.searchParams.get('revision'),'7');assert.equal(u.searchParams.get('project'),'qa-project');assert.ok(body.length>100);
   if(format==='html'){const marker=text.match(/<!--VetroStudio trace=([^<>]*?)-->/);assert.ok(marker);assert.deepEqual(JSON.parse(decodeURIComponent(marker[1])),{projectId:'qa-project',jobId:'qa-job',revision:7,panels:[{id:'qa-pane',layer:'LASTRA_1'}]})}
   else{assert.equal(format,'dxf');assert.match(text,/VetroStudio revision=7/);assert.match(text,/VetroStudio layer=LASTRA_1 panel_id="qa-pane"/);assert.match(text,/CIRCLE/)}
   const record={id:'qa-file-'+archived.length,filename:'preflight.'+format,format,revision:7,panel_id:null,panel_label:null,size_bytes:body.length,sha256:require('node:crypto').createHash('sha256').update(body).digest('hex'),created_at:today,obsolete:false,body};archived.push(record);
   const {body:ignored,...result}=record;return route.fulfill({status:201,json:result});
  }
  if(u.pathname.endsWith('/package')){
   const body=req.postDataJSON();assert.equal(body.revision,7);assert.equal(body.project_id,'qa-project');assert.deepEqual(body.ids,archived.map(r=>r.id));assert.equal(archived.length,2);packageCalled=true;
   return route.fulfill({contentType:'application/zip',headers:{'content-disposition':'attachment; filename="preflight.zip"'},body:Buffer.from(zipFiles(archived.map(r=>({name:r.filename,data:r.body}))))});
  }
  if(u.pathname.endsWith('/archive')){
   if(u.searchParams.has('panel')){assert.equal(u.searchParams.get('panel'),'qa-pane');assert.equal(u.searchParams.get('revision'),'7');scopedArchive=true}
   return route.fulfill({json:{available:true,items:archived.map(({body,...r})=>r),next:null}});
  }
  return route.fulfill({status:404,json:{error:'Unexpected route'}});
 });
 await page.evaluate(()=>navigate('production'));await page.getByRole('button',{name:'Scheda produzione',exact:true}).click();
 await page.getByRole('button',{name:'Pacchetto produzione ZIP',exact:true}).click();
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Genera ZIP DXF',exact:true}).click();
 const downloaded=await downloadPromise;assert.equal(downloaded.suggestedFilename(),'preflight.zip');assert.ok(packageCalled);assert.equal(archived.length,2);
 await page.evaluate(()=>{modalReturn=null;closeModal();history.replaceState(null,'','/#lastra=qa-job:7:0');navigate('production')});
 await page.getByRole('button',{name:'Documenti della lastra',exact:true}).click();await page.getByRole('heading',{name:'Archivio tecnico',exact:true}).waitFor();assert.ok(scopedArchive);
 await page.getByRole('button',{name:'Torna alla lastra',exact:true}).click();await page.locator('#modal').waitFor({state:'hidden'});
 await page.evaluate(()=>{history.replaceState(null,'','/#lastra=qa-job:6:0');navigate('production')});await page.getByText('Etichetta non disponibile',{exact:true}).waitFor();
 await page.evaluate(()=>{history.replaceState(null,'','/');navigate('production')});
 assert.deepEqual(errors,[]);console.log('PASS production ZIP and QR '+viewport.width+'px');
 // Real CAD DOM, synthetic storage, no remote Three.js dependency for the 2D workflow.
 let saved=null;
 await page.route('**/api/projects**',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(req.method()==='POST'||req.method()==='PATCH'){const body=req.postDataJSON();saved={...body,id:'cad-test',revision:(saved?.revision||0)+1};return route.fulfill({json:{id:saved.id,revision:saved.revision}})}
  return route.fulfill({json:u.pathname.endsWith('/cad-test')?{item:saved}:{items:saved?[saved]:[]}});
 });
 page.on('dialog',d=>d.accept());
 for(const [method,apply,binding,flag] of [['openStairCad','stApply','stairBinding','stairCad'],['openBalustradeCad','bpApply','balustradeBinding','balustradeCad'],['openStorefrontCad','sfApply','storefrontBinding','storefrontCad'],['openShowerCad','shApply','showerBinding','showerCad'],['openDoorCad','dpApply','doorBinding','doorCad']]){
  await page.evaluate(()=>{S.current={id:null,title:'CAD browser test',client_id:'',status:'bozza',model:{...newModel('libero'),objects:[],studio:{category:'libero',template:null,settings:{},initialized:true}},revision:0};navigate('cad')});
  await page.getByRole('button',{name:'Nuovo progetto 2D',exact:true}).waitFor();
  await page.evaluate(method=>VS[method](),method);
  await page.locator('#'+apply).waitFor();
  assert.equal(await page.locator('#'+apply).isEnabled(),true,method+' initial configuration: '+await page.locator('#modal').innerText());
  await page.locator('#'+apply).click();
  await page.locator('#cadRoot').waitFor();
  assert.ok(await page.evaluate(binding=>S.current.model.objects.some(o=>o[binding]),binding));
  assert.match(await page.locator('#cadAssignModel').innerText(),/Parametri/);
  await page.locator('#cadAssignModel').click();
  await page.locator('#'+apply).waitFor();
  assert.equal(await page.locator('#'+apply).isEnabled(),true);
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>saveCurrent());
  assert.ok(saved?.model?.studio?.[flag],method+' persisted settings');
  const before=JSON.stringify(saved.model.objects);
  await page.evaluate(()=>VS.loadCadProject('cad-test'));
  await page.getByRole('button',{name:'Nuovo progetto 2D',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),before,method+' reload geometry');
  console.log('PASS CAD wizard '+method+' '+viewport.width+'px');
 }

 // Actual CAD picker and persistence cycle, including standard and manufacturer entries.
 const libraryItem={id:'library-test',code:'LIB-01',name:'Accessorio originale test',category:'borchia',status:'approved',glass_min:6,glass_max:20,price:18,cut_spec:{holes:[{x:0,y:0,r:7}],cutouts:[]}};
 await page.route('**/api/technical-accessories**',async route=>{
  const u=new URL(route.request().url());return route.fulfill({json:u.pathname.endsWith('/library-test')?{item:libraryItem}:{items:[libraryItem,{...libraryItem,id:'draft-test',status:'draft',code:'LIB-DRAFT'}]}});
 });
 await page.evaluate(()=>{S.current={id:null,title:'Accessory regression',client_id:'',status:'bozza',revision:0,model:{...newModel('libero'),objects:[{id:'p-test',kind:'glass',name:'Lastra test',w:1000,h:1200,d:10,x:0,y:600,z:0,rx:0,ry:0,rz:0,shape:[[0,0],[1000,0],[1000,1200],[0,1200]],holes:[]}],studio:{category:'libero',template:null,settings:{},initialized:true}}};navigate('cad');VS.openCad('p-test')});
 await page.locator('#cadRoot').waitFor();
 const productionTemplate={id:'profile-1',name:'Officina test',material:'clear',thickness:10,profile:{version:1,reference:'Scheda tecnica test',limits:{diameter:8,edge:16,maxWidth:1000,maxHeight:1201},tolerances:{contour:.4,position:.2}}};
 await page.route('**/api/production-profiles**',route=>route.fulfill({json:{items:[productionTemplate,{...productionTemplate,id:'incompatible',thickness:8}]}}));
 await page.evaluate(()=>{window.VSCAD2D.close();return VS.reviewDelivery('workshop','p-test')});
 await page.getByRole('button',{name:'Configura limiti',exact:true}).click();
 await page.locator('#vsProductionLibrary option[value="profile-1"]').waitFor({state:'attached'});
 assert.equal(await page.locator('#vsProductionLibrary option').count(),2);
 await page.locator('#vsProductionLibrary').selectOption('profile-1');
 assert.equal(await page.locator('#vsProductionForm [name=reference]').inputValue(),'Scheda tecnica test');
 assert.equal(await page.locator('#vsProductionForm [name=edge]').inputValue(),'16');
 assert.equal(await page.locator('#vsProductionForm [name=maxWidth]').inputValue(),'1000');
 assert.equal(await page.locator('#vsProductionForm [name=tol_contour]').inputValue(),'0.4');
 assert.equal(await page.locator('#vsProductionForm [name=tol_diameter]').inputValue(),'');
 await page.getByRole('button',{name:'Salva limiti',exact:true}).click();
 const savedProduction=await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='p-test').productionProfile);
 assert.equal(savedProduction.library.id,'profile-1');assert.equal(savedProduction.scope.thickness,10);assert.equal(savedProduction.limits.edge,16);assert.equal(savedProduction.limits.maxWidth,1000);assert.equal(savedProduction.tolerances.contour,.4);
 await page.getByText('Ingombro X del contorno · Larghezza massima lastra (X): 1000.800 mm, massimo 1000 mm (nominale 1000.000 mm)',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Scarica scheda',exact:true}).isEnabled(),false);
 await page.getByRole('button',{name:'Configura limiti',exact:true}).click();
 await page.locator('#vsProductionClear').click();
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='p-test').productionProfile),undefined);
 await page.evaluate(()=>{S.current.model.objects.push({id:'orphan-regression',kind:'accessory',name:'Collegamento test',attachTo:'missing-panel',technicalSpec:{holes:[],cutouts:[]}});return VS.reviewDelivery('workshop','p-test')});
 await page.getByText('Assemblaggio: Collegamento test · Collegamento a elemento mancante',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Scarica scheda',exact:true}).isEnabled(),false);
 await page.evaluate(()=>{S.current.model.objects=S.current.model.objects.filter(o=>o.id!=='orphan-regression');closeModal();VS.openCad('p-test')});
 await page.locator('#cadRoot').waitFor();
 await page.locator('#cadAccessory').click();await page.locator('#pickHoleSpacing').waitFor();
 await page.locator('#pickHoleSpacing').fill('240');await page.locator('#pickHoleDiameter').fill('14');
 await page.locator('#pickGripWidth').fill('24');await page.locator('#pickGripDepth').fill('55');await page.locator('#pickGripVariant').selectOption('square');await page.locator('#pickMetalFinish').selectOption('black');
 assert.ok(await page.locator('#pickApply').isEnabled(),await page.locator('#pickNotchHint').innerText());
 await page.locator('#pickApply').click();await page.locator('#cadRoot').waitFor();
 const handle=await page.evaluate(()=>S.current.model.objects.find(o=>o.technicalId==='standard:handle'));
 // The optional production layer flags both mounted holes and preserves geometry.
 await page.evaluate(()=>{S.current.model.objects.find(o=>o.id==='p-test').productionProfile={version:1,reference:'Synthetic browser test',limits:{diameter:15},scope:{thickness:10,material:'clear'}}});
 const beforeOverlay=await page.evaluate(()=>JSON.stringify(S.current.model.objects));
 await page.locator('#cadLayerProduction').check();
 assert.match(await page.locator('#cadProductionSummary').innerText(),/2 anomalie/);
 assert.equal(await page.locator('#cadCanvas g[aria-label="Anomalie produzione"] polygon').count(),2);
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),beforeOverlay);
 await page.locator('#cadLayerProduction').uncheck();
 assert.equal(await page.locator('#cadCanvas g[aria-label="Anomalie produzione"]').count(),0);
 await page.evaluate(()=>{delete S.current.model.objects.find(o=>o.id==='p-test').productionProfile});
 assert.equal(handle.technicalSpec.holes[0].r,7);assert.equal(handle.h,270);assert.equal(handle.hardware.variant,'square');assert.equal(handle.d,55);assert.equal(handle.metalFinish,'black');
 await page.evaluate(id=>{window.VSCAD2D.close();VS.openCad('p-test',id)},handle.id);
 await page.locator('#cadEditFitting').click();await page.locator('#pickHoleSpacing').waitFor();
 assert.equal(await page.locator('#pickHoleSpacing').inputValue(),'240');assert.equal(await page.locator('#pickGripVariant').inputValue(),'square');
 await page.locator('#pickHoleSpacing').fill('20');await page.locator('#pickHoleDiameter').fill('20');assert.equal(await page.locator('#pickApply').isEnabled(),false);
 await page.locator('#pickHoleSpacing').fill('300');await page.locator('#pickHoleDiameter').fill('14');await page.locator('#pickApply').click();await page.locator('#cadRoot').waitFor();
 assert.equal(await page.evaluate(id=>S.current.model.objects.find(o=>o.id===id).h,handle.id),330);
 await page.locator('#cadAccessory').click();await page.locator('#pickTech').selectOption('standard:hinge');await page.locator('#pickCutDepth').fill('40');await page.locator('#pickCutHeight').fill('60');await page.locator('#pickPlateThickness').fill('7');await page.locator('#pickApply').click();await page.locator('#cadRoot').waitFor();
 assert.ok(await page.evaluate(()=>VSCADBridge.selected().derivedTechnicalOutline));
 // Width and height edits use the same transaction in the CAD and Studio.
 const beforeResize=await page.evaluate(()=>structuredClone(S.current.model.objects));
 await page.locator('#cadWidth').evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});
 await page.locator('#cadWidth').fill('1400');await page.locator('#cadWidth').press('Tab');
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='p-test').w===1400);
 const resized=await page.evaluate(()=>S.current.model.objects.find(o=>o.technicalId==='standard:handle'));
 assert.equal(resized.localX,beforeResize.find(o=>o.id===resized.id).localX);
 assert.deepEqual(resized.technicalSpec,beforeResize.find(o=>o.id===resized.id).technicalSpec);
 const beforeInvalid=await page.evaluate(()=>JSON.stringify(S.current.model.objects));
 assert.equal(await page.evaluate(()=>VS.edit('p-test','h',100)),false);
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),beforeInvalid);
 await page.evaluate(()=>{window.VSCAD2D.close();VS.edit('p-test','ry',90);VS.openCad('p-test')});
 await page.locator('#cadRoot').waitFor();
 const rotated=await page.evaluate(()=>S.current.model.objects.find(o=>o.technicalId==='standard:handle'));
 assert.equal(rotated.ry,90);assert.equal(rotated.localX,resized.localX);assert.deepEqual(rotated.technicalSpec,resized.technicalSpec);
 console.log('PASS CAD shared resize, rejected transaction and rigid pose '+viewport.width+'px');
 // The project history must restore the whole assembly, not merely its selected panel.
 const history=await page.evaluate(()=>{
  window.VSCAD2D.close();
  const original=JSON.stringify(S.current.model.objects);
  VS.select('p-test');
  VS.duplicate();
  const duplicated=JSON.stringify(S.current.model.objects);
  const copies=S.current.model.objects.filter(o=>o.kind==='glass'&&o.id!=='p-test');
  const copy=copies[0];
  const parts=S.current.model.objects.filter(o=>o.attachTo===copy?.id);
  VS.undo();const undo=JSON.stringify(S.current.model.objects)===original;
  VS.redo();const redo=JSON.stringify(S.current.model.objects)===duplicated;
  VS.undo();
  VS.openCad('p-test');
  return {count:copies.length,parts:parts.length,undo,redo};
 });
 assert.equal(history.count,1);assert.equal(history.parts,2);assert.ok(history.undo&&history.redo);
 console.log('PASS CAD assembly duplication and project undo/redo '+viewport.width+'px');

 await page.evaluate(()=>saveCurrent());const savedObjects=JSON.stringify(saved.model.objects);
 await page.evaluate(()=>{window.VSCAD2D.close();return VS.loadCadProject('cad-test')});
 await page.getByRole('button',{name:'Nuovo progetto 2D',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),savedObjects);
 await page.evaluate(id=>VS.openCad('p-test',id),handle.id);await page.locator('#cadRemoveFitting').click();await page.locator('#cadRoot').waitFor();
 assert.equal(await page.evaluate(()=>VSCADBridge.selected().holes.length),0);
 assert.ok(await page.evaluate(()=>VSCADBridge.selected().derivedTechnicalOutline));
 console.log('PASS standard accessory create/edit/validate/save/reopen/remove '+viewport.width+'px');
 // Connect a single technical hinge to two panes through the actual CAD controls.
 await page.evaluate(()=>{
  VSCAD2D.close();
  const pane=(id,x)=>({id,kind:'glass',name:id,w:1000,h:1200,d:10,x,y:600,z:0,rx:0,ry:0,rz:0,holes:[]});
  const hinge={id:'shared-hinge',kind:'accessory',name:'Cerniera test',accessoryType:'cerniera',technicalUnitPrice:65,attachTo:'a',mountEdge:'right',localX:1000,localY:400,x:1000,y:400,z:5,w:70,h:65,d:35,technicalSpec:{holes:[{x:-60,y:0,r:6}],cutouts:[[[-30,-20],[0,-20],[0,20],[-30,20]]],edgeNotch:true}};
  S.current={id:null,title:'Shared fitting regression',client_id:'',status:'bozza',revision:0,model:{...newModel('libero'),objects:[pane('a',500),pane('b',1504),hinge],studio:{category:'libero',template:null,settings:{},initialized:true}}};
  navigate('cad');VS.openCad('a','shared-hinge');
 });
 await page.locator('#cadSharedFitting').click();
 await page.locator('#vsSharedForm [name=gap]').fill('4');
 await page.locator('#vsSharedForm [name=confirmed]').check();
 await page.locator('#vsSharedForm button[type=submit]').click();
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='shared-hinge').sharedMount?.panelId==='b');
 assert.equal(await page.locator('#cadRoot').count(),1);
 // Explicit rigid group movement: UI, retained second-side drilling, and one undo.
 await page.evaluate(()=>{VSCAD2D.close();VS.openAssembly('a')});
 await page.getByText('Movimento gruppo collegato',{exact:true}).waitFor();
 assert.equal(await page.locator('#vsAssemblyForm [name=rx]').getAttribute('readonly'),'');
 const pathCheck=page.locator('#vsAssemblyForm [name=checkPath]');
 assert.equal(await pathCheck.isChecked(),true);
 await page.locator('#vsAssemblyForm [name=z]').fill('1000');
 await page.evaluate(()=>S.current.model.objects.push({id:'sweep-wall-ui',kind:'wall',name:'Parete sul percorso',x:500,y:600,z:500,w:800,h:1500,d:1,ry:0}));
 await page.locator('#vsAssemblyCheck').click();
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Percorso potenzialmente bloccato/);
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Parete sul percorso/);
 assert.match(await page.locator('#vsAssemblyDetail').innerText(),/sottovolumi conservativi/);
 await page.locator('#vsPlacementCanvas').waitFor();
 const snapshot=await page.evaluate(()=>JSON.stringify(S.current.model.objects));
 const pixels=await page.locator('#vsPlacementCanvas').evaluate(c=>c.toDataURL());
 await page.locator('#vsPlacementStart').click();
 assert.equal(await page.locator('#vsPlacementPercent').innerText(),'0.0%');
 await page.locator('#vsPlacementEnd').click();
 assert.equal(await page.locator('#vsPlacementPercent').innerText(),'100.0%');
 assert.match(await page.locator('#vsPlacementStatus').innerText(),/può interferire/);
 await page.locator('#vsPlacementView').selectOption('top');
 assert.notEqual(await page.locator('#vsPlacementCanvas').evaluate(c=>c.toDataURL()),pixels);
 await page.locator('#vsPlacementSlider').fill('250');
 assert.equal(await page.locator('#vsPlacementPercent').innerText(),'25.0%');
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),snapshot);
 assert.ok(await page.locator('#vsPlacementCanvas').evaluate(c=>c.getBoundingClientRect().right<=innerWidth+2));
 await page.locator('#vsPlacementLimit').click();
 assert.match(await page.locator('#vsPlacementStatus').innerText(),/può interferire/);
 await page.getByRole('button',{name:'Sposta intero gruppo',exact:true}).click();
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='a').z),0);
 await page.locator('#vsAssemblyFindRoute').click();
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Percorso alternativo verificato/);
 await page.locator('#vsPlacementEnd').click();
 assert.match(await page.locator('#vsPlacementStatus').innerText(),/percorso alternativo verificato/);
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),snapshot);
 await page.locator('#vsAssemblyDirect').click();
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Percorso potenzialmente bloccato/);
 await page.locator('#vsAssemblyFindRoute').click();
 await page.getByRole('button',{name:'Sposta intero gruppo',exact:true}).click();
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='a').z===1000);
 await page.evaluate(()=>{VS.undo();VS.openAssembly('a')});
 await page.locator('#vsAssemblyForm [name=z]').fill('1000');
 await page.locator('#vsAssemblyCheck').click();
 await pathCheck.uncheck();
 assert.equal(await page.locator('#vsPlacementCanvas').count(),0);
 await page.locator('#vsAssemblyCheck').click();
 assert.equal(await page.locator('#vsPlacementCanvas').count(),1);
 assert.equal(await page.locator('#vsPlacementSlider').count(),0);
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Nessuna interferenza rilevata nella posizione finale/);
 await page.locator('#vsAssemblyForm [name=z]').fill('490');
 await page.locator('#vsAssemblyForm [name=clearanceMm]').fill('6');
 await page.locator('#vsAssemblyCheck').click();
 assert.match(await page.locator('#vsAssemblyError').innerText(),/Distanza minima insufficiente/);
 assert.match(await page.locator('#vsAssemblyNearest').innerText(),/4.50 mm/);
 assert.match(await page.locator('#vsAssemblyClearanceStatus').innerText(),/6 mm/);
 const reportDownload=page.waitForEvent('download');
 await page.locator('#vsAssemblyReportHtml').click();
 const reportFile=await reportDownload;
 assert.match(reportFile.suggestedFilename(),/^controllo-geometrico-.*\.html$/);
 const reportHtml=fs.readFileSync(await reportFile.path(),'utf8');
 assert.match(reportHtml,/Rapporto verifica geometrica/);assert.match(reportHtml,/Distanza insufficiente/);assert.match(reportHtml,/Parete sul percorso/);assert.match(reportHtml,/4.5 mm/);
 const csvDownload=page.waitForEvent('download');
 await page.locator('#vsAssemblyReportCsv').click();
 const csvFile=await csvDownload;
 assert.match(csvFile.suggestedFilename(),/\.csv$/);
 assert.match(fs.readFileSync(await csvFile.path(),'utf8'),/Distanza insufficiente/);
 await page.getByRole('button',{name:'Sposta intero gruppo',exact:true}).click();
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='a').z),0);
 await page.locator('#vsAssemblyForm [name=clearanceMm]').fill('0');
 assert.equal(await page.locator('#vsAssemblyReportHtml').count(),0);
 await page.locator('#vsAssemblyForm [name=z]').fill('1000');
 await pathCheck.check();
 await page.evaluate(()=>{S.current.model.objects=S.current.model.objects.filter(o=>o.id!=='sweep-wall-ui')});
 await page.locator('#vsAssemblyForm [name=x]').fill('650.125');
 await page.locator('#vsAssemblyForm [name=y]').fill('700');
 await page.locator('#vsAssemblyForm [name=z]').fill('100');
 await page.locator('#vsAssemblyForm [name=ry]').fill('37.5');
 await page.evaluate(()=>S.current.model.objects.push({id:'placement-wall',kind:'wall',name:'Parete controllo',x:650.125,y:700,z:100,w:80,h:1500,d:80,ry:0}));
 await page.locator('#vsAssemblyCheck').click();
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Parete controllo/);
 await page.getByRole('button',{name:'Sposta intero gruppo',exact:true}).click();
 assert.match(await page.locator('#vsAssemblyError').innerText(),/Interferenza/);
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='a').ry),0);
 await page.evaluate(()=>{S.current.model.objects=S.current.model.objects.filter(o=>o.id!=='placement-wall')});
 await page.locator('#vsAssemblyCheck').click();
 assert.match(await page.locator('#vsAssemblyCollision').innerText(),/Nessuna interferenza rilevata/);
 await page.getByRole('button',{name:'Sposta intero gruppo',exact:true}).click();
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='a').ry===37.5);
 const moved=await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='b'));
 assert.equal(moved.ry,37.5);assert.equal(moved.y,700);assert.ok(Math.abs(Math.hypot(moved.x-650.125,moved.z-100)-1004)<.0001);
 await page.evaluate(()=>{VS.undo();navigate('cad');VS.openCad('b','shared-hinge')});
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='b').x),1504);

 assert.equal(await page.evaluate(()=>VSCADBridge.selected().holes[0].x),60);
 assert.equal(await page.locator('#cadEditFitting').isDisabled(),true);
 await page.locator('#cadDuplicateShared').click();
 await page.waitForFunction(()=>S.current.model.objects.length===6);
 await page.evaluate(()=>{VSCAD2D.close();VS.undo();VS.openCad('b','shared-hinge')});
 assert.equal(await page.evaluate(()=>S.current.model.objects.length),3);
 await page.locator('#cadSharedFitting').click();
 await page.waitForFunction(()=>!S.current.model.objects.find(o=>o.id==='shared-hinge').sharedMount);
 assert.equal(await page.evaluate(()=>VSCADBridge.selected().holes.length),0);
 console.log('PASS shared hinge UI, duplication and unlink '+viewport.width+'px');
 // Angled setup with a distinct approved machining sheet for the second glass.
 await page.route('**/api/technical-accessories**',async route=>{
  const sheet={id:'hinge-side-b',code:'HINGE-B',name:'Schema lato B',category:'cerniera',status:'approved',glass_min:10,glass_max:14,cut_spec:JSON.stringify({holes:[{x:82,y:10,r:8}],cutouts:[[[0,-15],[22,-15],[22,15],[0,15]]],edgeNotch:true})};
  return route.fulfill({json:{items:[sheet]}});
 });
 await page.evaluate(()=>{
  VSCAD2D.close();
  const b=S.current.model.objects.find(o=>o.id==='b');
  Object.assign(b,{x:1010,z:-500,ry:90,d:12});
  VS.openCad('a','shared-hinge');
 });
 await page.locator('#cadSharedFitting').click();
 await page.locator('#vsSharedForm [name=angle]').selectOption('90');
 await page.locator('#vsSharedForm [name=edge]').selectOption('left');
 await page.locator('#vsSharedForm [name=gap]').fill('10');
 await page.locator('#vsSharedForm [name=sheet] option[value=hinge-side-b]').waitFor({state:'attached'});
 await page.locator('#vsSharedForm [name=sheet]').selectOption('hinge-side-b');
 await page.locator('#vsSharedForm [name=offsetY]').fill('25');
 await page.locator('#vsSharedForm [name=confirmed]').check();
 await page.locator('#vsSharedForm button[type=submit]').click();
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='shared-hinge').sharedMount?.config?.angle===90);
 await page.evaluate(()=>{VSCAD2D.close();VS.openCad('b','shared-hinge')});
 const side=await page.evaluate(()=>VSCADBridge.selected());
 assert.equal(side.holes[0].x,82);assert.equal(side.holes[0].y,435);assert.equal(side.holes[0].r,8);
 await page.locator('#cadSharedSwing').click();
 assert.match(await page.locator('#vsSharedSwingForm').innerText(),/maniglie e accessori 3D/);
 assert.match(await page.locator('#vsSharedSwingForm').innerText(),/GLB calibrato sono controllate per componente/);
 assert.match(await page.locator('#vsSharedSwingForm').innerText(),/mesh chiuse compatibili/);
 assert.match(await page.locator('#vsSharedSwingForm').innerText(),/margine di simulazione è indicativo, non una tolleranza produttiva/);
 assert.match(await page.locator('#vsSharedSwingForm').innerText(),/contatti interni non revisionati non sono verificati/);
 await page.locator('#vsSharedSwingForm [name=axisX]').fill('-5');
 await page.locator('#vsSharedSwingForm [name=axisZ]').fill('8');
 await page.locator('#vsSharedSwingForm [name=clearanceMm]').fill('1.5');
 await page.locator('#vsSharedSwingForm [name=maxAngle]').fill('90');
 await page.locator('#vsSharedSwingForm [name=confirmed]').check();
 await page.locator('#vsSharedSwingForm button[type=submit]').click();
 await page.waitForFunction(()=>S.current.model.objects.find(o=>o.id==='shared-hinge').sharedMotion?.leaf==='B');
 assert.equal(await page.evaluate(()=>S.current.model.objects.find(o=>o.id==='shared-hinge').sharedMotion.clearanceMm),1.5);
 assert.equal(await page.evaluate(()=>VSCADBridge.selected().holes[0].x),82);

 await page.evaluate(()=>saveCurrent());
 const angledSaved=JSON.stringify(saved.model.objects);
 await page.evaluate(()=>{VSCAD2D.close();return VS.loadCadProject('cad-test')});
 await page.getByRole('button',{name:'Nuovo progetto 2D',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),angledSaved);
 console.log('PASS angular and asymmetric hinge + shared swing configuration UI/save/reopen '+viewport.width+'px');
 // Real property-panel controls for two independent shared-hinge leaves; rendering is
 // covered separately with Three.js, because this browser test blocks external CDNs.
 await page.evaluate(()=>{
  const pane=(id,x)=>({id,kind:'glass',name:id,w:1000,h:1200,d:10,x,y:600,z:0,rx:0,ry:0,rz:0,holes:[]});
  const hinge=(id,owner,x)=>({id,kind:'accessory',name:'Cerniera '+id,accessoryType:'cerniera',technicalUnitPrice:65,attachTo:owner,mountEdge:'right',localX:1000,localY:400,x,y:400,z:5,w:70,h:65,d:35,technicalSpec:{holes:[{x:-60,y:0,r:6}],cutouts:[[[-30,-20],[0,-20],[0,20],[-30,20]]],edgeNotch:true}});
  S.current={id:null,title:'Group swing test',client_id:'',status:'bozza',revision:0,model:{...newModel('libero'),objects:[pane('a',500),pane('b',1504),pane('c',-504),hinge('h1','a',1000),hinge('h2','c',-4)],studio:{category:'libero',template:null,settings:{},initialized:true}}};
  for(const [id,target] of [['h1','b'],['h2','a']]){const r=VSCADBridge.linkSharedFitting(id,target,4,true);if(!r.ok)throw Error(r.error)}
  const props=document.createElement('div');props.id='vsProps';document.getElementById('page').append(props);
  VS.select('b');
 });
 for(const [id,axis,direction,angle] of [['b','-2','1','90'],['c','2','-1','80']]){
  await page.evaluate(id=>VS.select(id),id);
  await page.getByRole('button',{name:'Configura anta condivisa',exact:true}).click();
  await page.locator('#vsSharedSwingForm [name=axisX]').fill(axis);
  await page.locator('#vsSharedSwingForm [name=axisZ]').fill('-5');
  await page.locator('#vsSharedSwingForm [name=direction]').selectOption(direction);
  await page.locator('#vsSharedSwingForm [name=maxAngle]').fill(angle);
  await page.locator('#vsSharedSwingForm [name=confirmed]').check();
  await page.locator('#vsSharedSwingForm button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#modal').classList.contains('hidden'));
 }
 const groupClosed=await page.evaluate(()=>JSON.stringify(S.current.model.objects));
 await page.getByRole('button',{name:'Simula tutte le ante (2)',exact:true}).click();
 await page.getByRole('button',{name:'Chiudi tutte le ante',exact:true}).waitFor();
 assert.match(await page.locator('#vsProps').innerText(),/100% della corsa prevista/);
 await page.getByRole('button',{name:'Chiudi tutte le ante',exact:true}).click();
 await page.getByRole('button',{name:'Simula tutte le ante (2)',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),groupClosed);
 console.log('PASS simultaneous shared swing controls '+viewport.width+'px');
 // Create a closed-pose interference without WebGL. The 3D helper itself is
 // verified separately with Three.js; the real property panel must persist
 // the diagnosis even when opening is blocked and no animation starts.
 await page.getByRole('button',{name:'Configura simulazione anta',exact:true}).click();
 await page.locator('#vsSharedSwingForm [name=confirmed]').check();
 await page.locator('#vsSharedSwingForm button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#modal').classList.contains('hidden'));
 await page.evaluate(()=>{
  const b=S.current.model.objects.find(o=>o.id==='b');
  S.current.model.objects.push({...b,id:'obstacle',name:'Lastra ostacolo',w:40,h:80,d:40,holes:[]});
  VS.select('b');
 });
 const blockedClosed=await page.evaluate(()=>JSON.stringify(S.current.model.objects));
 // Both schematic mating hinges must be part of the preview: no WebGL
 // is available to measure the unrelated stationary hardware in this test.
 await page.getByRole('button',{name:'Simula tutte le ante (2)',exact:true}).click();
 assert.match(await page.locator('#vsProps').innerText(),/Possibile interferenza/,await page.locator('#toast').innerText());
 assert.match(await page.locator('#vsProps').innerText(),/Lastra ostacolo/);
 assert.match(await page.locator('#vsProps').innerText(),/posizione chiusa/);
 assert.equal(await page.evaluate(()=>JSON.stringify(S.current.model.objects)),blockedClosed);
 await page.getByRole('button',{name:'Nascondi',exact:true}).click();
 assert.equal(await page.getByText('Possibile interferenza',{exact:true}).count(),0);
 console.log('PASS blocked interference diagnosis and dismiss '+viewport.width+'px');




 assert.deepEqual(errors,[]);await page.close();
 }
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}})().catch(e=>{console.error(e);process.exitCode=1});
