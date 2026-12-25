/* VetroStudio CAD 2D — editor coordinato in millimetri, nessuna dipendenza aggiuntiva. */
(()=>{'use strict';
const $=id=>document.getElementById(id), G=()=>window.VSGeometry;
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const round=v=>Math.round(v*1000)/1000;
let s=null;
const ico={select:'↖',vertex:'⌁',poly:'⬡',hole:'◎',slot:'▭',pan:'✥',measure:'↔'};
const snapTypes=['vertex','edge'];
function snapshot(){return JSON.stringify({pts:s.pts,holes:s.holes,anchors:s.anchors,bulges:s.bulges,constraints:s.constraints})}
function record(){s.undo.push(snapshot());if(s.undo.length>100)s.undo.shift();s.redo.length=0}
function restore(v){const o=JSON.parse(v);s.pts=o.pts;s.holes=o.holes;s.anchors=o.anchors||{};s.bulges=o.bulges||[];s.constraints=o.constraints||{};s.selected=null;render()}
function undo(){if(s.undo.length){s.redo.push(snapshot());restore(s.undo.pop())}}
function redo(){if(s.redo.length){s.undo.push(snapshot());restore(s.redo.pop())}}
function bounds(){let outline=sampled();let x=outline.map(p=>p[0]),y=outline.map(p=>p[1]);return {minX:Math.min(...x),minY:Math.min(...y),maxX:Math.max(...x),maxY:Math.max(...y)}}
function exactBounds(){try{return G().profileBounds({points:s.pts,bulges:s.bulges})}catch{return bounds()}}
function sampled(){try{return G().tessellateProfile(s.pts,s.bulges,s.derivedTechnicalOutline?.025:.35)}catch(e){return s.pts}}
function constrainMovedPoint(index){const n=s.pts.length;for(const [key,axis] of Object.entries(s.constraints||{})){
 const i=+key,j=(i+1)%n;if(i!==index&&j!==index)continue;
 const other=i===index?j:i;
 if(axis==='horizontal')s.pts[other][1]=s.pts[index][1];
 if(axis==='vertical')s.pts[other][0]=s.pts[index][0];
 }}
function clearEdgeLocks(){for(const h of s.holes){delete h.edgePlacement;delete h.pattern;delete h.patternId;delete h.patternIndex}s.anchors={}}
function clearArcs(){clearEdgeLocks();s.bulges=[];s.constraints={}}
// CAD origin is the lower-left bounding corner, including sampled arcs.
function anchorOrigin(){
 if(!s||s.derivedTechnicalOutline||s.fittings?.length)return;
 const b=bounds(),dx=-b.minX,dy=-b.minY;
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.max(Math.abs(dx),Math.abs(dy))<1e-8)return;
 s.pts=s.pts.map(([x,y])=>[x+dx,y+dy]);
 s.holes=s.holes.map(h=>({...h,x:h.x+dx,y:h.y+dy}));
}
function fit(){anchorOrigin();let b=bounds(),w=Math.max(100,b.maxX-b.minX),h=Math.max(100,b.maxY-b.minY);s.scale=Math.min(790/w,510/h);s.cx=(b.minX+b.maxX)/2;s.cy=(b.minY+b.maxY)/2;render()}
function xy(p){return [500+(p[0]-s.cx)*s.scale,320-(p[1]-s.cy)*s.scale]}
function reverse(x,y){return [round((x-500)/s.scale+s.cx),round((320-y)/s.scale+s.cy)]}
function pointer(e){const svg=$('cadCanvas'),r=svg.getBoundingClientRect();return [(e.clientX-r.left)*1000/r.width,(e.clientY-r.top)*640/r.height]}
function snap(p){
 if(!s.snap)return p;
 const tolerance=13/s.scale,choices=[];
 if(s.gridOn)choices.push({point:p.map(v=>Math.round(v/s.grid)*s.grid),type:'griglia',distance:Math.hypot(...p.map(v=>v-Math.round(v/s.grid)*s.grid))});
 if(s.snapObj){
  choices.push(...G().snapCandidates(p,s.pts,s.holes).filter(c=>!(s.drag?.type==='point'&&c.type==='vertice'&&c.distance<.001)));
  // Axis-alignment guides from other vertices (without forcing the orthogonal coordinate).
  for(const v of s.pts){choices.push({point:[v[0],p[1]],type:'allineamento X',distance:Math.abs(v[0]-p[0])},{point:[p[0],v[1]],type:'allineamento Y',distance:Math.abs(v[1]-p[1])})}
 }
 const priority={'vertice':0,'centro foro':0,'punto medio':1,'intersezione':1,'perpendicolare/bordo':2,'allineamento X':3,'allineamento Y':3,'griglia':4};
 choices.sort((a,b)=>(a.distance-b.distance)||((priority[a.type]||5)-(priority[b.type]||5)));
 const best=choices.find(c=>c.distance<=tolerance&&!(s.drag?.type==='point'&&Math.hypot(c.point[0]-s.pts[s.drag.index][0],c.point[1]-s.pts[s.drag.index][1])<.01));s.snapMessage=best?.type||'';
 return best?best.point.map(round):p;
}
function setTool(t){s.tool=t;s.pending=[];s.selected=null;render()}
function setStatus(msg,err=false){let el=$('cadStatus');if(el){el.textContent=msg;el.className=err?'cad-status bad':'cad-status'}}
function toolbar(){return `<button data-tool="select">↖ Seleziona</button><button data-tool="poly">⬡ Poligono</button><button data-tool="vertex">＋ Vertice</button><button data-tool="hole">◎ Foro</button><button data-tool="slot">▭ Asola</button><button data-tool="measure">↔ Quota</button><button data-tool="pan">✥ Vista</button>`}
function open(fittingId=null){const o=window.VSCADBridge?.selected();if(!o){if(window.VS?.tab)window.VS.tab('objects');alert('Seleziona una lastra o uno specchio nel 3D prima di aprire il CAD 2D.');return}
 s={id:o.id,name:o.name,pts:structuredClone(o.technicalProfile?.points||o.cadProfile?.points||o.shape||[[0,0],[o.w,0],[o.w,o.h],[0,o.h]]),bulges:structuredClone(o.technicalProfile?.bulges||o.cadProfile?.bulges||[]),constraints:structuredClone(o.derivedTechnicalOutline?{}:o.cadProfile?.constraints||{}),derivedTechnicalOutline:o.derivedTechnicalOutline,holes:structuredClone(o.holes||[]),cutouts:structuredClone(o.cutouts||[]),grid:10,gridOn:true,snap:true,snapObj:true,tool:'select',selected:null,pending:[],undo:[],redo:[],scale:1,cx:o.w/2,cy:o.h/2,snapMessage:'',drag:null,anchors:{},showDimensions:true,showHoles:true,showContour:true,showProduction:false,productionCache:null};
 const el=document.createElement('div');el.id='cadRoot';el.innerHTML=`<div class="cad-shell"><header class="cad-header"><div><strong>VetroStudio <span>CAD 2D</span></strong><small id="cadSubtitle"></small><small id="cadSaveState" role="status"></small></div><nav><label class="cad-panel-select">Lastra <select id="cadPanelSelect"></select></label><button id="cadNewPanel">＋ Nuova lastra</button><button id="cadManagePanels">Gestisci lastre</button><button id="cadAssignModel">Assegna a modello 3D</button><button id="cadUndo">↶ Annulla</button><button id="cadRedo">↷ Ripristina</button><button id="cadAccessory">Inserisci accessorio</button><button id="cadClose">Chiudi CAD</button><button id="cadApply" hidden>Applica modifiche</button><button id="cadSave">Salva progetto</button><button id="cadDxf">Scarica DXF</button><button id="cadShow3D" class="cad-primary">Mostra in 3D</button></nav></header><div class="cad-tools" id="cadTools">${toolbar()}<span class="cad-separator"></span><div class="cad-grid-controls" aria-label="Impostazioni griglia e aggancio"><label class="cad-grid-step">Passo griglia <select id="cadGrid"><option>1</option><option>5</option><option selected>10</option><option>25</option><option>50</option><option>100</option></select><span>mm</span></label><label class="cad-toggle"><input type="checkbox" id="cadSnap" checked><span>Snap</span></label><label class="cad-toggle"><input type="checkbox" id="cadGridOn" checked><span>Griglia</span></label></div><button id="cadFit">Inquadra</button><button id="cadFitPanel" hidden>Lastra intera</button><button id="cadZoomPlus">＋</button><button id="cadZoomMinus">−</button></div><div class="cad-work"><main class="cad-board"><svg id="cadCanvas" viewBox="0 0 1000 640" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Disegno tecnico 2D"></svg><div class="cad-hint" id="cadHint"></div><div class="cad-status" id="cadStatus"></div></main><aside class="cad-side"><div class="cad-card"><h3>Elemento selezionato</h3><div id="cadFittings"></div><div id="cadProps"></div></div><details class="cad-card"><summary>Forme rapide</summary><div class="cad-presets"><button data-shape="rectangle">Rettangolo</button><button data-shape="triangle">Triangolo</button><button data-shape="trapezoid">Trapezio</button><button data-shape="parallelogram">Parallelogramma</button><button data-shape="arch">Arco superiore</button><button data-shape="round">Angoli arrotondati</button><button data-shape="circle">Cerchio</button></div></details><details class="cad-card"><summary>Trasforma sagoma</summary><div class="cad-presets"><button id="cadMirrorX">Specchia X</button><button id="cadMirrorY">Specchia Y</button><button id="cadRotate">Ruota 90°</button><button id="cadCenter">Centra</button></div><div class="cad-dims" id="cadDimensions"></div></details><div class="cad-card"><h3>Livelli e visibilità</h3><label class="cad-layer"><input type="checkbox" id="cadLayerContour" checked> Contorno lastra</label><label class="cad-layer"><input type="checkbox" id="cadLayerHoles" checked> Forature e asole</label><label class="cad-layer"><input type="checkbox" id="cadLayerDims" checked> Quote e riferimenti</label><label class="cad-layer"><input type="checkbox" id="cadLayerProduction"> Controllo produzione</label><div id="cadProductionSummary" class="cad-note" role="status"></div><p class="cad-note">Nascondere un livello non lo elimina dal progetto.</p></div><div class="cad-card"><h3>Dettagli tecnici</h3><div id="cadStats"></div><p class="cad-note">Quote in mm. Le verifiche geometriche non certificano la fattibilità della lavorazione o la sicurezza del vetro.</p></div></aside></div></div>`;
 s.fittings=window.VSCADBridge.fittings(o.id);
 s.fittingId=s.fittings.some(f=>f.id===fittingId)?fittingId:null;
 s.initialSnapshot=snapshot();

 document.body.appendChild(el);document.body.classList.add('cad-open');if(typeof commercialFeature==='function'&&!commercialFeature('technicalExport'))el.querySelector('#cadDxf').hidden=true;bind();window.VS.saveState();fit()}
function close(){document.body.classList.remove('cad-open');$('cadRoot')?.remove();s=null}
function panelManager(mode){
 const bridge=window.VSCADBridge;
 if(!commitPending())return;
 const current=s.id,info=bridge.panelInfo(current);
 // The project remains open; reopen the selected panel after the form is closed.
 close();
 const escText=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const reopen=id=>{modalReturn=null;closeModal();if(id&&bridge.panelInfo(id)?.curve)window.VS.show3D(id);else if(id)window.VS.openCad(id);else navigate('cad')};
 const show=()=>{
  const panels=bridge.panels();
  openModal('<h3>Lastre del progetto</h3><p class="muted">Tutte le lastre sono condivise con il configuratore 3D.</p><div id="cadManageList"></div><div class="actions"><button class="btn primary" id="cadCreateMore">Nuova lastra</button><button class="btn" id="cadReturnPanel">Torna al disegno</button></div>',()=>reopen(current));
  const list=$('cadManageList');
  for(const p of panels){
   const details=bridge.panelInfo(p.id),row=document.createElement('div');row.className='panel';
   row.innerHTML='<b>'+escText(p.name)+'</b><p class="small">'+details.w+' × '+details.h+' × '+details.d+' mm · '+escText(details.materialLabel)+' · '+details.attachments+' accessori</p><div class="actions"></div>';
   const actions=row.querySelector('.actions');
   for(const [label,fn] of [['Apri',()=>reopen(p.id)],['Proprietà',()=>form('properties',p.id)],['Duplica',()=>{if(!details.attachments||confirm('Duplicare la lastra insieme ai suoi accessori e lavorazioni?'))run('duplicate',p.id)}],['Elimina',()=>{if(confirm(details.attachments?'Eliminare la lastra e tutti gli accessori collegati?':'Eliminare questa lastra dal progetto?'))run('delete',p.id,{confirmLinked:true})}]]){
    const button=document.createElement('button');button.className='btn';button.textContent=label;button.onclick=fn;actions.append(button);
   }list.append(row);
  }
  $('cadCreateMore').onclick=()=>form('create');$('cadReturnPanel').onclick=()=>reopen(bridge.panelInfo(current)?current:panels[0]?.id);
 };
 const run=(action,id,data)=>{const r=bridge.managePanel(action,id,data);if(!r.ok){toast(r.error);return}reopen(r.id)};
 const form=(action,id)=>{
  const p=id?bridge.panelInfo(id):null;
  const material='<label class="label">Materiale / finitura<select class="field" id="cadNewMaterial" '+(p?.attachments?'disabled':'')+'>'+bridge.materials().map(m=>'<option value="'+m.id+'" '+(m.id===(p?.material||'clear')?'selected':'')+'>'+escText(m.label)+'</option>').join('')+'</select></label>';
  openModal('<h3>'+(p?'Proprietà lastra':'Nuova lastra')+'</h3><label class="label">Nome<input class="field" id="cadNewName" value="'+escText(p?.name||'Lastra '+(bridge.panels().length+1))+'"></label>'+(p?'':'<label class="label">Larghezza (mm)<input type="number" class="field" id="cadNewW" min="1" value="1000"></label><label class="label">Altezza (mm)<input type="number" class="field" id="cadNewH" min="1" value="1700"></label>')+'<label class="label">Spessore (mm)<input type="number" class="field" id="cadNewD" min="1" max="100" step="0.1" value="'+(p?.d||10)+'" '+(p?.attachments||p?.curve?'disabled':'')+'></label>'+material+(p?.attachments?'<p class="small">Spessore e materiale protetti per gli accessori collegati. Il nome resta modificabile.</p>':'')+'<div class="actions"><button class="btn primary" id="cadNewConfirm">Salva lastra</button><button class="btn" id="cadManageBack">Tutte le lastre</button></div>',()=>reopen(bridge.panelInfo(current)?current:bridge.panels()[0]?.id));
  $('cadNewConfirm').onclick=()=>run(action,id,{name:$('cadNewName').value,width:$('cadNewW')?.valueAsNumber,height:$('cadNewH')?.valueAsNumber,thickness:$('cadNewD').valueAsNumber,material:$('cadNewMaterial').value});
  $('cadManageBack').onclick=show;
 };
 if(mode==='create')form('create');else show();
}
const CAD_HELP={
 select:'Seleziona vertici, lati, fori e asole. Trascina un vertice o un foro per modificarlo; trascina la lastra per spostare la vista.',
 poly:'Disegna una nuova sagoma cliccando i vertici in ordine. Premi Invio o fai doppio clic per chiudere. Sostituisce la sagoma e le forature manuali.',
 vertex:'Aggiunge un vertice al contorno. Clicca sul lato interessato.',
 hole:'Inserisce un foro circolare. Clicca nella lastra, poi modifica diametro e posizione nel pannello.',
 slot:'Inserisce un’asola: clicca i due estremi del suo asse, poi regola lunghezza, diametro e angolo.',
 measure:'Seleziona un lato per modificarne la quota nel pannello laterale.',
 pan:'Trascina per spostare l’inquadratura senza modificare la lastra.',
 cadNewPanel:'Crea una nuova lastra nello stesso progetto 2D/3D.',
 cadManagePanels:'Apri, rinomina, duplica o elimina le lastre del progetto.',
 cadAssignModel:'Progetta le lastre partendo dalla geometria del modello 3D. Per la scala, imposta numero, misure e lavorazioni vincolate all’inclinazione.',
 cadUndo:'Annulla l’ultima modifica del CAD.',
 cadRedo:'Ripristina una modifica annullata.',
 cadAccessory:'Inserisci una lavorazione da un accessorio della libreria tecnica.',
 cadClose:'Chiude l’editor CAD. Salva prima le modifiche che vuoi conservare.',
 cadApply:'Applica le modifiche alla lastra condivisa con il 3D.',
 cadSave:'Applica le modifiche valide e salva il progetto.',
 cadDxf:'Esporta la lastra corrente in formato DXF.',
 cadShow3D:'Applica le modifiche e apre il configuratore 3D.',
 cadGrid:'Imposta la distanza in millimetri tra le linee della griglia.',
 cadSnap:'Aggancia il cursore alla griglia e ai riferimenti geometrici.',
 cadGridOn:'Mostra o nasconde la griglia del disegno.',
 cadFit:'Centra e adatta il disegno o la lavorazione selezionata allo spazio disponibile.',
 cadFitPanel:'Inquadra tutta la lastra.',
 cadZoomPlus:'Aumenta lo zoom senza modificare le misure.',
 cadZoomMinus:'Riduce lo zoom senza modificare le misure.'
};
function installHelp(root){
 const tip=document.createElement('div');tip.className='cad-help-tooltip';tip.id='cadHelpTooltip';tip.setAttribute('role','tooltip');tip.hidden=true;root.append(tip);
 let active=null;
 const hide=()=>{tip.hidden=true;active=null};
 const show=el=>{active=el;tip.textContent=el.dataset.help;tip.hidden=false;const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';tip.style.top=(r.bottom+h+14<=innerHeight?r.bottom+7:Math.max(8,r.top-h-7))+'px'};
 for(const control of root.querySelectorAll('.cad-tools button,.cad-header nav button,.cad-grid-controls select,.cad-grid-controls input')){
  const useful=new Set(['cadManagePanels','cadAssignModel','cadAccessory','dim']);if(!useful.has(control.dataset.tool||control.id))continue;const help=CAD_HELP[control.dataset.tool||control.id];if(!help)continue;
  const info=document.createElement('button');info.type='button';info.className='cad-help-info';info.textContent='i';info.dataset.help=help;info.setAttribute('aria-label','Informazioni: '+(control.textContent.trim()||control.closest('label')?.textContent.trim()||control.id));info.setAttribute('aria-describedby',tip.id);
  if(control.closest('.cad-grid-controls')){const label=control.closest('label');label.after(info)}else{const wrap=document.createElement('span');wrap.className='cad-tool-with-help';control.before(wrap);wrap.append(control,info);control.style.paddingRight='32px';if(control.hidden)wrap.hidden=true}
  info.addEventListener('mouseenter',()=>show(info));info.addEventListener('mouseleave',hide);info.addEventListener('focus',()=>show(info));info.addEventListener('blur',hide);info.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();show(info)});info.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();hide()}});
 }
 root.addEventListener('pointerdown',e=>{if(active&&!e.target.closest('.cad-help-info'))hide()});root.querySelector('.cad-tools').addEventListener('scroll',hide);
}
function bind(){const root=$('cadRoot');installHelp(root);root.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));root.querySelectorAll('[data-shape]').forEach(b=>b.onclick=()=>preset(b.dataset.shape));
 $('cadAccessory').onclick=()=>{
  if(!commitPending())return;
  const panelId=s.id;
  window.VSTech.picker(()=>{
   if(!s||!commitPending())return false;
   close();
  },()=>window.VS.openCad(panelId));
 };
 $('cadNewPanel').onclick=()=>panelManager('create');
 $('cadManagePanels').onclick=()=>panelManager('list');
 const stair=window.VSCADBridge.panelInfo(s.id);
 if(stair?.doorBinding){$('cadAssignModel').textContent='Parametri porta / lastre';$('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openDoorCad()}}
 else if(stair?.showerBinding){$('cadAssignModel').textContent='Parametri doccia / lastre';$('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openShowerCad(stair.showerBinding.key)}}
 else if(stair?.storefrontBinding){$('cadAssignModel').textContent='Parametri vetrata / lastre';$('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openStorefrontCad(stair.storefrontBinding.key)}}
 else if(stair?.balustradeBinding){$('cadAssignModel').textContent='Parametri parapetto / lastre';$('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openBalustradeCad(stair.balustradeBinding.key)}}
 else if(stair?.stairBinding||stair?.stairAuto){$('cadAssignModel').textContent='Parametri scala / lastre';$('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openStairCad(stair.stairBinding?.key)}}
 else $('cadAssignModel').onclick=()=>{if(!commitPending())return;close();window.VS.openModelAssignment()};
 const selector=$('cadPanelSelect');
 for(const [i,panel] of window.VSCADBridge.panels().entries())selector.add(new Option(`${i+1}. ${panel.name}`,panel.id,false,panel.id===s.id));
 selector.onchange=()=>{
  const id=selector.value;
  if(!commitPending()){selector.value=s.id;return;}
  close();window.VS.openCad(id);
 };
 $('cadSave').onclick=()=>{
  const dirty=snapshot()!==s.initialSnapshot;
  if(!commitPending())return;
  if(dirty){const {id,fittingId}=s;close();window.VS.openCad(id,fittingId);}
  saveCurrent();
 };
 $('cadDxf').onclick=()=>{
  if(!commitPending())return;
  const {id,fittingId}=s;
  const dirty=snapshot()!==s.initialSnapshot;
  window.VS.downloadDxf(id);
  if(dirty){close();window.VS.openCad(id,fittingId);}
 };
 $('cadShow3D').onclick=()=>{
  if(!commitPending())return;
  const id=s.fittingId||s.id;
  close();window.VS.show3D(id);
 };
 $('cadClose').onclick=close;$('cadApply').onclick=apply;$('cadUndo').onclick=undo;$('cadRedo').onclick=redo;
 ['Contour','Holes','Dims'].forEach((name)=>{const id='cadLayer'+name;$(id).onchange=e=>{if(name==='Contour')s.showContour=e.target.checked;if(name==='Holes')s.showHoles=e.target.checked;if(name==='Dims')s.showDimensions=e.target.checked;render()}});
 $('cadLayerProduction').onchange=e=>{s.showProduction=e.target.checked;draw()};
 $('cadGrid').onchange=e=>{s.grid=num(e.target.value,10);render()};$('cadSnap').onchange=e=>{s.snap=e.target.checked};$('cadGridOn').onchange=e=>{s.gridOn=e.target.checked;render()};$('cadFit').onclick=fitSelection;$('cadFitPanel').onclick=fit;$('cadZoomPlus').onclick=()=>zoom(1.25);$('cadZoomMinus').onclick=()=>zoom(.8);
 $('cadMirrorX').onclick=()=>transform(([x,y])=>[-x,y],true);$('cadMirrorY').onclick=()=>transform(([x,y])=>[x,-y],true);$('cadRotate').onclick=()=>transform(([x,y])=>[-y,x]);$('cadCenter').onclick=()=>fit();
 const svg=$('cadCanvas');svg.addEventListener('pointerdown',down);svg.addEventListener('pointermove',move);svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
 svg.addEventListener('dblclick',e=>{if(s.tool==='poly'){finishPoly();return}const edge=e.target.closest('[data-edge]');if(edge){insertEdge(+edge.dataset.edge,snap(reverse(...pointer(e))))}});
 svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.12:.89)},{passive:false});
 document.addEventListener('keydown',keyHandler)}
function keyHandler(e){if(!$('cadRoot')){document.removeEventListener('keydown',keyHandler);return}if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 if(e.key==='Escape'){if(s.pending.length){s.pending=[];render()}else close()};if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()};if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()};if(e.key==='Delete'&&s.selected)removeSelected();if(e.key==='Enter'&&s.tool==='poly')finishPoly()}
function zoom(f){s.scale=Math.max(.015,Math.min(12,s.scale*f));render()}
function preset(t){const b=bounds(),w=Math.max(100,b.maxX-b.minX),h=Math.max(100,b.maxY-b.minY),x=b.minX,y=b.minY;let p;
 if(t==='rectangle')p=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 if(t==='triangle')p=[[x,y],[x+w,y],[x+w*.5,y+h]];
 if(t==='trapezoid')p=[[x,y],[x+w,y],[x+w*.78,y+h],[x+w*.18,y+h]];
 if(t==='parallelogram')p=[[x,y],[x+w*.8,y],[x+w,y+h],[x+w*.2,y+h]];
 if(t==='arch'){const rise=Math.min(w/2,h*.32),base=y+h-rise;p=[[x,y],[x+w,y],[x+w,base],[x,base]]}
 if(t==='round'){const r=Math.min(w,h)*.12;p=[[x+r,y],[x+w-r,y],[x+w,y+r],[x+w,y+h-r],[x+w-r,y+h],[x+r,y+h],[x,y+h-r],[x,y+r]]}
 if(t==='circle'){const diameter=Math.min(w,h),r=diameter/2,cx=x+w/2,cy=y+h/2;p=[[cx+r,cy],[cx,cy+r],[cx-r,cy],[cx,cy-r]]}
 if(!p)return;record();clearArcs();s.pts=p.map(v=>v.map(round));
 if(t==='arch'){const rise=Math.min(w/2,h*.32);s.bulges=[0,0,round(2*rise/w),0]}
 if(t==='round'){const q=Math.tan(Math.PI/8);s.bulges=[0,q,0,q,0,q,0,q]}
 if(t==='circle'){const q=Math.tan(Math.PI/8);s.bulges=[q,q,q,q]}
 s.holes=[];s.selected=null;fit()}
// Transform the undirected axis of the oblong, rather than assuming a quarter turn.
function transformedSlotAngle(angle,fn){
 const a=(angle??0)*Math.PI/180,[x,y]=fn([Math.cos(a),Math.sin(a)]);
 return round(((Math.atan2(y,x)*180/Math.PI%180)+180)%180)%180;
}
function transform(fn,mirror=false){record();clearEdgeLocks();if(mirror)s.bulges=s.bulges.map(b=>-b);let b=bounds(),pivot=[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2];s.pts=s.pts.map(p=>{let v=fn([p[0]-pivot[0],p[1]-pivot[1]]);return [round(v[0]+pivot[0]),round(v[1]+pivot[1])]});s.holes=s.holes.map(h=>{let v=fn([h.x-pivot[0],h.y-pivot[1]]);return {...h,x:round(v[0]+pivot[0]),y:round(v[1]+pivot[1]),angle:h.type==='slot'?transformedSlotAngle(h.angle,fn):h.angle}});fit()}
function fillet(i,r){
 const n=s.pts.length;if(n<3||!(r>0))return setStatus('Raggio non valido',true);
 if(Math.abs(s.bulges[(i+n-1)%n]||0)>1e-8||Math.abs(s.bulges[i]||0)>1e-8)return setStatus('Raccordo non applicabile a due lati già curvi',true);
 const c=s.pts[i],prev=s.pts[(i-1+n)%n],next=s.pts[(i+1)%n];
 const u=[prev[0]-c[0],prev[1]-c[1]],v=[next[0]-c[0],next[1]-c[1]];
 const lu=Math.hypot(...u),lv=Math.hypot(...v);if(lu<.1||lv<.1)return setStatus('Lati troppo corti',true);
 const a=u.map(x=>x/lu),b=v.map(x=>x/lv);let theta=Math.acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1])));
 if(theta<.01||Math.abs(Math.PI-theta)<.01)return setStatus('Angolo non raccordabile',true);
 const t=r/Math.tan(theta/2);if(t>=Math.min(lu,lv)*.98)return setStatus('Raggio eccessivo rispetto ai lati',true);
 const bis=[a[0]+b[0],a[1]+b[1]],bl=Math.hypot(...bis);
 const center=[c[0]+bis[0]/bl*r/Math.sin(theta/2),c[1]+bis[1]/bl*r/Math.sin(theta/2)];
 const begin=[round(c[0]+a[0]*t),round(c[1]+a[1]*t)],end=[round(c[0]+b[0]*t),round(c[1]+b[1]*t)];
 let start=Math.atan2(begin[1]-center[1],begin[0]-center[0]),finish=Math.atan2(end[1]-center[1],end[0]-center[0]),delta=finish-start;
 while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
 const arcBulge=Math.tan(delta/4),nextPts=[...s.pts.slice(0,i),begin,end,...s.pts.slice(i+1)];
 const nextBulges=Array.from({length:n+1},(_,j)=>j===i?arcBulge:(j===(i-1+n+1)%(n+1)||j===i+1)?0:(j<i?s.bulges[j]||0:s.bulges[j-1]||0));
 let result=G().validate(G().tessellateProfile(nextPts,nextBulges,.35),s.holes,s.cutouts||[]);
 if(!result.ok)return setStatus('Raccordo non valido: '+result.error,true);
 record();clearEdgeLocks();s.pts=nextPts;s.bulges=nextBulges;s.constraints={};s.selected=null;render();
}
function insertEdge(i,p){record();clearArcs();s.pts.splice(i+1,0,s.fittings.length?p:p.map(v=>Math.max(0,v)));s.selected={type:'point',index:i+1};render()}
function finishPoly(){if(s.pending.length>=3){record();clearArcs();s.pts=s.pending.map(p=>p.map(round));s.holes=[];s.pending=[];s.tool='select';fit()}else setStatus('Servono almeno tre punti per chiudere una sagoma.',true)}
function removeSelected(){if(!s.selected)return;let {type,index}=s.selected;if(type==='point'){if(s.pts.length<=3){setStatus('Sono necessari almeno tre vertici',true);return}record();clearArcs();s.pts.splice(index,1)}else if(type==='hole'){if(s.holes[index]?.technicalInstanceId)return setStatus('Foro vincolato a un accessorio tecnico: rimuovi l’accessorio dal 3D.',true);record();if(s.holes[index].patternId)unlinkPattern(s.holes[index].patternId);s.holes.splice(index,1);s.anchors={}}s.selected=null;render()}
function down(e){if($('cadPatternPanel')&&e.button===0)return;if(e.button!==0&&e.button!==1)return;
 if(s.edgePick&&e.button===0){const edge=e.target.closest('[data-edge]');if(!edge)return setStatus('Seleziona un lato della sagoma',true);const target=$(s.edgePick.target);if(!target||Math.abs(s.bulges[Number(edge.dataset.edge)]||0)>1e-8){s.edgePick=null;return setStatus('Seleziona un lato rettilineo',true)}if(!Array.from(target.options).some(o=>o.value===edge.dataset.edge))return setStatus('Questo lato non consente la quota scelta. Seleziona un altro lato.',true);target.value=edge.dataset.edge;target.onchange();s.edgePick=null;return}
 const marker=e.target.closest('[data-cad-fitting]');
 if(marker&&e.button===0){selectFitting(marker.dataset.cadFitting);return;}
 if(e.button===0&&s.tool==='select')s.fittingId=null;const node=e.target.closest('[data-point],[data-hole],[data-edge]'),p=snap(reverse(...pointer(e)));
 if(e.button===1||s.tool==='pan'){s.drag={type:'pan',start:pointer(e),cx:s.cx,cy:s.cy};e.preventDefault();return}
 if(s.tool==='poly'){s.pending.push(p.map(v=>Math.max(0,v)));render();return}
 if(s.tool==='hole'){record();s.holes.push({x:p[0],y:p[1],r:12});s.selected={type:'hole',index:s.holes.length-1};s.tool='select';render();return}
 if(s.tool==='slot'){if(!s.pending.length){s.pending=[p];render();return}const a=s.pending[0],b=p;let dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)+24;if(length<=24){setStatus('Definisci due punti distinti per l’asola',true);return}record();s.holes.push({type:'slot',x:round((a[0]+b[0])/2),y:round((a[1]+b[1])/2),r:12,length:round(length),angle:round(Math.atan2(dy,dx)*180/Math.PI)});s.selected={type:'hole',index:s.holes.length-1};s.pending=[];s.tool='select';render();return}
 if(s.tool==='vertex'){const edge=node?.closest('[data-edge]');if(edge){insertEdge(+edge.dataset.edge,p)}else{let result=nearestEdge(p);insertEdge(result.index,p)}s.tool='select';return}
 if(s.tool==='measure'){let edge=node?.closest('[data-edge]');if(edge){s.selected={type:'edge',index:+edge.dataset.edge};render()}return}
 if(node?.hasAttribute('data-edge')){s.selected={type:'edge',index:+node.dataset.edge};render();return}
 if(node?.hasAttribute('data-hole')&&s.tool==='select'&&s.holes[+node.dataset.hole]?.technicalInstanceId){selectFitting(s.holes[+node.dataset.hole].technicalInstanceId);return}
 if(node?.hasAttribute('data-point')){s.selected={type:'point',index:+node.dataset.point};record();s.drag={type:'point',index:s.selected.index};}
 else if(node?.hasAttribute('data-hole')){s.selected={type:'hole',index:+node.dataset.hole};record();s.drag={type:'hole',index:s.selected.index};}
 else if(e.target.closest('[data-fill]')){s.selected={type:'shape'};s.drag={type:'pan',start:pointer(e),cx:s.cx,cy:s.cy}}else s.selected=null;
 render();$('cadCanvas').setPointerCapture(e.pointerId)}
