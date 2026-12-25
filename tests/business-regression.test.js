import test from 'node:test';
import assert from 'node:assert/strict';
import {allowed} from '../staff.js';
import {planPolicy,planAllows,subscriptionReadOnly} from '../entitlements.js';
import {metrics} from '../analytics.js';
import {buildInvoice} from '../fatturapa.js';
test('employee permissions deny sensitive endpoints',()=>{
 for(const r of ['commerciale','tecnico','produzione','magazzino','amministrazione']){
  assert.equal(allowed(r,'/api/business/staff','POST'),false);
  assert.equal(allowed(r,'/api/export','GET'),false);
  assert.equal(allowed(r,'/api/tenant/preferences','PATCH'),false);
  assert.equal(allowed(r,'/api/me','GET'),true);
 }
 assert.equal(allowed('produzione','/api/business/operations/abc','PATCH'),true);
 assert.equal(allowed('produzione','/api/business/documents','GET'),false);
 assert.equal(allowed('titolare','/api/export','GET'),true);
});
test('subscription expiration and downgrade',()=>{
 const p=planPolicy('professional'),e=planPolicy('enterprise');
 for(const route of ['stock/moves','documents','staff','costs']){
  assert.equal(planAllows(p,'/api/business/'+route,'POST'),false);
  assert.equal(planAllows(e,'/api/business/'+route,'POST'),true);
  assert.equal(planAllows(p,'/api/business/'+route,'GET'),true);
 }
 assert.equal(planAllows(p,'/api/projects','POST'),true);
 assert.equal(subscriptionReadOnly('active','2026-12-07','2026-12-07'),false);
 assert.equal(subscriptionReadOnly('active','2026-12-06','2026-12-07'),true);
 assert.equal(subscriptionReadOnly('paused',null,'2026-12-07'),true);
});
test('financial reporting separates period flows, credits and lifetime contribution',()=>{
 const data={documents:[{kind:'fattura',status:'registrato',issued_on:'2026-12-01',net_cents:10000,gross_cents:12200,paid_cents:5000,credited_cents:1220},{kind:'nota_credito',status:'registrato',issued_on:'2026-12-02',net_cents:1000,gross_cents:1220},{kind:'fattura',status:'bozza',issued_on:'2026-12-01',net_cents:99999}],receipts:[{kind:'fattura',paid_on:'2026-12-03',amount_cents:5000}],bills:[{issued_on:'2026-12-01',net_cents:2000,vat_cents:440,paid_cents:1000}],payments:[{paid_on:'2026-12-04',amount_cents:1000}],jobs:[{id:'a',client_id:'b',status:'produzione',net_cents:10000,cost_cents:3000}],costs:[{incurred_on:'2026-12-05',amount_cents:3000}],operations:[],agenda:[],stock:[],projects:[]};
 const m=metrics(data,'2026-12-01','2026-12-07','2026-12-07');
 assert.equal(m.net,9000);assert.equal(m.receivable,5980);assert.equal(m.payable,1440);assert.equal(m.cashFlow,4000);assert.equal(m.jobs[0].margin,7000);
});
test('ordinary invoice XML escapes text and rejects mismatched VAT',()=>{
 const seller={name:'Vetreria Test',vat:'12345678903',street:'Via Roma 1',zip:'88100',city:'Catanzaro',province:'CZ',country:'IT',regime:'RF01'};
 const buyer={...seller,name:'Cliente & Figli',sdi:'0000000'};
 const document={kind:'fattura',status:'registrato',net_cents:10000,vat_cents:2200,gross_cents:12200,issued_on:'2026-12-07',description:'Vetro & posa'};
 const input={document,seller,buyer,number:'2026/1',progressive:'00001',rate:22};
 assert.match(buildInvoice(input),/Cliente &amp; Figli/);
 assert.match(buildInvoice(input),/<ImportoTotaleDocumento>122\.00<\/ImportoTotaleDocumento>/);
 assert.throws(()=>buildInvoice({...input,rate:10}));
});

