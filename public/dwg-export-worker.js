/* GPL LibreDWG is loaded as a separate local WASM executable. */
import createModule from '/vendor/dwg-writer/dwg-writer.js';
function geometry(text){
 const lines=text.replace(/\r/g,'').split('\n'), pairs=[];
 for(let i=0;i+1<lines.length;i+=2)pairs.push([Number(lines[i].trim()),lines[i+1].trim()]);
 let section='',entity=null,entities=[],units=null;
 for(let i=0;i<pairs.length;i++){
  const [k,v]=pairs[i];
  if(k===9&&v==='$INSUNITS')units=Number(pairs[i+1]?.[1]);
  if(k===0){
   if(entity)entities.push(entity);entity=null;
   if(v==='SECTION')section=pairs[i+1]?.[1];
   else if(v==='ENDSEC')section='';
   else if(section==='ENTITIES')entity={type:v,groups:[]};
  }else if(entity)entity.groups.push([k,v]);
 }
 if(entity)entities.push(entity);
 if(units!==4||!entities.length)throw Error('Disegno senza unità in millimetri o privo di geometria');
 const number=v=>{const n=Number(v);if(!Number.isFinite(n))throw Error('Quota non valida');return Object.is(n,-0)?0:n};
 const keys=entities.map(({type,groups})=>{
   const one=(k,d)=>groups.find(g=>g[0]===k)?.[1]??d;
   const val=(k,d)=>number(one(k,d));
   const layer=one(8,'0').toUpperCase();
   if(type==='LINE'){
    const a=[val(10),val(20),val(30,0)],b=[val(11),val(21),val(31,0)];
    return JSON.stringify([type,layer,...[a,b].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
   }
   if(type==='CIRCLE')return JSON.stringify([type,layer,val(10),val(20),val(30,0),val(40)]);
   if(type==='LWPOLYLINE'){
    const points=[];
    for(const [k,v] of groups){if(k===10)points.push([number(v),null,0]);else if(k===20&&points.length)points.at(-1)[1]=number(v);else if(k===42&&points.length)points.at(-1)[2]=number(v);}
    if(points.length<2||points.some(p=>p[1]===null))throw Error('Polilinea incompleta');
    return JSON.stringify([type,layer,val(70,0)&1,val(38,0),points]);
   }
   throw Error('Entità non supportata nella verifica DWG: '+type);
 }).sort();
 return JSON.stringify(keys);
}
self.onmessage=async({data})=>{
 try{
  const source=new TextDecoder().decode(data), expected=geometry(source);
  const mod=await createModule({locateFile:name=>'/vendor/dwg-writer/'+name});
  // Build a real DWG document with native CAD entities, not a minimal DXF import.
  const records=JSON.parse(expected).map(key=>{
   const [type,layer,...args]=JSON.parse(key);
   if(!/^[A-Z0-9_]{1,100}$/.test(layer))throw Error('Nome layer non valido');
   if(type==='LINE')return [type,layer,...args.flat()].join(' ');
   if(type==='CIRCLE')return [type,layer,...args].join(' ');
   if(type==='LWPOLYLINE'){const [closed,elevation,points]=args;return [type,layer,closed,elevation,points.length,...points.flat()].join(' ');}
   throw Error('Entità non supportata');
  });
  mod.FS.writeFile('/geometry.txt',records.join('\n')+'\n');
  const code=mod.ccall('vs_dxf_to_dwg','number',[],[]);
  if(code!==0)throw Error('Conversione DWG non riuscita (codice '+code+')');
  const bytes=mod.FS.readFile('/output.dwg');
  if(bytes.length<100||bytes.length>10*1024*1024||new TextDecoder().decode(bytes.slice(0,6))!=='AC1015')throw Error('Formato DWG 2000 non valido');
  const reader=await import('/vendor/libredwg/dist/libredwg-web.js');
  const engine=await reader.LibreDwg.create(new URL('/vendor/libredwg/wasm',self.location.href).href);
  const roundtrip=engine.dwg_write_dxf(bytes);
  if(!roundtrip)throw Error('DWG non rileggibile');
  const actual=geometry(new TextDecoder().decode(roundtrip));
  // Compare full-precision values; tolerate only floating-point serialization noise.
  const comparable=(value)=>typeof value==='number'?Math.round(value*1e9)/1e9:Array.isArray(value)?value.map(comparable):value;
  const signature=s=>JSON.stringify(JSON.parse(s).map(k=>JSON.stringify(comparable(JSON.parse(k)))).sort());
  if(signature(actual)!==signature(expected)){
   const a=JSON.parse(expected),b=JSON.parse(actual);
   throw Error('Controllo DWG non superato. Atteso '+a.length+' entità, letto '+b.length+'. Mancante: '+(a.find(x=>!b.includes(x))||'nessuna').slice(0,240)+'; inatteso: '+(b.find(x=>!a.includes(x))||'nessuno').slice(0,240));
  }
  const result=bytes.slice();
  self.postMessage({ok:true,bytes:result},[result.buffer]);
 }catch(e){self.postMessage({ok:false,error:String(e.message||e)})}
};