function move(e){if(!s.drag)return;const drag=s.drag,p=snap(reverse(...pointer(e)));if(drag.type==='pan'){const [x,y]=pointer(e);s.cx=drag.cx-(x-drag.start[0])/s.scale;s.cy=drag.cy+(y-drag.start[1])/s.scale}
 if(drag.type==='point'){s.pts[drag.index]=s.fittings.length?p:p.map(v=>Math.max(0,v));constrainMovedPoint(drag.index)}
 if(drag.type==='hole'){if(s.holes[drag.index]?.patternId){setStatus('Modifica o scollega la serie per spostare il foro.',true);return}if(!s.holes[drag.index]?.technicalInstanceId){s.holes[drag.index].x=p[0];s.holes[drag.index].y=p[1];delete s.holes[drag.index].edgePlacement;delete s.anchors[drag.index]}else setStatus('Foratura collegata all’accessorio: riposizionalo nel 3D.',true)}
 if(drag.type==='shape'){let dx=p[0]-drag.p[0],dy=p[1]-drag.p[1];s.pts=drag.pts.map(v=>[round(v[0]+dx),round(v[1]+dy)]);s.holes=drag.holes.map(h=>({...h,x:round(h.x+dx),y:round(h.y+dy)}))}
 draw();}
function up(){if(!s.drag)return;s.drag=null;render()}
function nearestEdge(p){let best={index:0,distance:Infinity};for(let i=0;i<s.pts.length;i++){let a=s.pts[i],b=s.pts[(i+1)%s.pts.length],d=G().distanceToSegment(p,a,b);if(d<best.distance)best={index:i,distance:d}}return best}
function commitPending(){
 anchorOrigin();
 if(snapshot()===s.initialSnapshot)return true;
 const lockError=resolveEdgeLocks();if(lockError){setStatus(lockError,true);return false;}
 const result=G().validate(sampled(),s.holes,s.cutouts||[]);
 if(!result.ok){setStatus('Impossibile applicare: '+result.error,true);return false;}
 const applied=window.VSCADBridge.commit(sampled(),s.holes,{points:s.pts,bulges:s.bulges,constraints:s.constraints});
 if(!applied.ok){setStatus(applied.error||'Errore di applicazione',true);return false;}
 return true;
}
function apply(){
 if(!commitPending())return;
 close();
 if(S.view==='cad')document.getElementById('page').innerHTML=VS.cadPage();
}