import {dealSummary} from '../crm.js';
test('CRM weighted forecast excludes won and lost opportunities',()=>{const d=dealSummary([{stage:'richiesta',estimated_cents:10000,probability:20},{stage:'trattativa',estimated_cents:20000,probability:50},{stage:'vinta',estimated_cents:50000,probability:100},{stage:'persa',estimated_cents:100000,probability:0}]);assert.deepEqual(d,{open:2,value:30000,weighted:12000,won:1,lost:1});});
test('CRM roles deny production and allow commercial staff',()=>{assert.equal(allowed('commerciale','/api/business/crm/deals','POST'),true);assert.equal(allowed('produzione','/api/business/crm/deals','GET'),false);assert.equal(allowed('magazzino','/api/business/crm/clients/x','GET'),false);});

test('basic commercial lifecycle is enabled on Professional',()=>{const p=planPolicy('professional');assert.equal(planAllows(p,'/api/business/offers','POST'),true);assert.equal(planAllows(p,'/api/business/jobs','POST'),true);assert.equal(planAllows(p,'/api/business/jobs/x','PATCH'),true);assert.equal(planAllows(p,'/api/business/operations','POST'),false)});

import {inspectBackup,technicalKey} from '../backup.js';
test('backup inspection rejects malformed, empty and cross-tenant payloads',()=>{
 const base={format:'vetrostudio-data',version:2,tenantId:'ta'};
 for(const data of [null,[],{},true,'invalid',{clients:[{id:'a',tenant_id:'tb'}]},{users:[]}])assert.throws(()=>inspectBackup({...base,data},'ta'));
 assert.throws(()=>inspectBackup({...base,data:{clients:[]}},'tb'));
 const good=inspectBackup({...base,data:{clients:[{id:'a',tenant_id:'ta'}],projects:[{id:'p',tenant_id:'ta',client_id:'a'}]}},'ta');
 assert.equal(good.valid,true);assert.ok(good.missingTables.includes('vs_stock'));
 const orphan=inspectBackup({...base,data:{clients:[],projects:[{id:'p',tenant_id:'ta',client_id:'a'}]}},'ta');
 assert.equal(orphan.valid,false);assert.equal(orphan.issues[0].target,'clients');
 assert.equal(technicalKey('ta','a','dwg'),'technical/ta/a/dwg');
 assert.throws(()=>technicalKey('ta','../tb','dwg'));
 assert.throws(()=>technicalKey('ta','a','exe'));
});

test('production profile permissions and plan restrictions',()=>{
 const path='/api/production-profiles';
 assert.equal(allowed('tecnico',path,'GET'),true);
 assert.equal(allowed('tecnico',path,'POST'),false);
 assert.equal(allowed('tecnico',path+'/id','DELETE'),false);
 assert.equal(allowed('produzione',path,'GET'),false);
 assert.equal(allowed('titolare',path,'POST'),true);
 assert.equal(planAllows(planPolicy('professional'),path,'GET'),true);
 assert.equal(planAllows(planPolicy('professional'),path,'POST'),false);
 assert.equal(planAllows(planPolicy('enterprise'),path,'POST'),true);
});

test('production archive permissions preserve tenant and staff boundaries',()=>{
 const path='/api/business/production/job-1/archive';
 for(const role of ['titolare','commerciale','tecnico','produzione']){assert.equal(allowed(role,path,'GET'),true);assert.equal(allowed(role,path,'POST'),true);assert.equal(allowed(role,path+'/file-1','GET'),true)}
 for(const role of ['magazzino','amministrazione']){assert.equal(allowed(role,path,'GET'),false);assert.equal(allowed(role,path,'POST'),false);assert.equal(allowed(role,path+'/file-1','GET'),false)}
 assert.equal(allowed('produzione',path+'/file-1','DELETE'),false);
});

test('ZIP creation is restricted to production roles while historical backup belongs to owner',()=>{
 const path='/api/business/production/job-1/';
 for(const role of ['commerciale','tecnico','produzione']){assert.equal(allowed(role,path+'package','POST'),true);assert.equal(allowed(role,path+'archive-backup','GET'),false)}
 for(const role of ['magazzino','amministrazione'])assert.equal(allowed(role,path+'package','POST'),false);
 assert.equal(allowed('titolare',path+'archive-backup','GET'),true);
 assert.equal(planAllows(planPolicy('professional'),path+'archive-backup','GET'),true);
});

