// Only build-owned package data is decoded. Never decompress user response
// bodies, archives, request inputs or script-provided bytes here.
export const MAX_LIBRARY_BYTES=3*1024*1024;
export function decodeLibrarySource(record,inflate){
  if(typeof record==='string'){if(record.length>MAX_LIBRARY_BYTES)throw Error('Invalid sandbox library source');return record;}
  if(!record||!Number.isSafeInteger(record.size)||record.size<0||record.size>MAX_LIBRARY_BYTES||typeof record.block!=='string'||record.block.length>MAX_LIBRARY_BYTES*2)throw Error('Invalid sandbox library block');
  let packed;
  if(typeof Uint8Array.fromBase64==='function')packed=Uint8Array.fromBase64(record.block);
  else{
    const binary=atob(record.block);packed=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)packed[i]=binary.charCodeAt(i);
  }
  // The exact output size is known at build time and checked again here.
  const output=inflate(packed,{out:new Uint8Array(record.size)});
  if(output.byteLength!==record.size)throw Error('Invalid sandbox library size');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(output);
}

// Only the generated asset catalog can supply a URL. A module worker cannot
// importScripts(), and synchronous guest require() must not be replayed after
// side effects. This loader is used only by the opt-in split build.
export function readLibraryAsset(record,{base=globalThis.location?.href,createRequest=()=>new XMLHttpRequest()}={}){
  if(!base||typeof record?.asset!=='string'||!Number.isSafeInteger(record.chars)||record.chars<1||record.chars>MAX_LIBRARY_BYTES*6+128)throw Error('Invalid sandbox library asset');
  const origin=new URL(base),url=new URL(record.asset,origin);
  const sameOrigin=url.protocol===origin.protocol&&url.host===origin.host;
  if(!sameOrigin||!['http:','https:','tauri:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||!/(?:^|\/)sandbox-lib-[A-Za-z0-9_-]+\.json$/.test(url.pathname))throw Error('Invalid sandbox library asset URL');
  const xhr=createRequest();
  xhr.open('GET',url.href,false);
  xhr.send();
  if(xhr.status!==200||(xhr.responseURL&&new URL(xhr.responseURL).href!==url.href)||typeof xhr.responseText!=='string'||xhr.responseText.length!==record.chars)throw Error('Sandbox library asset could not be loaded');
  return JSON.parse(xhr.responseText);
}

// The guest caches package exports itself. Retain only the most recently
// decoded source, never every inflated library for the entire script phase.
// Unknown names, expired deadlines and excessive calls still fail closed.
export function createLibrarySourceReader(records,cryptoSource,inflate,{deadline=Infinity,now=Date.now,maxReads=128,loadAsset=readLibraryAsset}={}){
  let lastKey,lastSource,reads=0;
  return key=>{
    if(typeof key!=='string'||++reads>maxReads||now()>deadline)return undefined;
    if(key!=='crypto-js'&&!Object.hasOwn(records,key))return undefined;
    if(key===lastKey)return lastSource;
    lastKey=lastSource=undefined;
    let record=key==='crypto-js'?cryptoSource:records[key];
    if(record&&typeof record==='object'&&Object.hasOwn(record,'asset'))record=loadAsset(record);
    const source=decodeLibrarySource(record,inflate);
    if(now()>deadline)return undefined;
    lastKey=key;lastSource=source;
    return source;
  };
}