function mutate(fn){record();const before=s.pts.length;fn();if(before!==s.pts.length)clearEdgeLocks();requestAnimationFrame(()=>{if(s&&$('cadRoot'))render()})}
function editPoint(i,j,v){let value=Number(v);if(!Number.isFinite(value))return;mutate(()=>{s.pts[i][j]=round(s.fittings.length?value:Math.max(0,value));constrainMovedPoint(i)})}
function editHole(i,k,v){if(s.holes[i]?.patternId)return setStatus('Modifica o scollega la serie prima di cambiare la lavorazione.',true);if(s.holes[i]?.technicalInstanceId)return setStatus('Foro vincolato a un accessorio: sposta o modifica l’accessorio nel 3D.',true);let value=Number(v);if(!Number.isFinite(value))return;mutate(()=>{s.holes[i][k==='diameter'?'r':k]=round(k==='diameter'?value/2:value);if(k==='x'||k==='y'){delete s.anchors[i];delete s.holes[i].edgePlacement}})}
function setHoleAnchor(i,edge){const b=exactBounds(),h=s.holes[i];mutate(()=>{if(edge==='none')delete s.anchors[i];else s.anchors[i]={edge,offset:round(edge==='left'?h.x-b.minX:edge==='right'?b.maxX-h.x:edge==='bottom'?h.y-b.minY:b.maxY-h.y)}})}
function resize(axis,v){
 const val=num(v),b=exactBounds(),old=axis==='x'?b.maxX-b.minX:b.maxY-b.minY;
 if(val<=0||old<=0){setStatus('Inserisci una dimensione positiva',true);return}
 const idx=axis==='x'?0:1,min=axis==='x'?b.minX:b.minY,factor=val/old;
 const points=s.pts.map(p=>p.map((c,j)=>j===idx?round(min+(c-min)*factor):c));
 // Scaling the chords of a circular arc is not generally equivalent to scaling its envelope.
 // Do not silently accept a dimension the resulting circular profile cannot meet.
 if(s.bulges.some(v=>Math.abs(v)>1e-9)){
  try{const next=G().profileBounds({points,bulges:s.bulges});
   if(Math.abs(next.width-(axis==='x'?val:b.maxX-b.minX))>.002||Math.abs(next.height-(axis==='y'?val:b.maxY-b.minY))>.002){render();return setStatus('La quota richiesta non è ottenibile mantenendo gli archi circolari e l’altra dimensione: modifica i vertici o i raggi.',true)}
  }catch(e){render();return setStatus(e.message,true)}
 }
 mutate(()=>{
  s.pts=points;
  s.holes=s.holes.map((h,i)=>{
   const an=s.anchors[i];let newH={...h,[axis]:round(min+(h[axis]-min)*factor)};
   if(an&&((axis==='x'&&['left','right'].includes(an.edge))||(axis==='y'&&['top','bottom'].includes(an.edge)))){
    newH[axis]=round((an.edge==='left'||an.edge==='bottom')?min+an.offset:min+val-an.offset);
   }
   return newH;
  });
 });
}
function dimensions(){const b=exactBounds();return {w:b.maxX-b.minX,h:b.maxY-b.minY}}
function selectFitting(id){
 s.fittingId=id||null;
 s.selected=null;
 render();
}
function fitSelection(){
 const fitting=s.fittings.find(o=>o.id===s.fittingId);
 if(!fitting)return fit();
 const points=fitting.points.length?fitting.points:[[0,0]];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const left=Math.min(0,...xs),right=Math.max(0,...xs),bottom=Math.min(0,...ys),top=Math.max(0,...ys);
 s.cx=fitting.x+(left+right)/2;s.cy=fitting.y+(bottom+top)/2;
 s.scale=Math.min(600/Math.max(100,right-left),420/Math.max(100,top-bottom));
 render();
}
function fittingProps(container,fitting){
 const xLocked=['left','right'].includes(fitting.edge);
 const yLocked=['top','bottom'].includes(fitting.edge);
 container.innerHTML=`<p data-fit-title></p><p class="cad-muted" data-fit-edge></p><p class="cad-muted" data-fit-dimensions></p>
 <form><div class="cad-two">
 <label>Dal bordo sinistro (mm)<input name="x" type="number" step="any" value="${num(fitting.x)}" ${xLocked?'readonly':''}></label>
 <label>Dal basso (mm)<input name="y" type="number" step="any" value="${num(fitting.y)}" ${yLocked?'readonly':''}></label>
 </div><button type="submit">Sposta</button></form><div class="cad-presets"><button id="cadEditFitting" ${fitting.shared?'disabled':''}>Modifica accessorio / lavorazioni</button>${fitting.canShare?'<button id="cadSharedFitting">'+(fitting.shared?'Scollega seconda lastra':'Collega seconda lastra')+'</button>':''}${fitting.shared?'<button id="cadDuplicateShared">Duplica gruppo collegato</button><button id="cadSharedSwing">Configura simulazione anta</button>':''}<button id="cadRemoveFitting" class="cad-danger">Elimina accessorio</button></div>`;
 container.querySelector('[data-fit-title]').textContent=fitting.name;
 const edges={left:'Sinistro',right:'Destro',top:'Superiore',bottom:'Inferiore'};
 container.querySelector('[data-fit-edge]').textContent=edges[fitting.edge]?'Bordo · '+edges[fitting.edge]:'Posizionamento libero';
 container.querySelector('[data-fit-dimensions]').textContent=fitting.dimensions;
 $('cadEditFitting').onclick=()=>{if(!commitPending())return;const id=s.id;window.VSTech.picker(()=>{close()},()=>window.VS.openCad(id,fitting.id),fitting.id)};
 if($('cadDuplicateShared'))$('cadDuplicateShared').onclick=()=>{if(!confirm('Duplicare tutte le lastre e le cerniere del gruppo collegato?')||!commitPending())return;const r=window.VSCADBridge.duplicateSharedAssembly(s.id);if(!r.ok)return setStatus(r.error,true);close();window.VS.openCad(r.id)};
 if($('cadSharedSwing'))$('cadSharedSwing').onclick=()=>{if(!commitPending())return;window.VSCADBridge.openSharedSwing(s.id)};
 if($('cadSharedFitting'))$('cadSharedFitting').onclick=()=>{if(!commitPending())return;window.VSCADBridge.openSharedFitting(fitting.id,s.id)};
 $('cadRemoveFitting').onclick=()=>{if(!confirm(fitting.shared?'Eliminare la cerniera condivisa e le lavorazioni su entrambe le lastre?':'Eliminare l’accessorio e le relative lavorazioni?')||!commitPending())return;const id=s.id;const result=window.VSCADBridge.removeFitting(fitting.id);if(!result.ok)return setStatus(result.error,true);close();window.VS.openCad(id)};
 container.querySelector('form').onsubmit=event=>{
  event.preventDefault();
  if(!commitPending())return;
  const form=event.currentTarget;
  const error=window.VSCADBridge.moveFitting(fitting.id,form.elements.x.valueAsNumber,form.elements.y.valueAsNumber);
  if(error)return setStatus(error,true);
  const id=s.id;
  close();window.VS.openCad(id,fitting.id);
 };
}
function props(){const el=$('cadProps'),d=s.selected;if(!el)return;
 const list=$('cadFittings');
 list.replaceChildren();
 if(s.fittings.length){
  const label=document.createElement('label');
  label.textContent='Accessorio';
  const select=document.createElement('select');
  select.add(new Option('Nessun accessorio','',false,!s.fittingId));
  for(const item of s.fittings)select.add(new Option(item.label,item.id,false,item.id===s.fittingId));
  select.onchange=()=>selectFitting(select.value);
  label.append(select);list.append(label);
 }
 const fitting=s.fittings.find(o=>o.id===s.fittingId);
 if(fitting){fittingProps(el,fitting);return;}

 if(!d){el.innerHTML='<p class="cad-muted">Seleziona un vertice, un lato, un foro o un’asola. Puoi trascinare gli elementi direttamente nel disegno.</p>';return}
 if(d.type==='point'){const p=s.pts[d.index];el.innerHTML=`<b>Vertice P${d.index+1}</b><div class="cad-two"><label>X (mm)<input id="cadX" type="number" step="0.001" value="${p[0]}"></label><label>Y (mm)<input id="cadY" type="number" step="0.001" value="${p[1]}"></label></div><label>Raggio raccordo (mm)<input id="cadFillet" type="number" min="0.1" step="0.1" placeholder="Es. 20"></label><button id="cadApplyFillet">Raccordo parametrico</button><label>Smusso (mm)<input id="cadChamfer" type="number" min="0.1" step="0.1" placeholder="Es. 15"></label><button id="cadApplyChamfer">Smussa angolo</button><button id="cadDelete" class="cad-danger">Elimina vertice</button>`;$('cadX').onchange=e=>editPoint(d.index,0,e.target.value);$('cadY').onchange=e=>editPoint(d.index,1,e.target.value);$('cadDelete').onclick=removeSelected;$('cadApplyFillet').onclick=()=>fillet(d.index,num($('cadFillet').value));$('cadApplyChamfer').onclick=()=>{const cut=num($('cadChamfer').value);try{const newPts=G().chamfer(s.pts,d.index,cut);mutate(()=>{s.pts=newPts;s.selected=null})}catch(err){setStatus(err.message,true)}};return}
 if(d.type==='edge'){let a=s.pts[d.index],b=s.pts[(d.index+1)%s.pts.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);el.innerHTML=`<b>Lato ${d.index+1}</b><p>Lunghezza: ${length.toFixed(2)} mm</p><label>Lunghezza desiderata (mm)<input type="number" id="cadEdgeLength" step="0.001" value="${length.toFixed(3)}"></label><div class="cad-presets"><button id="cadHorizontal">Orizzontale</button><button id="cadVertical">Verticale</button></div><button id="cadAddMid">Inserisci vertice centrale</button><hr><strong>Arco circolare parametrico</strong><label>Raggio (mm)<input type="number" id="cadArcRadius" min="0.01" step="0.1" value="${s.bulges[d.index]?round(G().arcGeometry(a,b,s.bulges[d.index]).radius):round(length)}"></label><label>Direzione<select id="cadArcSide"><option value="1">Sinistra del lato</option><option value="-1">Destra del lato</option></select></label><div class="cad-presets"><button id="cadApplyArc">Crea / modifica arco</button><button id="cadClearArc">Rendi rettilineo</button></div><label>Vincolo lato<select id="cadEdgeConstraint"><option value="none">Nessuno</option><option value="horizontal">Orizzontale</option><option value="vertical">Verticale</option></select></label>`;$('cadEdgeLength').onchange=e=>{let v=num(e.target.value);if(v<=0)return;mutate(()=>{let dx=b[0]-a[0],dy=b[1]-a[1];s.pts[(d.index+1)%s.pts.length]=[round(a[0]+dx*v/length),round(a[1]+dy*v/length)]})};$('cadArcSide').value=s.bulges[d.index]<0?'-1':'1';$('cadEdgeConstraint').value=s.constraints[d.index]||'none';
 $('cadApplyArc').onclick=()=>{try{const radius=Number($('cadArcRadius').value),side=Number($('cadArcSide').value);const bulge=G().bulgeFromRadius(s.pts[d.index],s.pts[(d.index+1)%s.pts.length],radius,side);mutate(()=>{s.bulges[d.index]=bulge})}catch(err){setStatus(err.message,true)}};
 $('cadClearArc').onclick=()=>mutate(()=>{s.bulges[d.index]=0});
 $('cadEdgeConstraint').onchange=e=>{const v=e.target.value;mutate(()=>{if(v==='none')delete s.constraints[d.index];else{s.constraints[d.index]=v;s.pts=G().alignEdge(s.pts,d.index,v);s.bulges[d.index]=0}})};
 $('cadAddMid').onclick=()=>insertEdge(d.index,[(a[0]+b[0])/2,(a[1]+b[1])/2]);['Horizontal','Vertical'].forEach(t=>{$('cad'+t).onclick=()=>{const pts=G().alignEdge(s.pts,d.index,t.toLowerCase());mutate(()=>{s.pts=pts;s.constraints[d.index]=t.toLowerCase();s.bulges[d.index]=0})}});return}
 if(d.type==='hole'){let h=s.holes[d.index];el.innerHTML=`<b>${h.type==='slot'?'Asola':'Foro'} ${d.index+1}</b><div id="cadXYFields" class="cad-two" hidden><label>X assoluta (mm)<input type="number" data-h="x" value="${h.x}"></label><label>Y assoluta (mm)<input type="number" data-h="y" value="${h.y}"></label><p class="cad-note" style="grid-column:1/-1">Modificare X o Y rimuove il vincolo dai bordi.</p></div><div class="cad-two"><label>Diametro (mm)<input type="number" min="0.1" data-h="diameter" value="${round(h.r*2)}"></label>${h.type==='slot'?`<label>Lunghezza totale (mm)<input type="number" min="0.1" data-h="length" value="${h.length}"></label><label>Angolo (°)<input type="number" data-h="angle" value="${h.angle||0}"></label>`:''}</div><div id="cadAnchorControls"></div><div class="cad-presets"><button id="cadDuplicate">Duplica / Serie</button><button class="cad-danger" id="cadDelete">Elimina</button></div><div id="cadPatternControls"></div>`;el.querySelectorAll('[data-h]').forEach(input=>input.onchange=e=>editHole(d.index,e.target.dataset.h,e.target.value));$('cadDelete').onclick=removeSelected;renderEdgePlacement($('cadAnchorControls'),d.index);$('cadDuplicate').disabled=!!h.technicalInstanceId||!!h.patternId;$('cadDuplicate').onclick=()=>openHolePattern(d.index);if(h.patternId){$('cadPatternControls').innerHTML='<p class="cad-note">Elemento di una serie collegata.</p><button id="cadEditPattern">Modifica serie</button><button id="cadUnlinkPattern">Scollega serie</button>';$('cadEditPattern').onclick=()=>openHolePattern(d.index,true);$('cadUnlinkPattern').onclick=()=>{record();unlinkPattern(h.patternId);render()}}return}
 el.innerHTML='<b>Sagoma</b><p>Trascina per spostare l’intera sagoma, oppure seleziona un vertice per una modifica precisa.</p>'}
