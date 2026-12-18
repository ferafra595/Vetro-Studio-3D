/* Isolated technical library viewer: never edits project geometry or machining. */
(()=>{
'use strict';
let active=null, generation=0;
const finishes={original:null,satin:{color:0xb8bec3,metalness:.92,roughness:.34},chrome:{color:0xe1e4e6,metalness:1,roughness:.12},black:{color:0x202326,metalness:.65,roughness:.46},rubber:{color:0x283238,metalness:0,roughness:.88},plastic:{color:0x333639,metalness:0,roughness:.65}};
function patchGlb(bytes,calibration,changes=[],shared=undefined){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<28)throw Error('GLB non valido');
 const header=new DataView(bytes);if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==bytes.byteLength||header.getUint32(16,true)!==0x4e4f534a||header.getUint32(12,true)>bytes.byteLength-20)throw Error('Intestazione GLB non valida');
 if(calibration.enabled&&!['front','center','back'].includes(calibration.plane))throw Error('Piano di montaggio non valido');
 if(calibration.enabled&&calibration.values.length!==6)throw Error('Calibrazione incompleta');
   const dv=new DataView(bytes),length=dv.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+length)));
   const values=calibration.values;
   if(calibration.enabled&&(!values.every(Number.isFinite)||values.slice(0,3).some(v=>Math.abs(v)>100000)||values.slice(3).some(v=>Math.abs(v)>360)))throw Error('Coordinate o rotazioni di calibrazione non valide');
   doc.asset.extras={...doc.asset.extras};
   if(calibration.enabled)doc.asset.extras.vsMountCalibration={version:1,anchor:values.slice(0,3),rotation:values.slice(3),plane:calibration.plane};else delete doc.asset.extras.vsMountCalibration;
   if(shared===null)delete doc.asset.extras.vsSharedHingeCalibration;
   else if(shared!==undefined)doc.asset.extras.vsSharedHingeCalibration=window.VSSharedHinge.validate(shared);
   const nodes=doc.nodes||[],byName=new Map();
   for(const {name,finish} of changes){const f=finishes[finish];if(!f)continue;const match=nodes.filter(n=>n.name===name&&Number.isInteger(n.mesh));if(match.length!==1)throw Error('Componente non identificabile in modo univoco: '+name);const index=match[0].mesh;if(byName.has(index)||nodes.filter(n=>n.mesh===index).length!==1)throw Error('Mesh condivisa: finitura individuale non supportata');byName.set(index,f)}
   for(const [index,f] of byName)for(const primitive of doc.meshes[index].primitives){const old=doc.materials?.[primitive.material]||{};doc.materials=doc.materials||[];const color={r:((f.color>>16)&255)/255,g:((f.color>>8)&255)/255,b:(f.color&255)/255};const pbr={...old.pbrMetallicRoughness,baseColorFactor:[color.r,color.g,color.b,old.pbrMetallicRoughness?.baseColorFactor?.[3]??1],metallicFactor:f.metalness,roughnessFactor:f.roughness};primitive.material=doc.materials.push({...old,pbrMetallicRoughness:pbr,extras:{...old.extras,vsManualFinish:true}})-1}
   const encoded=new TextEncoder().encode(JSON.stringify(doc)),padded=(encoded.length+3)&~3,tail=new Uint8Array(bytes,20+length),out=new Uint8Array(20+padded+tail.length),v=new DataView(out.buffer);out.set(new Uint8Array(bytes,0,20));v.setUint32(8,out.length,true);v.setUint32(12,padded,true);out.fill(32,20,20+padded);out.set(encoded,20);out.set(tail,20+padded);
   return out;
}
function close(){
 generation++;const a=active;active=null;if(!a)return;
 cancelAnimationFrame(a.frame);a.observer.disconnect();a.renderer.dispose();
 a.scene.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material])m?.dispose()});
 a.environment?.dispose();a.renderer.forceContextLoss();
}
function apply(a){
 for(const [i,mesh] of a.meshes.entries()){
  const f=finishes[a.selects[i].value];
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  for(const [j,m] of materials.entries()){
   const original=a.originals[i][j];m.color.copy(original.color);m.metalness=original.metalness;m.roughness=original.roughness;
   if(f){m.color.setHex(f.color);m.metalness=f.metalness;m.roughness=f.roughness}m.needsUpdate=true;
  }
 }
}
async function open(id,host,category){
 close();const token=generation;
 const T=window.THREE;
 if(!T?.GLTFLoader){host.textContent='Motore 3D non disponibile.';return}
 host.textContent='Caricamento modello originale…';
 try{
  const response=await fetch('/api/technical-accessories/'+encodeURIComponent(id)+'/files/glb',{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw Error('GLB non disponibile (HTTP '+response.status+')');
  const bytes=await response.arrayBuffer();
  const gltf=await new Promise((ok,no)=>new T.GLTFLoader().parse(bytes,'',ok,no));
  const header=new DataView(bytes),jsonLength=header.getUint32(12,true),sourceDoc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+jsonLength)));
  const prior=sourceDoc.asset?.extras?.vsMountCalibration,priorShared=sourceDoc.asset?.extras?.vsSharedHingeCalibration;

  if(token!==generation||!host.isConnected)return;
  host.innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px"><div><canvas style="width:100%;height:330px;display:block;touch-action:none;border-radius:10px"></canvas><p class="small">Trascina per ruotare · rotella per zoom</p></div><div><strong>Finitura per componente</strong><div data-parts style="max-height:300px;overflow:auto"></div><button class="btn primary" data-save>Salva finiture e montaggio</button><p class="small" data-status role="status">Solo rappresentazione visiva. Le quote restano invariate.</p></div></div>';
  const canvas=host.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;
  const scene=new T.Scene();scene.background=new T.Color(0xe4e9ec);
  const pmrem=new T.PMREMGenerator(renderer),lightScene=new T.Scene();lightScene.background=new T.Color(0x90979d);
  for(const [x,y,z,w,h] of [[-5,3,2,4,8],[5,2,-3,3,7],[0,6,0,9,4]]){
   const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);lightScene.add(m)
  }
  const environment=pmrem.fromScene(lightScene,.04);scene.environment=environment.texture;pmrem.dispose();lightScene.traverse(n=>{n.geometry?.dispose();n.material?.dispose()});
  scene.add(new T.HemisphereLight(0xffffff,0x69737e,.8));
  const sun=new T.DirectionalLight(0xffffff,2);sun.position.set(3,5,4);scene.add(sun);
  const root=gltf.scene;scene.add(root);
  const box=new T.Box3().setFromObject(root),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),radius=Math.max(size.x,size.y,size.z,1);
  const camera=new T.PerspectiveCamera(38,1,Math.max(.001,radius/1000),radius*100);
  let az=.7,el=.35,distance=radius*2.7;
  const meshes=[],originals=[],selects=[],partRows=[];
  root.traverse(n=>{
   if(!n.isMesh)return;n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone();
   meshes.push(n);originals.push((Array.isArray(n.material)?n.material:[n.material]).map(m=>({color:m.color.clone(),metalness:m.metalness,roughness:m.roughness})));
   const row=document.createElement('label');row.style.cssText='display:block;margin:8px 0';row.textContent=n.name||'Componente '+meshes.length;
   const select=document.createElement('select');select.className='field';
   for(const [value,label] of Object.entries({original:'Come importato',satin:'Acciaio satinato',chrome:'Cromato',black:'Metallo nero',rubber:'Gomma',plastic:'Plastica'})){const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.append(opt)}
   select.onchange=()=>{if(active)apply(active)};row.append(select);host.querySelector('[data-parts]').append(row);selects.push(select);partRows.push(row);
  });

  const calibration=document.createElement('div');
  calibration.style.cssText='margin-top:14px;border-top:1px solid #ccd5da;padding-top:12px';
  calibration.innerHTML='<strong>Calibrazione montaggio</strong><p class="small">Origine nel sistema di coordinate del GLB (mm), riferita al punto quotato dei tagli. X verso interno vetro, Y verso alto, Z verso fronte. Rotazioni XYZ in gradi.</p><label><input type="checkbox" data-enable> Usa calibrazione manuale</label><div data-fields style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px"></div><label class="small">Piano di riferimento<select class="field" data-plane><option value="front">Faccia anteriore</option><option value="center">Centro spessore</option><option value="back">Faccia posteriore</option></select></label><p class="small">Il mirino indica l’origine selezionata. Le rotazioni sono applicate nel montaggio, non ai tagli. Verifica fisicamente il montaggio.</p>';
  host.querySelector('[data-save]').before(calibration);
  const enable=calibration.querySelector('[data-enable]'),plane=calibration.querySelector('[data-plane]');
  enable.checked=prior?.version===1;plane.value=['front','center','back'].includes(prior?.plane)?prior.plane:'front';
  const fields=[];
  for(const [i,label] of ['Origine X','Origine Y','Origine Z','Rotazione X','Rotazione Y','Rotazione Z'].entries()){
   const row=document.createElement('label');row.className='small';row.textContent=label;
   const input=document.createElement('input');input.type='number';input.step=i<3?'0.1':'1';input.className='field';
   input.value=String(i<3?(prior?.anchor?.[i]??center.getComponent(i)):(prior?.rotation?.[i-3]??0));row.append(input);calibration.querySelector('[data-fields]').append(row);fields.push(input);
  }
  const axes=new T.AxesHelper(radius*.38);scene.add(axes);
  const marker=()=>{const v=fields.map(f=>f.valueAsNumber);axes.visible=enable.checked&&v.every(Number.isFinite);if(axes.visible){axes.position.set(...v.slice(0,3));axes.rotation.set(...v.slice(3).map(n=>-T.MathUtils.degToRad(n)))}};
  fields.forEach(f=>f.oninput=marker);enable.onchange=marker;marker();
  let readShared=()=>undefined,pickSharedPoint=null;
  if(window.VSSharedHinge&&(category==='cerniera'||priorShared)){
   const section=document.createElement('details');section.style.cssText='margin-top:14px;border-top:1px solid #ccd5da;padding:12px 0';
   section.innerHTML='<summary><strong>Calibrazione cerniera condivisa vetro-vetro</strong></summary><p class="small">Usa le coordinate del GLB originale: datum A e B al punto quotato di ciascuna lavorazione sul piano medio del vetro, due punti del perno verticale, orientamento XYZ del GLB nel sistema della lastra A. Inserisci i dati misurati; non modificano tagli o fori.</p><label><input type="checkbox" data-shared-enabled> Usa GLB condiviso calibrato</label><div data-shared-vectors></div><div data-shared-fields style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px"></div><p class="small">Assegna ogni componente nella lista soprastante a lato A, lato B o perno fisso. Il sistema rifiuta montaggi incompatibili; la calibrazione rimane da verificare fisicamente.</p>';
   host.querySelector('[data-save]').before(section);
   const pickStatus=document.createElement('p');pickStatus.className='small';pickStatus.setAttribute('role','status');section.append(pickStatus);
   const enabled=section.querySelector('[data-shared-enabled]');enabled.checked=priorShared?.version===1;section.open=enabled.checked;
   const vectorFields={},scalarFields={},roleFields=[];
   const input=(parent,label,initial,step='0.1')=>{
    const row=document.createElement('label');row.className='small';row.textContent=label;
    const field=document.createElement('input');field.type='number';field.step=step;field.className='field';field.value=initial??'';row.append(field);parent.append(row);return field;
   };
   for(const [key,label] of [['a','Datum A'],['b','Datum B'],['axisStart','Punto asse 1'],['axisEnd','Punto asse 2'],['rotation','Rotazione XYZ (°)']]){
    const heading=document.createElement('p');heading.className='small';heading.textContent=label;section.querySelector('[data-shared-vectors]').append(heading);
    const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px';section.querySelector('[data-shared-vectors]').append(row);
    vectorFields[key]=['X','Y','Z'].map((axis,i)=>input(row,axis,priorShared?.[key]?.[i]));
    if(key!=='rotation'){
     const pick=document.createElement('button');pick.type='button';pick.className='btn';pick.textContent='Preleva '+label+' dal 3D';
     pick.onclick=()=>{pickStatus.textContent='Seleziona un punto sulla geometria nel riquadro 3D; correggi le quote se il datum è interno.';canvas.style.cursor='crosshair';
      pickSharedPoint=point=>{vectorFields[key].forEach((f,i)=>{f.value=point.getComponent(i).toFixed(3);f.dispatchEvent(new Event('input'))});pickStatus.textContent=label+' acquisito: verifica il riferimento numerico.';canvas.style.cursor='';pickSharedPoint=null};
     };section.querySelector('[data-shared-vectors]').append(pick);
    }
   }
   const scalars=section.querySelector('[data-shared-fields]');
   for(const [key,label,initial] of [['scale','Scala (mm per unità GLB)',1],['thicknessA','Spessore A (mm)',''],['thicknessB','Spessore B (mm)',''],['yaw','Rotazione B rispetto ad A (°)','']])scalarFields[key]=input(scalars,label,priorShared?.[key]??initial,key==='scale'?'0.001':'0.1');
   for(const [key,label,initial] of [['edgeA','Bordo A','right'],['edgeB','Bordo B','left']]){
    const row=document.createElement('label');row.className='small';row.textContent=label;
    const select=document.createElement('select');select.className='field';
    for(const [value,name] of [['left','Sinistro'],['right','Destro']])select.add(new Option(name,value));
    select.value=priorShared?.[key]??initial;row.append(select);scalars.append(row);scalarFields[key]=select;
   }
   const markerColors={a:0x168f96,b:0xe37c26,axisStart:0x704bbe,axisEnd:0x704bbe},points={};
   for(const [key,color] of Object.entries(markerColors)){const marker=new T.Mesh(new T.SphereGeometry(radius*.014,12,10),new T.MeshBasicMaterial({color,depthTest:false}));marker.renderOrder=10;scene.add(marker);points[key]=marker}
   const axisLine=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x704bbe,depthTest:false}));axisLine.renderOrder=10;scene.add(axisLine);
   const markerUpdate=()=>{
    for(const [key,node] of Object.entries(points)){const v=vectorFields[key].map(f=>f.valueAsNumber);node.visible=enabled.checked&&v.every(Number.isFinite);if(node.visible)node.position.set(...v)}
    axisLine.visible=points.axisStart.visible&&points.axisEnd.visible;if(axisLine.visible){axisLine.geometry.dispose();axisLine.geometry=new T.BufferGeometry().setFromPoints([points.axisStart.position,points.axisEnd.position])}
   };
   for(const fields of Object.values(vectorFields))for(const field of fields)field.addEventListener('input',markerUpdate);
   const legend=document.createElement('p');legend.className='small';legend.textContent='Riferimenti visivi: A turchese, B arancio, asse viola.';section.append(legend);
   const selectedPart=new T.BoxHelper(root,0xf6a21a);selectedPart.visible=false;scene.add(selectedPart);
   let previousValid=false,previousCalibration=null;try{previousCalibration=window.VSSharedHinge.match(root,priorShared).c;previousValid=true}catch{}
   for(const [i,row] of partRows.entries()){
    const select=document.createElement('select');select.className='field';select.setAttribute('aria-label','Ruolo cerniera componente '+(i+1));
    for(const [value,name] of [['','Assegna componente…'],['A','Lato A'],['B','Lato B'],['pin','Perno / parte fissa']])select.add(new Option(name,value));
    select.value=previousValid?priorShared.parts[i].role:'';row.append(select);roleFields.push(select);
    select.onfocus=()=>{selectedPart.setFromObject(meshes[i]);selectedPart.visible=true};
    select.onblur=()=>{selectedPart.visible=false};
   }
   const contactsBox=document.createElement('div');
   contactsBox.innerHTML='<strong>Contatti interni della ferramenta</strong><p class="small">Dichiara solo le coppie che possono toccarsi durante tutta la corsa (es. perno e boccola). Le coppie dichiarate saranno escluse dal controllo. Gli altri componenti sono confrontati per ingombro, non per superficie esatta.</p><div data-contact-selects style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px"></div><button type="button" class="btn" data-contact-add>Aggiungi contatto previsto</button><div data-contact-list></div><label><input type="checkbox" data-contact-review> Ho verificato la lista dei contatti previsti, anche se vuota.</label><p class="small" role="status" data-contact-status></p>';
   section.append(contactsBox);
   const review=contactsBox.querySelector('[data-contact-review]'),contactStatus=contactsBox.querySelector('[data-contact-status]');
   let contacts=previousCalibration?.collisionReviewed?previousCalibration.contacts.map(pair=>[...pair]):[];
   review.checked=previousCalibration?.collisionReviewed===true;
   const partLabel=i=>(i+1)+' · '+(meshes[i].name||'Componente')+' ('+(roleFields[i].value||'non assegnato')+')';
   const contactSelects=[0,1].map(()=>{
    const select=document.createElement('select');select.className='field';
    contactsBox.querySelector('[data-contact-selects]').append(select);return select;
   });
   let resetMetric=()=>{};
   const resetReview=()=>{resetMetric();review.checked=false;contactStatus.textContent='Configurazione modificata: riconferma i contatti previsti.'};
   const drawContacts=()=>{
    for(const select of contactSelects){const current=select.value;select.replaceChildren(new Option('Seleziona componente…',''));meshes.forEach((_,i)=>select.add(new Option(partLabel(i),String(i))));select.value=current||''}
    const list=contactsBox.querySelector('[data-contact-list]');list.replaceChildren();
    contacts.forEach(([a,b],index)=>{
     const row=document.createElement('div');row.className='small';row.textContent=partLabel(a)+' / '+partLabel(b)+' ';
     const remove=document.createElement('button');remove.type='button';remove.className='btn';remove.textContent='Rimuovi';remove.onclick=()=>{contacts.splice(index,1);resetReview();drawContacts()};row.append(remove);list.append(row);
    });
   };
   contactsBox.querySelector('[data-contact-add]').onclick=()=>{
    if(contactSelects.some(f=>f.value==='')){contactStatus.textContent='Seleziona due componenti.';return}
    const pair=contactSelects.map(f=>Number(f.value)).sort((a,b)=>a-b),[a,b]=pair;
    if(a===b||!roleFields[a].value||!roleFields[b].value||roleFields[a].value===roleFields[b].value){contactStatus.textContent='Seleziona due componenti di ruoli diversi.';return}
    if(contacts.some(p=>p[0]===a&&p[1]===b)){contactStatus.textContent='Contatto già presente.';return}
    contacts.push(pair);resetReview();drawContacts();
   };
   roleFields.forEach(f=>f.addEventListener('change',()=>{contacts=[];resetReview();drawContacts()}));
   for(const fields of Object.values(vectorFields))for(const field of fields)field.addEventListener('input',resetReview);
   for(const field of Object.values(scalarFields))field.addEventListener('input',resetReview);
   review.onchange=()=>{resetMetric();contactStatus.textContent=review.checked?'Contatti dichiarati per la configurazione corrente.':'Contatti interni non verificati.'};
   drawContacts();
   const showRoles=()=>{contactsBox.hidden=!enabled.checked;roleFields.forEach(f=>f.style.display=enabled.checked?'':'none');if(!enabled.checked){pickSharedPoint=null;canvas.style.cursor='';pickStatus.textContent=''}markerUpdate()};enabled.onchange=showRoles;showRoles();
   const readCalibration=()=>{
    const data={version:1,collisionReviewed:review.checked,contacts:review.checked?contacts:[],parts:meshes.map((mesh,i)=>({...window.VSSharedHinge.identity(mesh),role:roleFields[i].value}))};
    for(const [key,fields] of Object.entries(vectorFields))data[key]=fields.map(f=>f.valueAsNumber);
    for(const [key,field] of Object.entries(scalarFields))data[key]=field.tagName==='SELECT'?field.value:field.valueAsNumber;
    return window.VSSharedHinge.match(root,data).c;
   };
   const metricBox=document.createElement('details');metricBox.style.marginTop='12px';
   metricBox.innerHTML='<summary><strong>Verifica metrica documentata</strong></summary><p class="small">Confronta le quote del GLB orientato con misure indipendenti della scheda tecnica o del pezzo. Non è un collaudo funzionale né un’autorizzazione alla produzione. Modificare la calibrazione richiede una nuova conferma.</p><button type="button" class="btn" data-measure>Calcola quote dal GLB</button><div class="small" role="status" data-metric-status></div><div data-reference style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px"></div><label><input type="checkbox" data-metric-confirm> Confermo di aver confrontato le misure indipendenti con il modello corrente (se non selezionato, la verifica non viene salvata).</label>';
   section.append(metricBox);
   const refHost=metricBox.querySelector('[data-reference]'),metricStatus=metricBox.querySelector('[data-metric-status]'),metricConfirm=metricBox.querySelector('[data-metric-confirm]');
   const saved=previousCalibration?.verification,metricFields={},metricLabels={x:'Ingombro X (larghezza)',y:'Ingombro Y (altezza)',z:'Ingombro Z (profondità)',datumDistance:'Distanza datum A–B',axisLength:'Distanza punti asse'};
   function textField(key,label,type='text'){
    const row=document.createElement('label');row.className='small';row.textContent=label;
    const field=document.createElement('input');field.type=type;field.className='field';field.value=saved?.[key]??'';row.append(field);refHost.append(row);metricFields[key]=field;
   }
   const sourceRow=document.createElement('label');sourceRow.className='small';sourceRow.textContent='Provenienza misure';
   const sourceField=document.createElement('select');sourceField.className='field';sourceField.add(new Option('Seleziona…',''));sourceField.add(new Option('Scheda tecnica','scheda'));sourceField.add(new Option('Misura fisica del pezzo','fisica'));sourceField.value=saved?.source??'';sourceRow.append(sourceField);refHost.append(sourceRow);
   textField('product','Produttore e codice articolo');textField('document','Documento/revisione o riferimento prova');textField('reviewer','Operatore');textField('date','Data confronto','date');
   const tolerance=input(refHost,'Tolleranza confronto (mm)',saved?.tolerance??'','0.01');tolerance.min='.01';tolerance.max='5';
   const dimensions={};for(const [key,label] of Object.entries(metricLabels))dimensions[key]=input(refHost,label+' (mm)',saved?.reference?.[key]??'','0.001');
   const api=window.VSSharedHinge;
   const initialReview=api.verify(T,root,priorShared);
   metricConfirm.checked=initialReview.status==='documented';
   metricBox.open=!!priorShared?.verification;
   metricStatus.textContent=metricConfirm.checked?'Confronto documentato del '+saved.date+' · scostamento massimo '+initialReview.maxDeviation.toFixed(3)+' mm.':priorShared?.verification?'Verifica precedente non valida: ricalcola e riconferma.':'Nessun confronto documentato.';
   resetMetric=()=>{metricConfirm.checked=false;metricStatus.textContent='Configurazione modificata: ricalcola e riconferma il confronto.'};
   metricBox.addEventListener('input',e=>{if(e.target!==metricConfirm)resetMetric()});
   metricBox.addEventListener('change',e=>{if(e.target!==metricConfirm)resetMetric()});
   const reference=()=>({source:sourceField.value,...Object.fromEntries(Object.entries(metricFields).map(([k,f])=>[k,f.value])),tolerance:tolerance.valueAsNumber,reference:Object.fromEntries(Object.entries(dimensions).map(([k,f])=>[k,f.valueAsNumber]))});
   const calculation=()=>{
    if(!enabled.checked)throw Error('Abilita la calibrazione condivisa.');
    const data=readCalibration(),measured=api.measure(T,root,data);
    metricStatus.textContent=Object.entries(metricLabels).map(([key,label])=>label+': '+measured.dimensions[key].toFixed(3)+' mm'+(Number.isFinite(dimensions[key].valueAsNumber)?' (Δ '+Math.abs(measured.dimensions[key]-dimensions[key].valueAsNumber).toFixed(3)+' mm)':'')).join(' · ');
    return data;
   };
   metricBox.querySelector('[data-measure]').onclick=()=>{try{calculation()}catch(e){metricStatus.textContent=e.message}};
   metricConfirm.onchange=()=>{if(metricConfirm.checked){try{api.recordVerification(T,root,calculation(),reference());metricStatus.textContent+=' · Quote entro la tolleranza dichiarata.'}catch(e){metricConfirm.checked=false;metricStatus.textContent=e.message}}};
   enabled.addEventListener('change',()=>{metricBox.hidden=!enabled.checked;resetMetric()});metricBox.hidden=!enabled.checked;
   readShared=()=>{
    if(!enabled.checked)return null;
    const data=readCalibration();
    if(metricConfirm.checked)data.verification=api.recordVerification(T,root,data,reference());
    return data;
   };
  }
  const a={renderer,scene,root,meshes,originals,selects,environment,frame:0,observer:null};active=a;
  a.observer=new MutationObserver(()=>{if(!host.isConnected)close()});a.observer.observe(document.body,{childList:true,subtree:true});
  let last=null;canvas.onpointerdown=e=>{
   if(pickSharedPoint){const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const hit=ray.intersectObject(root,true)[0];if(hit)pickSharedPoint(hit.point);return}
   last=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)
  };canvas.onpointerup=canvas.onpointercancel=()=>last=null;
  canvas.onpointermove=e=>{if(!last)return;az-=(e.clientX-last[0])*.012;el=Math.max(-1.45,Math.min(1.45,el+(e.clientY-last[1])*.012));last=[e.clientX,e.clientY]};
  canvas.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(radius*.5,Math.min(radius*12,distance*Math.exp(e.deltaY*.001)))},{passive:false});
  const tick=()=>{if(active!==a)return;const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);if(canvas.width!==Math.round(w*renderer.getPixelRatio())||canvas.height!==Math.round(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();camera.position.set(center.x+distance*Math.cos(el)*Math.sin(az),center.y+distance*Math.sin(el),center.z+distance*Math.cos(el)*Math.cos(az));camera.lookAt(center);renderer.render(scene,camera);a.frame=requestAnimationFrame(tick)};tick();
  const save=host.querySelector('[data-save]'),status=host.querySelector('[data-status]');
  save.onclick=async()=>{if(!confirm('Salvare finiture e riferimento di montaggio? Le lavorazioni non cambiano. Verifica il montaggio prima della produzione.'))return;save.disabled=true;selects.forEach(s=>s.disabled=true);try{
   // Patch only the material JSON in the original GLB; preserve all binary geometry and node transforms.
   const out=patchGlb(bytes,{enabled:enable.checked,values:fields.map(f=>f.valueAsNumber),plane:plane.value},meshes.map((mesh,i)=>({name:mesh.name,finish:selects[i].value})),readShared());
   const result=await fetch('/api/technical-accessories/'+encodeURIComponent(id)+'/files/glb',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:out});if(!result.ok)throw Error('Salvataggio non riuscito (HTTP '+result.status+')');window.VS?.invalidateTechnicalAsset?.(id);status.textContent='Finiture e calibrazione salvate. Quote e geometrie invariate.';save.disabled=true;return;
  }catch(e){status.textContent=e.message;save.disabled=false;selects.forEach(s=>s.disabled=false)}};
 }catch(e){if(token===generation&&host.isConnected){close();host.textContent='Anteprima non disponibile: '+e.message}}
}
window.VSTechPreview={open,close,patchGlb};
})();
