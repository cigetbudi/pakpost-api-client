/** PakPost portable encrypted backup v1. Fixed algorithms and bounded sizes.
 * Header = magic (8), kind (1), salt (16), IV (12); authenticated by AES-GCM.
 * Never writes passwords, keys, plaintext backups or credentials to storage.
 */
const MAGIC=new TextEncoder().encode('PAKBAK01');
const HEADER=37,TAG=16,ITERATIONS=600000,MAX=32*1024*1024;
function bounded(maxBytes){if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX)throw Error('Invalid backup size limit');return maxBytes;}
function cryptoApi(){const c=globalThis.crypto;if(!c?.subtle||!c.getRandomValues)throw Error('Encrypted backups require Web Crypto in a secure context.');return c;}
async function key(c,password,salt,usage){
  if(typeof password!=='string'||password.length<12||password.length>1024)throw Error('Use a password of 12–1024 characters.');
  const raw=new TextEncoder().encode(password);
  try{
    const base=await c.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);
    return await c.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},base,{name:'AES-GCM',length:256},false,[usage]);
  }finally{raw.fill(0);}
}
export async function encryptBackup(blob,password,{maxBytes=MAX,kind='json'}={}){
  const limit=bounded(maxBytes);
  if(!blob||!Number.isSafeInteger(blob.size)||blob.size<1||blob.size>limit)throw Error('Export exceeds the Local import size limit. Select fewer items.');
  if(!['json','zip'].includes(kind))throw Error('Unsupported backup format');
  const c=cryptoApi(),header=new Uint8Array(HEADER);header.set(MAGIC);header[8]=kind==='zip'?2:1;
  c.getRandomValues(header.subarray(9,25));c.getRandomValues(header.subarray(25,37));
  const secret=await key(c,password,header.slice(9,25),'encrypt');
  const plain=new Uint8Array(await blob.arrayBuffer());
  try{
    const encrypted=await c.subtle.encrypt({name:'AES-GCM',iv:header.slice(25,37),additionalData:header,tagLength:128},secret,plain);
    return new Blob([header,encrypted],{type:'application/octet-stream'});
  }finally{plain.fill(0);}
}
export async function decryptBackup(blob,password,{maxBytes=MAX}={}){
  const limit=bounded(maxBytes);
  if(!blob||!Number.isSafeInteger(blob.size)||blob.size<=HEADER+TAG||blob.size>limit+HEADER+TAG)throw Error('Invalid or oversized encrypted backup.');
  const c=cryptoApi(),bytes=new Uint8Array(await blob.arrayBuffer()),header=bytes.slice(0,HEADER);
  if(!MAGIC.every((value,i)=>header[i]===value)||![1,2].includes(header[8]))throw Error('Unsupported PakPost encrypted backup.');
  const secret=await key(c,password,header.slice(9,25),'decrypt');
  let plain;
  try{plain=await c.subtle.decrypt({name:'AES-GCM',iv:header.slice(25,37),additionalData:header,tagLength:128},secret,bytes.subarray(HEADER));}
  catch{throw Error('Incorrect password or damaged backup.');}
  const decoded=new Uint8Array(plain);
  try{return new File([decoded],header[8]===2?'restored-pakpost.zip':'restored-pakpost.json',{type:header[8]===2?'application/zip':'application/json'});}
  finally{decoded.fill(0);}
}