import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
test('production counters and cards refresh together after approval and operation updates',async()=>{
 const nodes={bp_stats:{innerHTML:''},bp_results:{innerHTML:''},bp_0_taglio:{checked:true}};
 const job={id:'qa',title:'QA',client_name:'QA',project_title:'CAD',revision:3,project_id:'p',status:'produzione',panels:[{id:'p1'}],approved:false,done:0,total:0,progress:0,operations:[]};
 const data={items:[job,{...job,id:'material',material_only:true}],operators:[]};
 const ctx=createContext({$:id=>nodes[id],stat:(label,n)=>label+':'+n+';',esc:String,S:{me:{staffRole:'titolare'}},planFeature:k=>planPolicy('enterprise')[k],commercialFeature:()=>true,confirm:()=>true,toast:()=>{},api:async(path,method,payload)=>{
  if(path.endsWith('/approve')){Object.assign(job,{approved:true,total:1,operations:[{status:'da_fare'}]});return {}}
  if(path.endsWith('/operations')){Object.assign(job,{done:1,progress:100,operations:[{status:'completata'}]});return {}}
  return data;
 }});
 runInContext(readFileSync(new URL('../public/business.js',import.meta.url),'utf8')+'\nfunction bpOpen(){}',ctx);
 runInContext("bpRefreshData(dataForTest);BP.key='qa'",Object.assign(ctx,{dataForTest:data}));
 assert.match(nodes.bp_stats.innerHTML,/Verifica tecnica:1;/);
 assert.match(nodes.bp_results.innerHTML,/1 commesse visualizzate/);
 await runInContext('bpConfirm()',ctx);
 assert.match(nodes.bp_stats.innerHTML,/Verifica tecnica:0;Da produrre:1;/);
 assert.match(nodes.bp_results.innerHTML,/Da produrre/);
 await runInContext("bpUpdate(['op'],'completata')",ctx);
 assert.match(nodes.bp_stats.innerHTML,/Da produrre:0;In lavorazione:0;Lavorazioni completate:1;/);
 assert.match(nodes.bp_results.innerHTML,/100%/);
 assert.equal(runInContext('BP.items.length',ctx),1);
});

test('XML UI blocks incomplete fiscal data before irreversible archive confirmation and rechecks on submit',async()=>{
 const doc={item:{snapshot:'{}',gross_cents:10980,net_cents:9000,vat_cents:1980}};
 const check={ready:false,error:'Partita IVA emittente non valida',number:'1/2026',progressive:'QA001',client_id:'qa',archived:null};
 let html='',confirmations=0,posts=0,downloads=0,notices=[];
 const ctx=createContext({F:{returnTo:null},fRun:fn=>fn(),bApi:async(path,method)=>{
  if(path.endsWith('/fiscal-check'))return check;
  if(path.endsWith('/xml')&&method==='POST'){posts++;return {filename:'qa.xml',xml:'<xml/>'}}
  return doc;
 },esc:String,fNumber:()=> 'QA',bMoney:String,parsed:JSON.parse,bButton:(label,action)=>'<button onclick="'+action+'">'+label+'</button>',bField:()=>'',bLabel:()=>'',fAction:(fn,key)=>fn+"('"+key+"')",openModal:x=>{html=x},toast:x=>notices.push(x),confirm:()=>{confirmations++;return true},download:()=>{downloads++},fOpen:async()=>{},formVal:id=>({fe_number:'1/2026',fe_progressive:'QA001',fe_rate:'22'})[id]});
 runInContext(readFileSync(new URL('../public/fatturapa.js',import.meta.url),'utf8'),ctx);
 await runInContext("feOpen('qa')",ctx);
 assert.match(html,/<button class="btn" disabled>Genera e scarica XML<\/button>/);
 assert.match(html,/Ripeti controlli/);
 assert.doesNotMatch(html,/Scarica XML già archiviato/);
 await runInContext("feDownload('qa')",ctx);
 assert.equal(confirmations,0);assert.equal(posts,0);assert.equal(notices.at(-1),check.error);
 check.ready=true;check.error=null;
 await runInContext("feOpen('qa')",ctx);assert.doesNotMatch(html,/disabled>Genera e scarica XML/);
 await runInContext("feDownload('qa')",ctx);
 assert.equal(confirmations,1);assert.equal(posts,1);assert.equal(downloads,1);
});

