// Only build-owned package data is decoded. Never decompress user response
// bodies, archives, request inputs or script-provided bytes here.
export const MAX_LIBRARY_BYTES=3*1024*1024;
export function decodeLibrarySource(record,inflate){
  if(typeof record==='string')return record;
  if(!record||!Number.isSafeInteger(record.size)||record.size<0||record.size>MAX_LIBRARY_BYTES||typeof record.block!=='string'||record.block.length>MAX_LIBRARY_BYTES*2)throw Error('Invalid sandbox library block');
  const binary=atob(record.block),packed=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)packed[i]=binary.charCodeAt(i);
  // The exact output size is known at build time and checked again here.
  const output=inflate(packed,{out:new Uint8Array(record.size)});
  if(output.byteLength!==record.size)throw Error('Invalid sandbox library size');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(output);
}

// The guest can only request keys in the trusted catalog. Cache once per phase
// and bound even direct/repeated calls to the captured source capability.
export function createLibrarySourceReader(records,cryptoSource,inflate,{deadline=Infinity,now=Date.now,maxReads=128}={}){
  const decoded=new Map();let reads=0;
  return key=>{
    if(typeof key!=='string'||++reads>maxReads||now()>deadline)return undefined;
    if(key!=='crypto-js'&&!Object.hasOwn(records,key))return undefined;
    if(!decoded.has(key))decoded.set(key,decodeLibrarySource(key==='crypto-js'?cryptoSource:records[key],inflate));
    return decoded.get(key);
  };
}
