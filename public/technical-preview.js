/* Isolated technical library viewer: never edits project geometry or machining. */
(()=>{
'use strict';
let active=null, generation=0;
const finishes={original:null,satin:{color:0xb8bec3,metalness:.92,roughness:.34},chrome:{color:0xe1e4e6,metalness:1,roughness:.12},black:{color:0x202326,metalness:.65,roughness:.46},rubber:{color:0x283238,metalness:0,roughness:.88},plastic:{color:0x333639,metalness:0,roughness:.65}};
function patchGlb(bytes,calibration,changes=[]){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<28)throw Error('GLB non valido');
 const header=new DataView(bytes);if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==bytes.byteLength||header.getUint32(16,true)!==0x4e4f534a||header.getUint32(12,true)>bytes.byteLength-20)throw Error('Intestazione GLB non valida');
 if(calibration.enabled&&!['front','center','back'].includes(calibration.plane))throw Error('Piano di montaggio non valido');
 if(calibration.enabled&&calibration.values.length!==6)throw Error('Calibrazione incompleta');
   const dv=new DataView(bytes),length=dv.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+length)));
   const values=calibration.values;
   if(calibration.enabled&&(!values.every(Number.isFinite)||values.slice(0,3).some(v=>Math.abs(v)>100000)||values.slice(3).some(v=>Math.abs(v)>360)))throw Error('Coordinate o rotazioni di calibrazione non valide');
   doc.asset.extras={...doc.asset.extras};
   if(calibration.enabled)doc.asset.extras.vsMountCalibration={version:1,anchor:values.slice(0,3),rotation:values.slice(3),plane:calibration.plane};else delete doc.asset.extras.vsMountCalibration;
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
async function open(id,host){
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
  const prior=sourceDoc.asset?.extras?.vsMountCalibration;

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
  const meshes=[],originals=[],selects=[];
  root.traverse(n=>{
   if(!n.isMesh)return;n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone();
   meshes.push(n);originals.push((Array.isArray(n.material)?n.material:[n.material]).map(m=>({color:m.color.clone(),metalness:m.metalness,roughness:m.roughness})));
   const row=document.createElement('label');row.style.cssText='display:block;margin:8px 0';row.textContent=n.name||'Componente '+meshes.length;
   const select=document.createElement('select');select.className='field';
   for(const [value,label] of Object.entries({original:'Come importato',satin:'Acciaio satinato',chrome:'Cromato',black:'Metallo nero',rubber:'Gomma',plastic:'Plastica'})){const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.append(opt)}
   select.onchange=()=>{if(active)apply(active)};row.append(select);host.querySelector('[data-parts]').append(row);selects.push(select);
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
  const a={renderer,scene,root,meshes,originals,selects,environment,frame:0,observer:null};active=a;
  a.observer=new MutationObserver(()=>{if(!host.isConnected)close()});a.observer.observe(document.body,{childList:true,subtree:true});
  let last=null;canvas.onpointerdown=e=>{last=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};canvas.onpointerup=canvas.onpointercancel=()=>last=null;
  canvas.onpointermove=e=>{if(!last)return;az-=(e.clientX-last[0])*.012;el=Math.max(-1.45,Math.min(1.45,el+(e.clientY-last[1])*.012));last=[e.clientX,e.clientY]};
  canvas.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(radius*.5,Math.min(radius*12,distance*Math.exp(e.deltaY*.001)))},{passive:false});
  const tick=()=>{if(active!==a)return;const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);if(canvas.width!==Math.round(w*renderer.getPixelRatio())||canvas.height!==Math.round(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();camera.position.set(center.x+distance*Math.cos(el)*Math.sin(az),center.y+distance*Math.sin(el),center.z+distance*Math.cos(el)*Math.cos(az));camera.lookAt(center);renderer.render(scene,camera);a.frame=requestAnimationFrame(tick)};tick();
  const save=host.querySelector('[data-save]'),status=host.querySelector('[data-status]');
  save.onclick=async()=>{if(!confirm('Salvare finiture e riferimento di montaggio? Le lavorazioni non cambiano. Verifica il montaggio prima della produzione.'))return;save.disabled=true;selects.forEach(s=>s.disabled=true);try{
   // Patch only the material JSON in the original GLB; preserve all binary geometry and node transforms.
   const out=patchGlb(bytes,{enabled:enable.checked,values:fields.map(f=>f.valueAsNumber),plane:plane.value},meshes.map((mesh,i)=>({name:mesh.name,finish:selects[i].value})));
   const result=await fetch('/api/technical-accessories/'+encodeURIComponent(id)+'/files/glb',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:out});if(!result.ok)throw Error('Salvataggio non riuscito (HTTP '+result.status+')');window.VS?.invalidateTechnicalAsset?.(id);status.textContent='Finiture e montaggio salvati. Quote e geometrie invariate.';save.disabled=true;return;
  }catch(e){status.textContent=e.message;save.disabled=false;selects.forEach(s=>s.disabled=false)}};
 }catch(e){if(token===generation&&host.isConnected){close();host.textContent='Anteprima non disponibile: '+e.message}}
}
window.VSTechPreview={open,close,patchGlb};
})();