test('warehouse quick movements refresh all global KPIs and filtered rows from server stock',async()=>{
 const nodes={iv_stats:{innerHTML:''},iStockTable:{innerHTML:''},iv_result_count:{textContent:''},iq_feedback:{textContent:''}};
 let qa={id:'qa',sku:'QA',name:'QA TEST',kind:'lastra',on_hand:5,reserved:0,unit_cost_cents:3000,min_qty:2};
 const other={id:'other',sku:'OTHER',name:'Other',kind:'ferramenta',on_hand:2,reserved:1,unit_cost_cents:2000,min_qty:0};
 let posts=0,confirmations=0,qty=2,notices=[];
 const ctx=createContext({$:id=>nodes[id],stat:(label,n)=>label+':'+n+';',bMoney:String,esc:String,location:{hash:''},crypto:{randomUUID:()=> 'req'},formVal:id=>id==='iq_qty'?String(qty):'QA simulated move',confirm:()=>{confirmations++;return true},toast:x=>notices.push(x),openModal:()=>{},bField:()=>'',bButton:()=>'',bApi:async(path,method,payload)=>{
  if(path==='stock')return {items:[qa,other]};
  if(path==='stock/article/qa')return {item:qa};
  if(method==='POST'){posts++;if(payload.quantity>qa.on_hand-qa.reserved)throw Error('Quantità insufficiente');qa={...qa,on_hand:qa.on_hand-payload.quantity};return {}}
  return {item:qa};
 }});
 runInContext(readFileSync(new URL('../public/inventory.js',import.meta.url),'utf8'),ctx);
 const html=await runInContext('iStock()',ctx);
 assert.match(html,/id="iv_stats">Articoli registrati:2;Valore a costo standard:19000;Articoli esauriti:0;Pezzi riservati:1;/);
 runInContext("IV.search='QA';iStockRefreshTable()",ctx);
 await runInContext("iQuickOpen('qa','scarico')",ctx);
 await runInContext('iQuickSave()',ctx);
 assert.equal(qa.on_hand,3);assert.equal(posts,1);
 assert.match(nodes.iv_stats.innerHTML,/Articoli registrati:2;Valore a costo standard:13000;Articoli esauriti:0;Pezzi riservati:1;/);
 assert.match(nodes.iStockTable.innerHTML,/data-label="Giacenza">3</);
 assert.doesNotMatch(nodes.iStockTable.innerHTML,/OTHER/);
 assert.equal(nodes.iv_result_count.textContent,'1 di 2 articoli');
 qty=4;await runInContext('iQuickSave()',ctx);
 assert.equal(qa.on_hand,3);assert.equal(confirmations,2);assert.equal(notices.at(-1),'Quantità insufficiente');
 assert.match(nodes.iv_stats.innerHTML,/Valore a costo standard:13000;/);
 qty=3;await runInContext('iQuickSave()',ctx);
 assert.equal(qa.on_hand,0);
 assert.match(nodes.iv_stats.innerHTML,/Valore a costo standard:4000;Articoli esauriti:1;Pezzi riservati:1;/);
});

