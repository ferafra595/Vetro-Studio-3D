/* Local DWG conversion. The dedicated worker keeps the UI responsive. */
export async function exportDwg(dxf) {
  const bytes=new TextEncoder().encode(dxf);
  if(!bytes.length||bytes.length>12*1024*1024)throw Error('DXF vuoto o troppo grande');
  // Pages may serve its HTML fallback for a missing static file.
  const [js,wasm]=await Promise.all(['/vendor/dwg-writer/dwg-writer.js','/vendor/dwg-writer/dwg-writer.wasm'].map(url=>fetch(url,{method:'HEAD',cache:'no-cache'})));
  if(!js.ok||!wasm.ok||!/javascript|ecmascript/i.test(js.headers.get('content-type')||'')||!/application\/wasm|application\/octet-stream/i.test(wasm.headers.get('content-type')||''))throw Error('Esportazione DWG non ancora pubblicata. Il DXF resta disponibile.');
  const worker=new Worker('/dwg-export-worker.js',{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Conversione DWG scaduta: usa il DXF')),120000);
      const finish=(fn,value)=>{clearTimeout(timer);fn(value)};
      worker.onmessage=({data})=>data.ok?finish(resolve,new Blob([data.bytes],{type:'application/acad'})):finish(reject,Error(data.error));
      worker.onerror=e=>finish(reject,Error('Errore motore DWG locale: '+(e.message||'caricamento WebAssembly non riuscito')));
      worker.postMessage(bytes,[bytes.buffer]);
    });
  } finally {worker.terminate()}
}
