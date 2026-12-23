// Small, dependency-free ZIP32 store writer. No compression, no paths from users.
const enc=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc32(bytes){let c=0xffffffff;for(const byte of bytes)c=table[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0}
export const packageLimit=24*1024*1024;
export function zipFiles(entries){
 if(!entries.length||entries.length>60)throw Error('Numero di file non valido');
 const names=new Set(),files=[];let total=0,centralSize=0;
 for(const {name,data} of entries){
  if(typeof name!=='string'||!name||name.includes('..')||!/^[-a-zA-Z0-9_.]+(?:\/[-a-zA-Z0-9_.]+)*$/.test(name)||names.has(name))throw Error('Nome file non valido o duplicato');
  names.add(name);const n=enc.encode(name),bytes=typeof data==='string'?enc.encode(data):data instanceof Uint8Array?data:new Uint8Array(data);
  if(n.length>255)throw Error('Nome file troppo lungo');
  const f={n,bytes,crc:crc32(bytes),offset:total};files.push(f);total+=30+n.length+bytes.length;centralSize+=46+n.length;
  if(total+centralSize+22>packageLimit)throw Error('Pacchetto oltre 24 MB: suddividi i documenti');
 }
 const output=new Uint8Array(total+centralSize+22),v=new DataView(output.buffer);
 const u16=(p,x)=>v.setUint16(p,x,true),u32=(p,x)=>v.setUint32(p,x,true);
 let p=0;
 for(const {n,bytes,crc} of files){u32(p,0x04034b50);u16(p+4,20);u16(p+6,0x800);u16(p+12,33);u32(p+14,crc);u32(p+18,bytes.length);u32(p+22,bytes.length);u16(p+26,n.length);output.set(n,p+30);output.set(bytes,p+30+n.length);p+=30+n.length+bytes.length}
 const central=p;
 for(const {n,bytes,crc,offset} of files){u32(p,0x02014b50);u16(p+4,20);u16(p+6,20);u16(p+8,0x800);u16(p+14,33);u32(p+16,crc);u32(p+20,bytes.length);u32(p+24,bytes.length);u16(p+28,n.length);u32(p+42,offset);output.set(n,p+46);p+=46+n.length}
 u32(p,0x06054b50);u16(p+8,files.length);u16(p+10,files.length);u32(p+12,centralSize);u32(p+16,central);return output;
}
// Protect user-controlled labels when opened in spreadsheet software.
const cell=v=>{let s=String(v??'');if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
const csv=rows=>'\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n';
export function productionLists(payload,origin){
 const {project,job,panels}=payload,objects=project.model.objects,byId=new Map(objects.map(o=>[o.id,o]));
 const common=[job.id,project.id,project.revision];
 const paneRows=panels.map((p,i)=>{const o=byId.get(p.id)||{};return [...common,i+1,p.id,p.label,p.kind,o.glass||'',o.finish||'',p.w,p.h,p.d,p.holes,p.cutouts,p.operations.join(' | '),origin+'/#lastra='+encodeURIComponent(job.id)+':'+project.revision+':'+i]});
 const fittings=objects.filter(o=>o.kind==='accessory');
 // One row per physical fitting; side B never creates a duplicate quantity.
 const fittingRows=fittings.map(o=>[...common,o.id,o.technicalCode||'',o.name||'',o.accessoryType||'',o.attachTo||'',o.sharedMount?.panelId||'',o.sharedMount?.config?.sheet?.code||'',1]);
 return [
 {name:'distinta-lastre.csv',data:csv([['Commessa ID','Progetto ID','Revisione','N.','Lastra ID','Descrizione','Tipo','Vetro','Finitura','Larghezza mm','Altezza mm','Spessore mm','Fori/asole','Scassi','Lavorazioni approvate','Link etichetta QR'],...paneRows])},
 {name:'distinta-ferramenta.csv',data:csv([['Commessa ID','Progetto ID','Revisione','Accessorio ID','Codice','Descrizione','Tipo','Collegamento A','Lastra B','Codice lato B','Quantità'],...fittingRows])}
 ];
}
