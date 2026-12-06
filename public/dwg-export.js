/* Local DWG conversion. The dedicated worker keeps the UI responsive. */
export async function exportDwg(dxf) {
  const bytes=new TextEncoder().encode(dxf);
  if(!bytes.length||bytes.length>12*1024*1024)throw Error('DXF vuoto o troppo grande');
  const worker=new Worker('/dwg-export-worker.js',{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Conversione DWG scaduta: usa il DXF')),120000);
      const finish=(fn,value)=>{clearTimeout(timer);fn(value)};
      worker.onmessage=({data})=>data.ok?finish(resolve,new Blob([data.bytes],{type:'application/acad'})):finish(reject,Error(data.error));
      worker.onerror=()=>finish(reject,Error('Motore DWG locale non disponibile: usa il DXF'));
      worker.postMessage(bytes,[bytes.buffer]);
    });
  } finally {worker.terminate()}
}
