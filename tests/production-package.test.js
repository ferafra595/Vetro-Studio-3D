import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32} from 'node:zlib';
import {zipFiles,productionLists,packageLimit} from '../production-package.js';

test('ZIP32 headers, central directory, CRC, unique names and size bounds',()=>{
 const entries=[{name:'documenti/a.dxf',data:new Uint8Array([0,255,1])},{name:'manifest.json',data:'{"ok":true}'}];
 const b=Buffer.from(zipFiles(entries)),end=b.length-22;
 assert.equal(b.readUInt32LE(end),0x06054b50);assert.equal(b.readUInt16LE(end+10),2);
 let p=b.readUInt32LE(end+16);
 for(const entry of entries){
  assert.equal(b.readUInt32LE(p),0x02014b50);const size=b.readUInt32LE(p+24),n=b.readUInt16LE(p+28),offset=b.readUInt32LE(p+42);
  assert.equal(b.subarray(p+46,p+46+n).toString(),entry.name);assert.equal(b.readUInt32LE(offset),0x04034b50);
  const bytes=b.subarray(offset+30+n,offset+30+n+size);assert.deepEqual(bytes,Buffer.from(entry.data));assert.equal(b.readUInt32LE(p+16),crc32(bytes));p+=46+n;
 }
 assert.equal(p,end);assert.throws(()=>zipFiles([{name:'../bad',data:'x'}]));assert.throws(()=>zipFiles([entries[0],entries[0]]));assert.throws(()=>zipFiles([{name:'large',data:new Uint8Array(packageLimit)}]),/24 MB/);
});
test('technical lists count shared fitting once, reference both sides and protect formulas',()=>{
 const payload={project:{id:'proj',revision:4,model:{objects:[{id:'a',kind:'glass',glass:'clear'},{id:'b',kind:'glass'},{id:'h',kind:'accessory',name:'=1+1',attachTo:'a',sharedMount:{panelId:'b',config:{sheet:{code:'B'}}}}]}},job:{id:'job'},panels:['a','b'].map(id=>({id,label:id,kind:'glass',w:1000,h:1200,d:10,holes:1,cutouts:0,operations:['foratura','controllo']}))};
 const [glass,fittings]=productionLists(payload,'https://example.test');
 assert.match(glass.data,/#lastra=job:4:1/);assert.match(glass.data,/"1000";"1200";"10"/);assert.equal(fittings.data.trim().split('\r\n').length,2);assert.match(fittings.data,/"'=1\+1"/);assert.match(fittings.data,/"a";"b";"B";"1"/);
});