test('purchase reception UI displays progress and only submits explicitly chosen residual quantities',async()=>{
 const order={id:'qa',reference:'QA purchase',status:'ordinato'};
 const lines=[{id:'a',stock_name:'Lastra A',qty:5,received_qty:2,unit_cost_cents:3000},{id:'b',stock_name:'Lastra B',qty:1,received_qty:1,unit_cost_cents:3000}];
 let html='',value='0',posts=[],confirms=0,notices=[],ref=0;
 const ctx=createContext({crypto:{randomUUID:()=> 'req-'+(++ref)},esc:String,bMoney:String,bTable:(head,rows)=>head.join('|')+'\n'+rows.map(row=>row.join('|')).join('\n'),bButton:(l,a)=>'<button onclick="'+a+'">'+l+'</button>',openModal:x=>{html=x},toast:x=>notices.push(x),fmtDate:String,formVal:()=>value,navigate:()=>{},confirm:()=>{confirms++;return true},bApi:async(path,method,payload)=>{
  if(method==='POST'){posts.push(payload);for(const l of payload.lines)lines.find(v=>v.id===l.line_id).received_qty+=l.qty;if(lines.every(l=>l.qty===l.received_qty))order.status='ricevuto';return {}}
  return {item:order,lines,receipts:[]}
 }});
 runInContext(readFileSync(new URL('../public/inventory.js',import.meta.url),'utf8'),ctx);
 await runInContext("iPurchase('qa')",ctx);
 assert.match(html,/Ricezione parziale · 3 \/ 6 pezzi ricevuti/);assert.match(html,/max="3"/);assert.doesNotMatch(html,/Annulla ordine/);
 await runInContext('iReceive(false)',ctx);assert.equal(posts.length,0);assert.equal(confirms,0);
 value='4';await runInContext('iReceive(false)',ctx);assert.equal(posts.length,0);
 value='1';await runInContext('iReceive(false)',ctx);assert.equal(posts.length,1);assert.equal(posts[0].lines.length,1);assert.equal(posts[0].lines[0].qty,1);assert.equal(posts[0].lines[0].line_id,'a');
 assert.match(html,/4 \/ 6 pezzi ricevuti/);
 await runInContext('iReceive(true)',ctx);assert.equal(posts.length,2);assert.equal(posts[1].lines[0].qty,2);
 assert.notEqual(posts[0].request_id,posts[1].request_id);assert.match(html,/ricevuto · 6 \/ 6/);assert.doesNotMatch(html,/Registra ricezione parziale/);
});

test('cut form limits eligible jobs and refuses invalid geometry or blank cost before server write',async()=>{
 const nodes={ic_confirm:{checked:true},ic_preview:{innerHTML:'',textContent:''},ic_submit:{disabled:true}};
 const stock={id:'s',sku:'P',name:'QA',width_mm:1000,height_mm:2000,thickness_mm:8,unit_cost_cents:10000};
 const reservations=[{job_id:'j',job_title:'Active',qty:1,status:'produzione'},{job_id:'old',job_title:'Closed',qty:2,status:'completata'},{job_id:'empty',job_title:'Empty',qty:0,status:'produzione'}];
 let fields={ic_job:'j',ic_cost:'100',ic_sku_0:'R1',ic_location_0:'QA',ic_w_0:'400',ic_h_0:'1000',ic_x_0:'0',ic_y_0:'0'},posts=[],messages=[];
 const ctx=createContext({$:id=>nodes[id],esc:String,bMoney:String,formVal:k=>fields[k]??'',crypto:{randomUUID:()=> 'req'},toast:m=>messages.push(m),bApi:async(path,method,payload)=>{
 if(method==='POST'){posts.push(payload);return {ok:true}}
 if(path==='stock')return {items:[stock]};
 return {item:stock,reservations};
 }});
 runInContext(readFileSync(new URL('../public/inventory.js',import.meta.url),'utf8')+'\nfunction iCutRender(){}\nfunction iArticleRender(){}',ctx);
 await runInContext("iArticleRemnant('s')",ctx);
 assert.equal(runInContext('IC.jobs.length',ctx),1);assert.equal(runInContext('IC.job',ctx),'j');
 runInContext('iCutPreview()',ctx);assert.equal(nodes.ic_submit.disabled,false);
 assert.match(nodes.ic_preview.innerHTML,/Valore recuperato: <b>2000<\/b> · Costo commessa: <b>8000/);
 fields.ic_cost='';runInContext('iCutPreview()',ctx);assert.equal(nodes.ic_submit.disabled,true);
 await runInContext('iSaveRemnant()',ctx);assert.equal(posts.length,0);
 fields.ic_cost='100';fields.ic_x_0='';await runInContext('iSaveRemnant()',ctx);assert.equal(posts.length,0);
 fields.ic_x_0='0';fields.ic_job='old';await runInContext('iSaveRemnant()',ctx);assert.equal(posts.length,0);
 fields.ic_job='j';await runInContext('iSaveRemnant()',ctx);assert.equal(posts.length,1);assert.equal(posts[0].remnants[0].width_mm,400);
});
