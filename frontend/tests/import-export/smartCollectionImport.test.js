import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {prepareCollectionImport} from '../../src/features/import-export/services/smartCollectionImport.js';
import {readZipDocuments} from '../../src/features/import-export/services/safeZipImport.js';
import {collectionImportSources} from '../../src/features/import-export/services/storageScope.js';
const file=(name,text)=>{const blob=new Blob([text]);return {name,size:blob.size,text:()=>blob.text(),arrayBuffer:()=>blob.arrayBuffer()};};
const postman=(name,count=1)=>JSON.stringify({info:{name},item:Array.from({length:count},(_,i)=>({name:`Request ${i}`,request:{method:'GET',url:'https://example.test'}}))});
function zip(entries){
  let offset=0;const body=[],central=[];
  for(const {name,text,method=0,declaredSize,corrupt=false} of entries){
    const raw=Buffer.from(text),packed=method===8?deflateRawSync(raw):raw,path=Buffer.from(name),size=declaredSize??raw.length;
    let crc=0xffffffff;for(const b of raw){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;if(corrupt)crc^=1;crc>>>=0;
    const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(size,22);l.writeUInt16LE(path.length,26);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(path.length,28);c.writeUInt32LE(offset,42);
    body.push(l,path,packed);central.push(c,path);offset+=l.length+path.length+packed.length;
  }
  const directory=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(directory.length,12);e.writeUInt32LE(offset,16);
  return Buffer.concat([...body,directory,e]);
}
test('multiple formats become one prepared batch without executing scripts',async()=>{
  const r=await prepareCollectionImport([file('a.json',postman('A',2)),file('b.curl','curl https://example.test')],'local');
  assert.equal(r.totalRequests,3);assert.equal(r.totalCollections,2);assert.equal(collectionImportSources(r.parsed).length,2);assert.deepEqual(r.report.map(x=>x.format),['Postman','cURL']);
});
test('aggregate destination budget and file count are checked before returning data',async()=>{
  await assert.rejects(prepareCollectionImport([file('a.json',postman('A',150)),file('b.json',postman('B',51))],'workspace'),/maximum 200 requests across/);
  const local=await prepareCollectionImport([file('a.json',postman('A',150)),file('b.json',postman('B',51))],'local',{desktop:true});assert.equal(local.totalRequests,201);
  await assert.rejects(prepareCollectionImport(Array.from({length:201},()=>file('a.curl','curl https://example.test')),'local'),/Choose 1/);
});
test('a bad file rejects the entire batch and session/environment cannot be silently converted',async()=>{
  await assert.rejects(prepareCollectionImport([file('a.json',postman('A')),file('b.json','not json')],'local'),/b.json: Invalid JSON/);
  await assert.rejects(prepareCollectionImport(file('env.json','{}'),'local'),/env.json/);
});
test('stored and deflated ZIP import with nested paths and CRC verification',async()=>{
  const archive=zip([{name:'api/a.json',text:postman('A')},{name:'api/b.json',text:postman('B',2),method:8}]);
  const result=await prepareCollectionImport(file('batch.zip',archive),'local');assert.equal(result.totalRequests,3);assert.equal(result.report[1].name,'batch.zip / api/b.json');
});
test('ZIP rejects traversal, duplicate paths, nested archives, invalid CRC and malformed archive',async()=>{
  for(const name of ['../a.json','a/../../b.json','/a.json','C:/a.json','a\\b.json','a.zip'])await assert.rejects(readZipDocuments(zip([{name,text:'{}'}]),{maxBytes:4096}));
  await assert.rejects(readZipDocuments(zip([{name:'a.json',text:'{}'},{name:'a.json',text:'{}'}]),{maxBytes:4096}),/duplicate/);
  await assert.rejects(readZipDocuments(zip([{name:'a.json',text:'{}',corrupt:true}]),{maxBytes:4096}),/checksum/);
  await assert.rejects(readZipDocuments(Buffer.alloc(22),{maxBytes:4096}));
});
test('ZIP expanded size and actual inflate output cannot exceed budget',async()=>{
  await assert.rejects(readZipDocuments(zip([{name:'a.json',text:'a'.repeat(4096),method:8}]),{maxBytes:512}),/Expanded ZIP/);
  await assert.rejects(readZipDocuments(zip([{name:'a.json',text:'a'.repeat(1000),method:8,declaredSize:1}]),{maxBytes:4096}),/declared size/);
});