function unlinkPattern(id){for(const h of s.holes)if(h.patternId===id){delete h.pattern;delete h.patternId;delete h.patternIndex}}
function patternSource(h){return s.holes.find(v=>v.patternId===h.patternId&&v.patternIndex===0)}
function openHolePattern(index,editing=false){
 $('cadPatternPanel')?.remove();s.patternPreview=null;const selected=s.holes[index],source=editing?patternSource(selected):selected;if(!source||source.technicalInstanceId)return;
 const existing=editing?source.pattern:null;
 const cfg={mode:'single',direction:'right',step:200,count:4,rows:2,vertical:150,edge:0,metric:'horizontal',reverse:false,gridX:'right',gridY:'up',dx:200,dy:100,mirrorAxis:'vertical',...existing};
 let linked=editing,diameter=source.r*2;
 const root=document.createElement('div');root.id='cadPatternPanel';root.className='cad-pattern-panel';
 const modes=[['single','Singolo'],['series','Serie lineare'],['parallel','Segui bordo'],['grid','Griglia'],['mirror','Specchia'],['offset','Offset X/Y']];
 root.innerHTML='<div class="cad-pattern-head"><div><strong>Duplica / Serie</strong><small>Interassi misurati tra i centri</small></div><button id="cadPatternClose" aria-label="Chiudi">×</button></div><div id="cadPatternModes" class="cad-pattern-modes"></div><div id="cadPatternForm"></div><div id="cadPatternResult" role="status"></div><div class="cad-presets"><button id="cadPatternCancel">Annulla</button><button id="cadPatternConfirm" class="cad-primary">Conferma</button></div>';
 $('cadRoot').querySelector('.cad-side').prepend(root);
 const close=()=>{s.patternPreview=null;root.remove();draw();refreshEdgeHighlight()};
 $('cadPatternClose').onclick=$('cadPatternCancel').onclick=close;
 const choices=(key,label,opts)=>'<label>'+label+'<select data-config="'+key+'">'+opts.map(([v,l])=>'<option value="'+v+'" '+(String(cfg[key])===String(v)?'selected':'')+'>'+l+'</option>').join('')+'</select></label>';
 const number=(key,label)=>'<label>'+label+'<input type="number" step="any" data-number="'+key+'" value="'+cfg[key]+'"></label>';
 const directions=[['right','→ Destra'],['left','← Sinistra'],['up','↑ Alto'],['down','↓ Basso']];
 const edgeOptions=s.pts.map((_,j)=>{try{const f=G().edgeFrame(s.pts,s.bulges,j),axis=Math.abs(f.n[0])>Math.abs(f.n[1])?'x':'y';return [j,edgeLabel(j,axis)+' · P'+(j+1)+'–P'+((j+1)%s.pts.length+1)]}catch{return null}}).filter(Boolean);
 if(edgeOptions.length&&!edgeOptions.some(e=>e[0]===cfg.edge))cfg.edge=edgeOptions[0][0];
 function form(){
  $('cadPatternModes').innerHTML=modes.map(([v,l])=>'<button data-mode="'+v+'" class="'+(cfg.mode===v?'active':'')+'">'+l+'</button>').join('');
  $('cadPatternModes').querySelectorAll('button').forEach(b=>b.onclick=()=>{cfg.mode=b.dataset.mode;form()});
  let html='';
  if(['single','series'].includes(cfg.mode))html+=choices('direction','Direzione',directions);
  if(cfg.mode==='parallel')html+=choices('edge','Bordo da seguire',edgeOptions)+choices('metric','Interasse misurato',[['horizontal','Orizzontale X'],['vertical','Verticale Y'],['edge','Lungo il bordo']])+'<label class="cad-layer"><input type="checkbox" id="cadPatternReverse" '+(cfg.reverse?'checked':'')+'> Inverti direzione</label>';
  if(['single','series','parallel','grid'].includes(cfg.mode))html+='<div class="cad-two">'+(cfg.mode==='single'?'':number('count',cfg.mode==='grid'?'Colonne':'Totale elementi (incluso originale)'))+number('step',cfg.mode==='grid'?'Interasse X (mm)':'Interasse (mm)')+'</div>';
  if(cfg.mode==='grid')html+='<div class="cad-two">'+number('rows','Righe')+number('vertical','Interasse Y (mm)')+'</div>'+choices('gridX','Direzione colonne',[['right','Destra'],['left','Sinistra']])+choices('gridY','Direzione righe',[['up','Alto'],['down','Basso']]);
  if(cfg.mode==='mirror')html+=choices('mirrorAxis','Asse centrale della lastra',[['vertical','Verticale (sinistra/destra)'],['horizontal','Orizzontale (alto/basso)']]);
  if(cfg.mode==='offset')html+='<div class="cad-two">'+number('dx','Spostamento X (mm)')+number('dy','Spostamento Y (mm)')+'</div><p class="cad-note">X positivo verso destra, Y positivo verso l’alto.</p>';
  html+='<label>Diametro nuove lavorazioni (mm)<input type="number" id="cadPatternDiameter" min="0.1" step="0.1" value="'+diameter+'"></label><label class="cad-layer"><input type="checkbox" id="cadPatternLinked" '+(linked?'checked':'')+'> Mantieni serie collegata</label><p class="cad-note">Modifica successivamente l’interasse dalla serie. L’originale resta invariato.</p>';
  $('cadPatternForm').innerHTML=html;
  root.querySelectorAll('[data-config]').forEach(e=>e.onchange=()=>{cfg[e.dataset.config]=e.dataset.config==='edge'?Number(e.value):e.value;preview()});
  root.querySelectorAll('[data-number]').forEach(e=>e.oninput=()=>{cfg[e.dataset.number]=e.valueAsNumber;preview()});
  if($('cadPatternReverse'))$('cadPatternReverse').onchange=e=>{cfg.reverse=e.target.checked;preview()};
  $('cadPatternDiameter').oninput=e=>{diameter=e.target.valueAsNumber;preview()};
  $('cadPatternLinked').onchange=e=>{linked=e.target.checked;preview()};
  preview();
 }
 function calculate(){
  if(!Number.isFinite(diameter)||diameter<=0)throw Error('Diametro non valido');
  const template={...source,r:diameter/2};if(template.type==='slot'&&template.length<diameter)throw Error('Diametro superiore alla lunghezza dell’asola');
  const copies=G().duplicateHoles(s.pts,s.bulges,template,cfg);
  const base=s.holes.filter(h=>!editing||h.patternId!==source.patternId||h.patternIndex===0);
  const validation=G().validate(sampled(),[...base,...copies],s.cutouts||[]);return {copies,base,validation};
 }
 function preview(){
  const result=$('cadPatternResult'),confirm=$('cadPatternConfirm');
  try{const {copies,validation}=calculate();s.patternPreview={copies,ok:validation.ok};result.textContent=validation.ok?copies.length+' nuove lavorazioni · anteprima valida':validation.error;result.className=validation.ok?'cad-pattern-ok':'cad-place-error';confirm.disabled=!validation.ok}
  catch(e){s.patternPreview=null;result.textContent=e.message;result.className='cad-place-error';confirm.disabled=true}
  draw();refreshEdgeHighlight();
 }
 $('cadPatternConfirm').onclick=()=>{try{const {copies,base,validation}=calculate();if(!validation.ok)return;record();const id=editing?source.patternId:(crypto.randomUUID?.()||'series-'+Date.now());if(editing)unlinkPattern(id);if(linked){source.patternId=id;source.patternIndex=0;source.pattern={...cfg,diameter};copies.forEach((h,j)=>{h.patternId=id;h.patternIndex=j+1})}s.holes=[...base,...copies];s.selected={type:'hole',index:s.holes.indexOf(source)};close();render()}catch(e){setStatus(e.message,true)}};
 if(existing?.diameter)diameter=existing.diameter;
 form();
}
function resolveEdgeLocks(){let error='';for(let i=0;i<s.holes.length;i++){const h=s.holes[i];if(!h.edgePlacement||h.technicalInstanceId)continue;try{Object.assign(h,G().locateFromEdges(s.pts,s.bulges,h,h.edgePlacement))}catch(e){error='Vincolo foro '+(i+1)+': '+e.message}}for(const source of s.holes.filter(h=>h.patternId&&h.patternIndex===0&&h.pattern)){try{const copies=G().duplicateHoles(s.pts,s.bulges,{...source,r:source.pattern.diameter/2},source.pattern);const members=s.holes.filter(h=>h.patternId===source.patternId&&h.patternIndex>0);if(members.length!==copies.length)throw Error('Serie incompleta');for(const member of members){const next=copies[member.patternIndex-1];if(!next)throw Error('Indice serie non valido');Object.assign(member,next)}}catch(e){error='Serie collegata: '+e.message}}return error}
function edgeLabel(index,axis){const f=G().edgeFrame(s.pts,s.bulges,index),n=f.n[axis==='x'?0:1];return 'Lato '+(axis==='x'?(n>0?'sinistro':'destro'):(n>0?'inferiore':'superiore'))+(Math.abs(f.t[0])>1e-6&&Math.abs(f.t[1])>1e-6?' inclinato':'')}
function edgeHighlight(){if(!s||s.selected?.type!=='hole')return '';let result='';for(const [id,axis,color] of [['cadRef1','x','#2563eb'],['cadRef2','y','#b45309']]){const select=$(id);if(!select||$('cadEdgeFields')?.hidden||select.value==='')continue;try{const index=Number(select.value),f=G().edgeFrame(s.pts,s.bulges,index),a=xy(f.a),b=xy(f.b),mx=(a[0]+b[0])/2-f.n[0]*22,my=(a[1]+b[1])/2+f.n[1]*22;result+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="4" pointer-events="none"/><text x="${mx}" y="${my}" text-anchor="middle" fill="${color}" font-size="12" font-weight="700" stroke="#f2f6f8" stroke-width="3" paint-order="stroke" pointer-events="none">${edgeLabel(index,axis)} · ${axis.toUpperCase()}</text>`}catch{}}return result}
function refreshEdgeHighlight(){const layer=$('cadEdgeHighlight');if(layer)layer.innerHTML=edgeHighlight()}
function renderEdgePlacement(div,i){
 const h=s.holes[i];if(h.patternId){div.textContent='Posizione gestita dalla serie collegata. Usa Modifica serie o Scollega serie.';return}if(h.technicalInstanceId){div.textContent='Posizione gestita dall’accessorio tecnico.';return}
 const lock=h.edgePlacement;
 const edges=s.pts.map((p,j)=>{try{return {j,f:G().edgeFrame(s.pts,s.bulges,j)}}catch{return null}}).filter(Boolean);
 const candidates=axis=>edges.filter(e=>Math.abs(e.f.n[axis==='x'?0:1])>1e-6);
 const label=(e,axis)=>edgeLabel(e.j,axis)+' · P'+(e.j+1)+'–P'+((e.j+1)%s.pts.length+1);
 const options=axis=>candidates(axis).map(e=>'<option value="'+e.j+'">'+label(e,axis)+'</option>').join('');
 div.innerHTML=`<section class="cad-placement"><h4>Posizione del foro / asola</h4><div class="cad-place-mode"><button type="button" id="cadModeEdges">Dai bordi</button><button type="button" id="cadModeXY">Coordinate X/Y</button></div><div id="cadEdgeFields"><p class="cad-note">Scegli il lato e inserisci la distanza in millimetri.</p>
 <div class="cad-offset cad-offset-x"><strong>↔ Orizzontale (X)</strong><small>Dal lato sinistro o destro</small><div class="cad-edge-row"><select id="cadRef1" aria-label="Bordo orizzontale">${options('x')}</select><button id="cadPick1" type="button" title="Scegli lato sul disegno" aria-label="Scegli bordo orizzontale sul disegno">⌖</button></div><div class="cad-mm"><input type="number" min="0" step="0.001" id="cadDist1" aria-label="Distanza orizzontale"><span>mm</span></div></div>
 <div class="cad-offset cad-offset-y"><strong>↕ Verticale (Y)</strong><small>Dal lato inferiore o superiore</small><div class="cad-edge-row"><select id="cadRef2" aria-label="Bordo verticale">${options('y')}</select><button id="cadPick2" type="button" title="Scegli lato sul disegno" aria-label="Scegli bordo verticale sul disegno">⌖</button></div><div class="cad-mm"><input type="number" min="0" step="0.001" id="cadDist2" aria-label="Distanza verticale"><span>mm</span></div></div>
 <label>Misura fino al<select id="cadRefType"><option value="center">Centro della lavorazione</option><option value="outer">Bordo della lavorazione</option></select></label><p class="cad-note" id="cadPlaceHelp"></p><button class="cad-primary cad-position-apply" id="cadPlaceApply">Applica posizione</button><p class="cad-note" id="cadPlaceError" role="status"></p></div></section>`;
 const fields=$('cadEdgeFields'),first=$('cadRef1'),second=$('cadRef2'),ref=$('cadRefType'),xyFields=$('cadXYFields');
 let mode=lock?'edges':'edges';
 const setMode=value=>{mode=value;fields.hidden=value==='xy';if(xyFields)xyFields.hidden=value!=='xy';$('cadModeEdges').classList.toggle('active',value==='edges');$('cadModeXY').classList.toggle('active',value==='xy');$('cadModeEdges').setAttribute('aria-pressed',String(value==='edges'));$('cadModeXY').setAttribute('aria-pressed',String(value==='xy'));};
 setMode(mode);
 $('cadModeEdges').onclick=()=>{setMode('edges');refreshEdgeHighlight()};
 $('cadModeXY').onclick=()=>{setMode('xy');refreshEdgeHighlight()};
 const choose=axis=>{const list=candidates(axis).map(e=>{try{return {...e,d:G().edgeDistance(s.pts,s.bulges,e.j,h,'center',axis)}}catch{return {...e,d:Infinity}}}).filter(e=>e.d>=0&&Number.isFinite(e.d));list.sort((a,b)=>a.d-b.d);return list[0]?.j};
 const xIndex=lock?.axis1==='x'?lock.first:lock?.axis2==='x'?lock.second:choose('x'),yIndex=lock?.axis1==='y'?lock.first:lock?.axis2==='y'?lock.second:choose('y');
 if(xIndex!=null)first.value=String(xIndex);if(yIndex!=null)second.value=String(yIndex);
 if(!lock?.axis1&&first.value===second.value){const alt=candidates('y').find(e=>String(e.j)!==first.value);if(alt)second.value=String(alt.j)}
 ref.value=lock?.ref||'center';
 const measure=(select,input,axis)=>{try{input.value=round(G().edgeDistance(s.pts,s.bulges,Number(select.value),h,ref.value,axis))}catch{input.value=''}};
 const updateHelp=()=>{$('cadPlaceHelp').textContent=ref.value==='center'?'Le distanze arrivano al centro del foro o dell’asola.':'Le distanze sono riferite al contorno esterno della lavorazione.'};
 const mx=()=>measure(first,$('cadDist1'),'x'),my=()=>measure(second,$('cadDist2'),'y');
 mx();my();updateHelp();refreshEdgeHighlight();
 if(lock?.axis1){$('cadDist1').value=lock.axis1==='x'?lock.d1:lock.d2;$('cadDist2').value=lock.axis1==='y'?lock.d1:lock.d2}
 first.onchange=()=>{mx();refreshEdgeHighlight()};second.onchange=()=>{my();refreshEdgeHighlight()};ref.onchange=()=>{mx();my();updateHelp()};
 for(const [id,target,axis] of [['cadPick1',first,'x'],['cadPick2',second,'y']])$(id).onclick=()=>{s.edgePick={target:target.id,index:i};setStatus('Clicca sul lato da cui misurare la distanza '+(axis==='x'?'orizzontale':'verticale')+'.')};
 $('cadPlaceApply').onclick=()=>{const error=$('cadPlaceError');try{const p={first:Number(first.value),second:Number(second.value),d1:$('cadDist1').valueAsNumber,d2:$('cadDist2').valueAsNumber,ref:ref.value,axis1:'x',axis2:'y'};if(!first.value||!second.value)throw Error('Scegli entrambi i bordi');const next=G().locateFromEdges(s.pts,s.bulges,h,p),holes=s.holes.map((v,j)=>j===i?next:v),valid=G().validate(sampled(),holes);if(!valid.ok)throw Error(valid.error);record();delete s.anchors[i];s.holes[i]={...next,edgePlacement:p};render()}catch(e){error.textContent=e.message;error.className='cad-note cad-place-error';setStatus(e.message,true)}};
}
function productionOverlay(outline){
 const summary=$('cadProductionSummary');
 if(!s.showProduction){if(summary){summary.textContent='';summary.classList.remove('cad-danger')}return ''}
 const key=JSON.stringify([s.pts,s.bulges,s.holes,outline]);
 if(s.productionCache?.key!==key){
  try{s.productionCache={key,report:window.VSCADBridge.productionPreview(s.id,outline,s.holes,{points:s.pts,bulges:s.bulges})}}
  catch(e){s.productionCache={key,error:e.message}}
 }
 const {report,error}=s.productionCache;
 if(!report){if(summary){summary.textContent=error||'Controllo non disponibile';summary.classList.add('cad-danger')}return ''}
 if(summary){
  const issue=report.issues[0],parts=[];
  parts.push(report.issueCount?report.issueCount+' anomalie · '+issue.where+' · '+(issue.toleranceConflict?'rischio con tolleranze':issue.conflict?'contatto/intersezione':issue.value.toFixed(3)+' mm, '+(issue.direction==='max'?'massimo':'minimo')+' '+issue.limit+' mm'):'Nessuna anomalia nei controlli eseguiti.');
  if(report.tolerances)parts.push('Controllo con tolleranze dichiarate; quote nominali invariate.');
  if(report.unconfigured.length)parts.push('Limiti mancanti: '+report.unconfigured.length+'.');
  if(report.approximate)parts.push('Archi non ricostruiti: verifica manuale.');
  summary.textContent=parts.join(' ');summary.classList.toggle('cad-danger',!!report.issueCount);
 }
 const {holes,voids,cuts,contour}=report.affected;
 const ring=poly=>`<polygon points="${poly.map(xy).map(p=>p.join(',')).join(' ')}" fill="#dc26261c" stroke="#dc2626" stroke-width="3" stroke-dasharray="6 3"/>`;
 let mark=contour?ring(outline):'';
 for(const i of holes){const h=s.holes[i];if(!h)continue;const poly=h.type==='slot'?G().slotOutline(h):Array.from({length:48},(_,j)=>[h.x+h.r*Math.cos(j*Math.PI*2/48),h.y+h.r*Math.sin(j*Math.PI*2/48)]);mark+=ring(poly);const [x,y]=xy([h.x,h.y]);mark+=`<circle cx="${x}" cy="${y}" r="11" fill="none" stroke="#dc2626" stroke-width="2"/>`}
 for(const i of voids)if(s.cutouts[i])mark+=ring(s.cutouts[i]);
 for(const i of cuts)if(report.cutPolys?.[i])mark+=ring(report.cutPolys[i]);
 return `<g pointer-events="none" aria-label="Anomalie produzione">${mark}</g>`;
}
function draw(){if(!s)return;anchorOrigin();const lockError=resolveEdgeLocks();const svg=$('cadCanvas'),el=$('cadStats'),d=dimensions(),outline=sampled(),validation=G().validate(outline,s.holes,s.cutouts||[]),p=s.pts.map(xy),str=outline.map(xy).map(q=>q.join(',')).join(' ');let svgText=`<defs><pattern id="cadGridPattern" width="${Math.max(1,s.grid*s.scale)}" height="${Math.max(1,s.grid*s.scale)}" patternUnits="userSpaceOnUse"><path d="M ${s.grid*s.scale} 0 L 0 0 0 ${s.grid*s.scale}" fill="none" stroke="#c5d5de" stroke-width=".65"/></pattern></defs><rect width="1000" height="640" fill="#f2f6f8"/>`;
 if(s.gridOn&&s.grid*s.scale>=5)svgText+=`<rect x="0" y="0" width="1000" height="640" fill="url(#cadGridPattern)"/>`;
 svgText+=`<line x1="0" y1="${xy([0,0])[1]}" x2="1000" y2="${xy([0,0])[1]}" stroke="#b0bec7"/><line x1="${xy([0,0])[0]}" y1="0" x2="${xy([0,0])[0]}" y2="640" stroke="#b0bec7"/>`;
 svgText+=`<polygon points="${str}" fill="${validation.ok?'#6dbdce3d':'#f4aaaa60'}" stroke="${validation.ok?'#167c98':'#c94a45'}" stroke-width="2.5" data-fill="1"/>`;
 const notchDetail=s.scale>=2;
 for(let i=0;i<p.length;i++){let a=p[i],b=p[(i+1)%p.length],len=Math.hypot(s.pts[i][0]-s.pts[(i+1)%p.length][0],s.pts[i][1]-s.pts[(i+1)%p.length][1]);svgText+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="16" data-edge="${i}"/>${s.showDimensions&&len*s.scale>65?`<text x="${(a[0]+b[0])/2+6}" y="${(a[1]+b[1])/2-8}" class="cad-dim cad-clickquote" data-edge="${i}">${s.bulges[i]?('R '+round(G().arcGeometry(s.pts[i],s.pts[(i+1)%p.length],s.bulges[i]).radius)+' mm'):(round(len)+' mm')}</text>`:''}`}
 if(s.showDimensions&&s.selected?.type==='hole'){const h=s.holes[s.selected.index],lock=h?.edgePlacement;if(lock){let axis1=lock.axis1;try{if(!axis1){const f=G().edgeFrame(s.pts,s.bulges,lock.first);axis1=Math.abs(f.n[0])>Math.abs(f.n[1])?'x':'y'}}catch{}const axis2=lock.axis2||(axis1==='x'?'y':'x');for(const [index,axis] of [[lock.first,axis1],[lock.second,axis2]])try{const dim=G().edgeDimension(s.pts,s.bulges,index,h,axis,lock.ref),distance=round(G().edgeDistance(s.pts,s.bulges,index,h,lock.ref,axis)),a=xy(dim.start),b=xy(dim.end);svgText+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${axis==='x'?'#2563eb':'#b45309'}" stroke-dasharray="5 3" pointer-events="none"/><text class="cad-dim" style="fill:${axis==='x'?'#2563eb':'#b45309'}" x="${(a[0]+b[0])/2+(axis==='y'?9:0)}" y="${(a[1]+b[1])/2+(axis==='x'?-9:0)}" text-anchor="${axis==='x'?'middle':'start'}" pointer-events="none">${distance} mm (${axis==='x'?'X':'Y'})</text>`}catch{}}}
 svgText+=`<g id="cadEdgeHighlight">${edgeHighlight()}</g>`;
 if(s.showHoles)for(const poly of s.cutouts||[]){svgText+=`<polygon points="${poly.map(xy).map(q=>q.join(',')).join(' ')}" fill="#ffe8d85b" stroke="#b85d2c" stroke-width="2.5"/><text class="cad-dim" x="${xy(poly[0])[0]}" y="${xy(poly[0])[1]-12}">Taglio tecnico · accessorio</text>`}
 for(let i=0;i<s.holes.length;i++){if(!s.showHoles)break;let h=s.holes[i],q=xy([h.x,h.y]),selected=s.selected?.type==='hole'&&s.selected.index===i;let outline=h.type==='slot'?G().slotOutline(h).map(xy):Array.from({length:48},(_,j)=>xy([h.x+h.r*Math.cos(j*Math.PI*2/48),h.y+h.r*Math.sin(j*Math.PI*2/48)]));svgText+=`<polygon points="${outline.map(q=>q.join(',')).join(' ')}" fill="#f2f6f8" stroke="${selected?'#ef7d33':'#d07a3e'}" stroke-width="2" data-hole="${i}"/><circle cx="${q[0]}" cy="${q[1]}" r="6" fill="#d07a3e" data-hole="${i}"/><text class="cad-dim" x="${q[0]+10}" y="${q[1]-10}" pointer-events="none">${h.type==='slot'?'Asola '+h.length+' × ': 'Ø'}${round(h.r*2)}</text>`}
 for(let i=0;i<p.length;i++){
  if(s.derivedTechnicalOutline&&!notchDetail&&s.fittings.some(f=>Math.hypot(f.x-s.pts[i][0],f.y-s.pts[i][1])<75))continue;
  let q=p[i],selected=s.selected?.type==='point'&&s.selected.index===i;svgText+=`<circle data-point="${i}" cx="${q[0]}" cy="${q[1]}" r="${selected?8:6}" fill="${selected?'#16a58f':'white'}" stroke="#0d718c" stroke-width="2"/>${selected||p.length<=12?`<text x="${q[0]+10}" y="${q[1]-10}" class="cad-dim" pointer-events="none">P${i+1}</text>`:''}`}
 for(const [i,fitting] of s.fittings.entries()){
  if(s.fittingId===fitting.id&&fitting.points.length){
   const points=fitting.points.map(([x,y])=>xy([fitting.x+x,fitting.y+y])).join(' ');
   svgText+=`<polygon points="${points}" fill="#f9af6128" stroke="#a45b23" stroke-width="1.8" pointer-events="none"/>`;
  }
  if(notchDetail&&s.fittingId===fitting.id)continue;
  const [x,y]=xy([fitting.x,fitting.y]),selected=fitting.id===s.fittingId;
  svgText+=`<g data-cad-fitting="${String(fitting.id).replace(/[^a-zA-Z0-9_-]/g,'')}" style="cursor:pointer">
  <circle cx="${x}" cy="${y}" r="${selected?11:9}" fill="${selected?'#125c61':'#167c98'}"/>
  <text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="white" font-size="11">${i+1}</text></g>`;
 }
 if(s.patternPreview)for(const h of s.patternPreview.copies){const outline=h.type==='slot'?G().slotOutline(h):Array.from({length:48},(_,j)=>[h.x+h.r*Math.cos(j*Math.PI*2/48),h.y+h.r*Math.sin(j*Math.PI*2/48)]);svgText+=`<polygon points="${outline.map(xy).map(p=>p.join(',')).join(' ')}" fill="#f59e0b33" stroke="${s.patternPreview.ok?'#d97706':'#dc2626'}" stroke-width="2" stroke-dasharray="4 2" pointer-events="none"/>`}
 if(s.pending.length){let pp=s.pending.map(xy);svgText+=`<polyline points="${pp.map(q=>q.join(',')).join(' ')}" stroke="#e59a3a" stroke-width="2" stroke-dasharray="6 4" fill="none"/>`;for(const q of pp)svgText+=`<circle cx="${q[0]}" cy="${q[1]}" r="5" fill="#e59a3a"/>`}
 svgText+=productionOverlay(outline);
 if(!s.showContour)svgText=svgText.replace(/fill="#[a-fA-F0-9]+" stroke="([^"]+)" stroke-width="2.5" data-fill="1"/,'fill="none" stroke="$1" stroke-width="2.5" data-fill="1"');svg.innerHTML=svgText;let ok=validation.ok&&!lockError;setStatus(lockError|| (ok?`Geometria valida · Area netta ${(validation.areaMm2/1e6).toFixed(4)} m² · ${d.w.toFixed(1)} × ${d.h.toFixed(1)} mm`:`Geometria da correggere: ${validation.error}`),!ok);if(el)el.innerHTML=`<div class="cad-data"><span>Vertici</span><b>${s.pts.length}</b><span>Fori / asole</span><b>${s.holes.length}</b><span>Contorni taglio tecnici</span><b>${(s.cutouts||[]).length}</b><span>Area netta</span><b>${ok?(validation.areaMm2/1e6).toFixed(4)+' m²':'—'}</b></div>`;
 $('cadSubtitle').textContent=s.name+' · Unità mm';$('cadHint').textContent=(s.snapMessage?'Snap: '+s.snapMessage+' · ':'')+({select:'Trascina vertici, fori o la sagoma. Doppio clic su un lato per aggiungere un vertice.',poly:'Clicca i vertici in sequenza. Premi Invio o fai doppio clic per chiudere.',vertex:'Clicca un lato per inserirvi un vertice.',hole:'Clicca nel disegno per posizionare un foro Ø24 mm, modificabile a destra.',slot:'Clicca il primo e il secondo punto dell’asse dell’asola.',measure:'Clicca un lato per modificarne la lunghezza.',pan:'Trascina per spostare la vista.'})[s.tool];
 $('cadFitPanel').hidden=!s.fittingId;if($('cadFitPanel').parentElement.classList.contains('cad-tool-with-help'))$('cadFitPanel').parentElement.hidden=!s.fittingId;
 if(snapshot()!==s.initialSnapshot)$('cadSaveState').textContent='Modifiche da salvare';else window.VS.saveState();
 $('cadTools').querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===s.tool));$('cadUndo').disabled=!s.undo.length;$('cadRedo').disabled=!s.redo.length;$('cadApply').disabled=!ok;
 $('cadDimensions').innerHTML=`<div class="cad-two"><label>Larghezza (mm)<input id="cadWidth" type="number" min="1" step="0.001" value="${round(d.w)}"></label><label>Altezza (mm)<input id="cadHeight" type="number" min="1" step="0.001" value="${round(d.h)}"></label></div>`;
 const resizeDimension=(axis,event)=>{
  if(!s.fittings.length)return resize(axis,event.target.value);
  if(snapshot()!==s.initialSnapshot){render();return setStatus('Applica le modifiche alla sagoma prima di cambiare le dimensioni.',true);}
  const {id,fittingId}=s;
  const action=axis==='x'?'resizeWidth':'resizeHeight';
  if(window.VSCADBridge[action](id,event.target.valueAsNumber)){close();window.VS.openCad(id,fittingId);}
  else{render();setStatus('Ridimensionamento non applicato: verifica i vincoli e le lavorazioni.',true);}
 };
 $('cadWidth').onchange=e=>resizeDimension('x',e);
 $('cadHeight').onchange=e=>resizeDimension('y',e);
}
function render(){if($('cadPatternPanel')){$('cadPatternPanel').remove();s.patternPreview=null}draw();props();refreshEdgeHighlight()}
window.VSCAD2D={open,close};
const style=document.createElement('style');style.textContent=`
.cad-card summary{font-weight:700;cursor:pointer}.cad-panel-select{display:flex;gap:7px;align-items:center}.cad-panel-select select{max-width:190px}.cad-header nav{flex-wrap:wrap}body.cad-open{overflow:hidden}.cad-shell{height:100%;display:flex;flex-direction:column;background:#f1f5f7;color:#173440;font:14px system-ui,Arial,sans-serif}.cad-shell *{box-sizing:border-box}#cadRoot{position:fixed;inset:0;z-index:99999}.cad-header{min-height:66px;padding:12px 23px;display:flex;justify-content:space-between;align-items:center;gap:14px;background:#fff;border-bottom:1px solid #dce6ea}.cad-header strong{font-size:20px}.cad-header strong span{color:#098c80}.cad-header small{display:block;font-size:12px;color:#7e909a;margin-top:3px}.cad-header nav,.cad-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cad-shell button{background:#fff;color:#203e49;border:1px solid #cedce2;padding:10px 13px;border-radius:8px;cursor:pointer;font-weight:650}.cad-shell button:hover{background:#eaf7f4}.cad-shell button.active,.cad-shell button.cad-primary{background:#116c72;color:white;border-color:#116c72}.cad-shell button:disabled{opacity:.35;cursor:not-allowed}.cad-tools{background:white;padding:9px 15px;border-bottom:1px solid #e0e8ed;gap:7px;flex-wrap:nowrap;overflow-x:auto;min-height:64px}.cad-tools>*{flex-shrink:0}.cad-tools label{font-size:12px;white-space:nowrap;color:#546b74}.cad-tools select{padding:7px;border:1px solid #ccdbe1;border-radius:6px}.cad-tools input{accent-color:#12877f}.cad-separator{border-left:1px solid #e0e7eb;height:28px;margin:0 6px}.cad-work{display:flex;flex:1;min-height:0;gap:0}.cad-board{position:relative;flex:1;min-width:0;overflow:hidden;padding:14px 16px 58px}.cad-board svg{height:100%;width:100%;touch-action:none;background:#f2f6f8;border:1px solid #d6e3e8;border-radius:12px;cursor:crosshair}.cad-dim{font-size:12px;fill:#3e6172;font-weight:600}.cad-clickquote{cursor:pointer;pointer-events:auto;text-decoration:underline}.cad-clickquote:hover{fill:#078e92}.cad-layer{display:flex!important;align-items:center;gap:8px;font-size:12px!important}.cad-layer input{width:auto!important;margin:0!important}.cad-hint{position:absolute;bottom:61px;left:28px;background:#1c424be6;color:white;padding:9px 13px;border-radius:7px;font-size:12px;max-width:86%}.cad-status{position:absolute;bottom:17px;left:16px;right:16px;padding:10px 14px;background:#e0f3ec;color:#1b6f57;border-radius:7px;font-size:12px}.cad-status.bad{background:#ffebe8;color:#a2352b}.cad-side{width:320px;min-width:275px;background:#fff;overflow:auto;border-left:1px solid #dce6eb;padding:15px;display:flex;flex-direction:column;gap:12px}.cad-card{border:1px solid #dde8ec;border-radius:10px;padding:13px}.cad-card h3{font-size:14px;margin:0 0 12px}.cad-card label{display:block;color:#596e7a;font-size:11px;margin:5px 0}.cad-card input{display:block;width:100%;min-width:0;padding:8px;margin-top:5px;border:1px solid #cddde2;border-radius:6px;color:#173b4a;font-size:13px}.cad-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cad-presets{display:grid;grid-template-columns:1fr 1fr;gap:7px}.cad-presets button{font-size:12px;padding:9px 4px}.cad-note,.cad-muted{font-size:12px;color:#79909b;line-height:1.5}.cad-danger{color:#a52e25!important}.cad-data{display:grid;grid-template-columns:1fr auto;gap:9px;font-size:12px}.cad-data span{color:#607a85}@media(max-width:900px){.cad-side{width:270px;min-width:240px}.cad-tools{gap:4px}.cad-shell button{padding:8px}}@media(max-width:650px){.cad-work{flex-direction:column}.cad-board{min-height:42vh}.cad-side{width:auto;min-width:0;max-height:35vh}.cad-header{padding:8px}.cad-header strong{font-size:15px}.cad-tools{overflow-x:auto;max-height:none}}
.cad-grid-controls{display:flex;align-items:center;gap:12px;padding:5px 10px;background:#f1f6f8;border:1px solid #d9e5e9;border-radius:10px;white-space:nowrap}.cad-grid-controls label{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;color:#315767;margin:0}.cad-grid-step select{min-width:64px;padding:7px 5px;border-radius:7px;background:white}.cad-grid-controls .cad-toggle{cursor:pointer;gap:6px}.cad-grid-controls input[type="checkbox"]{width:16px;height:16px;margin:0;flex-shrink:0}@media(max-width:690px){.cad-grid-controls{gap:7px;padding:4px 7px}.cad-grid-step span{display:none}}
.cad-placement{border-top:1px solid #dce6ea;margin-top:12px;padding-top:12px}.cad-placement h4{margin:0 0 8px;font-size:13px}.cad-place-mode{display:grid;grid-template-columns:1fr 1fr;gap:4px}.cad-place-mode button{font-size:12px;padding:8px 4px}.cad-placement [hidden],#cadXYFields[hidden]{display:none!important}.cad-offset{background:#f3f7f8;border:1px solid #dce6ea;border-radius:8px;padding:8px;margin:7px 0}.cad-offset strong,.cad-offset small{display:block}.cad-offset small{font-size:11px;color:#526b76;margin:3px 0 5px}.cad-edge-row{display:flex;gap:5px;align-items:center}.cad-edge-row select,.cad-placement select{width:100%;min-width:0;padding:7px;border:1px solid #cddde2;border-radius:6px;background:#fff;color:#173b4a;font-size:12px}.cad-edge-row button{flex:none;padding:6px 10px}.cad-mm{display:flex;align-items:center;gap:7px}.cad-mm input{font-size:16px;font-weight:650}.cad-mm span{font-size:12px;color:#526b76}.cad-position-apply{width:100%;margin-top:5px}.cad-place-error{color:#a2352b}.cad-offset-x{border-left:3px solid #2563eb}.cad-offset-x strong{color:#2563eb}.cad-offset-y{border-left:3px solid #b45309}.cad-offset-y strong{color:#b45309}.cad-placement .cad-note{margin:6px 0;font-size:11px} 
.cad-pattern-panel{background:white;border:1px solid #b6d2d7;border-radius:12px;padding:12px;box-shadow:0 3px 12px #16384612}.cad-pattern-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.cad-pattern-head small{display:block;color:#526b76;font-size:11px;margin-top:3px}.cad-pattern-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:12px}.cad-pattern-modes button{font-size:11px;padding:8px 3px}.cad-pattern-panel label{display:block;font-size:12px;margin:8px 0;color:#526b76}.cad-pattern-panel input:not([type=checkbox]),.cad-pattern-panel select{width:100%;padding:8px;border:1px solid #cddde2;border-radius:6px;margin-top:4px}.cad-pattern-panel .cad-two>*{min-width:0}.cad-pattern-ok,.cad-pattern-panel .cad-place-error{font-size:12px;padding:9px;margin:8px 0;background:#eef6f4;border-radius:6px}.cad-pattern-panel .cad-place-error{background:#ffebe8}.cad-pattern-panel .cad-layer{display:flex;align-items:center;gap:6px}
.cad-tool-with-help{display:inline-flex;align-items:center;position:relative;flex-shrink:0}.cad-tool-with-help>.cad-help-info{position:absolute;right:9px;top:50%;transform:translateY(-50%);z-index:1}.cad-tool-with-help[hidden],.cad-help-tooltip[hidden]{display:none!important}.cad-shell .cad-help-info{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0!important;border:1px solid #9db6c0;border-radius:50%;font:700 11px system-ui;color:#416575;background:#fff;cursor:help;flex:none}.cad-shell .cad-help-info:hover,.cad-shell .cad-help-info:focus-visible{color:white;background:#116c72;border-color:#116c72}.cad-help-tooltip{position:fixed;z-index:100002;max-width:min(300px,calc(100vw - 16px));background:#173440;color:#fff;padding:10px 12px;border-radius:8px;font:12px/1.5 system-ui;box-shadow:0 4px 16px #17344033;pointer-events:none}.cad-grid-controls{gap:6px}
`;document.head.appendChild(style);
})();
