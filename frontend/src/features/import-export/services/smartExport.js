import {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName} from './exportFormats.js';
import {collectionImportFileLimit} from './importLimits.js';
// Classic stored ZIP, no compression dependency, no filesystem paths.
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
const crc32=bytes=>{let n=0xffffffff;for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];return (n^0xffffffff)>>>0;};
export function storedZip(entries,{maxBytes=32*1024*1024}={}){
  if(!entries.length||entries.length>200)throw Error('Choose 1–200 export documents.');
  let offset=0,centralLength=0;const local=[],central=[],names=new Set();
  for(const entry of entries){
    if(!/^[a-zA-Z0-9_.-]+\.json$/.test(entry.name)||names.has(entry.name))throw Error('Invalid or duplicate export name');
    names.add(entry.name);const name=encoder.encode(entry.name),data=encoder.encode(entry.text),crc=crc32(data);
    const l=new Uint8Array(30),c=new Uint8Array(46),lv=new DataView(l.buffer),cv=new DataView(c.buffer);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
    local.push(l,name,data);central.push(c,name);offset+=l.length+name.length+data.length;centralLength+=c.length+name.length;
    if(offset+centralLength+22>maxBytes)throw Error('Export ZIP exceeds the current Local import size limit; select fewer documents.');
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralLength,true);v.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
export function createSmartExport({collections=[],environments=[],format='postman',includeSecrets=false}){
  const entries=[];
  function add(name,kind,doc){entries.push({name:`${entries.length+1}-${exportFileName(name,format,kind)}`,text:JSON.stringify(doc,null,2)+'\n'});}
  for(const c of collections)add(c.name,'collection',exportCollectionByFormat(c.requests||[],{name:c.name,format,includeSecrets,localCollection:c}));
  for(const e of environments)add(e.name,'environment',exportEnvironmentByFormat(e,{format,includeSecrets}));
  if(!entries.length)throw Error('Select collections or environments to export.');
  if(entries.length===1)return {filename:entries[0].name,blob:new Blob([entries[0].text],{type:'application/json'})};
  return {filename:'pakpost-mixed-export.zip',blob:storedZip(entries,{maxBytes:collectionImportFileLimit('local')})};
}
