import {createBrunoNativeEntries,exportBrunoNativeEnvironment} from './brunoNative.js';
import {serializeExportDocument,exportDocumentMime} from './exportDocument.js';
import {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName} from './exportFormats.js';
import {collectionImportFileLimit} from './importLimits.js';
// Classic stored ZIP, no compression dependency, no filesystem paths.
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
const crc32=bytes=>{let n=0xffffffff;for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];return (n^0xffffffff)>>>0;};
export function storedZip(entries,{maxBytes=32*1024*1024,nativePaths=false}={}){
  if(!entries.length||entries.length>200)throw Error('Choose 1–200 export documents.');
  let offset=0,centralLength=0;const local=[],central=[],names=new Set();
  for(const entry of entries){
    const nameValid=nativePaths
      ? typeof entry.name==='string'&&entry.name.length<=1024&&!/[\\:\x00-\x1f\x7f]/.test(entry.name)&&entry.name.split('/').every(s=>s&&s!=='.'&&s!=='..')&&/\.(json|bru)$/i.test(entry.name)
      : /^[a-zA-Z0-9_.-]+\.(?:json|ya?ml)$/.test(entry.name);
    if(!nameValid||names.has(entry.name))throw Error('Invalid or duplicate export name');
    names.add(entry.name);const name=encoder.encode(entry.name),data=encoder.encode(entry.text),crc=crc32(data);
    const l=new Uint8Array(30),c=new Uint8Array(46),lv=new DataView(l.buffer),cv=new DataView(c.buffer);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);if(nativePaths)lv.setUint16(6,0x0800,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);if(nativePaths)cv.setUint16(8,0x0800,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
    local.push(l,name,data);central.push(c,name);offset+=l.length+name.length+data.length;centralLength+=c.length+name.length;
    if(offset+centralLength+22>maxBytes)throw Error('Export ZIP exceeds the current Local import size limit; select fewer documents.');
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralLength,true);v.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
export function downloadSmartExport(result){
  const href=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=href;a.download=result.filename;a.click();setTimeout(()=>URL.revokeObjectURL(href),1500);
}
export function createSmartExport({collections=[],environments=[],format='postman',includeSecrets=false,nativeEnvironmentZip=false}){
  if(format==='bruno-native'){
    if(collections.length>1)throw Error('Select one native Bruno collection per ZIP; environments may be included.');
    if(!collections.length&&!environments.length)throw Error('Select a collection or environment.');
    if(!collections.length&&environments.length===1&&!nativeEnvironmentZip){
      const env=environments[0];return {filename:exportFileName(env.name,'bruno-native','environment'),blob:new Blob([exportBrunoNativeEnvironment(env,{includeSecrets})],{type:'text/plain;charset=utf-8'})};
    }
    const entries=createBrunoNativeEntries(collections[0],environments,{includeSecrets});
    return {filename:exportFileName(collections[0]?.name||'Bruno environments','bruno-native'),blob:storedZip(entries,{nativePaths:true,maxBytes:collectionImportFileLimit('local')})};
  }
  const entries=[];
  function add(name,kind,doc){const filename=`${entries.length+1}-${exportFileName(name,format,kind)}`;entries.push({name:filename,text:serializeExportDocument(doc,filename)});}
  for(const c of collections)add(c.name,'collection',exportCollectionByFormat(c.requests||[],{name:c.name,format,includeSecrets,localCollection:c}));
  for(const e of environments)add(e.name,'environment',exportEnvironmentByFormat(e,{format,includeSecrets}));
  if(!entries.length)throw Error('Select collections or environments to export.');
  if(entries.length===1)return {filename:entries[0].name,blob:new Blob([entries[0].text],{type:exportDocumentMime(entries[0].name)})};
  return {filename:'pakpost-mixed-export.zip',blob:storedZip(entries,{maxBytes:collectionImportFileLimit('local')})};
}
