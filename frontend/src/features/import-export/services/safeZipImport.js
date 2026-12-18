/** Read classic ZIP archives in memory. Never extract paths or invoke a shell. */
const fail=()=>{throw Error('Invalid or unsupported ZIP archive. Use an unencrypted, non-ZIP64 archive.');};
const utf8=new TextDecoder('utf-8',{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return (crc^0xffffffff)>>>0;}
async function inflate(bytes,expected){
  let stream;
  try{stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}
  catch{throw Error('Compressed ZIP is unavailable in this browser. Use an uncompressed ZIP or select the files directly.');}
  const reader=stream.getReader(),out=new Uint8Array(expected);let offset=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)throw Error('ZIP entry exceeds its declared size.');out.set(value,offset);offset+=value.length;}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(offset!==expected)fail();return out;
}
export async function readZipDocuments(buffer,{maxBytes,maxEntries=200}={}){
  const bytes=new Uint8Array(buffer),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||n>maxBytes||n<22)fail();
  const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
  let end=-1;for(let p=n-22;p>=Math.max(0,n-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===n){end=p;break;}
  if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail();
  const count=u16(end+10),start=u32(end+16),length=u32(end+12);
  if(!count||count>maxEntries||start+length!==end)fail();
  const entries=[],names=new Set(),ranges=[];let total=0,p=start;
  for(let i=0;i<count;i++){
    if(p+46>end||u32(p)!==0x02014b50)fail();
    const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),packed=u32(p+20),size=u32(p+24),nl=u16(p+28),extra=u16(p+30),comment=u16(p+32),attr=u32(p+38),local=u32(p+42);
    if(p+46+nl+extra+comment>end||u16(p+34)||flags&~0x080e||![0,8].includes(method)||[packed,size,local].includes(0xffffffff))fail();
    const raw=bytes.subarray(p+46,p+46+nl),name=utf8.decode(raw),directory=name.endsWith('/');
    const parts=name.replace(/\/$/,'').split('/');
    if(!name||name.length>1024||/[\\:\x00-\x1f\x7f]/.test(name)||parts.some(s=>!s||s==='.'||s==='..')||names.has(name)||((attr>>>16)&0xf000)===0xa000)throw Error('Unsafe or duplicate ZIP entry path.');
    names.add(name);p+=46+nl+extra+comment;
    if(local+30>start||u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method)fail();
    const localName=u16(local+26),offset=local+30+localName+u16(local+28);
    if(offset+packed>start||localName!==nl||!raw.every((b,j)=>bytes[local+30+j]===b))fail();
    if(!(flags&8)&&(u32(local+14)!==crc||u32(local+18)!==packed||u32(local+22)!==size))fail();
    if(method===0&&packed!==size)fail();
    ranges.push([local,offset+packed]);
    if(directory){if(size||(method===0&&packed)||packed>64)fail();continue;}
    if(!/\.(json|ya?ml|txt|curl|sh|bru)$/i.test(name))throw Error('ZIP contains unsupported files. Include only collection JSON, Insomnia YAML, Bruno BRU or cURL text files.');
    total+=size;if(total>maxBytes)throw Error('Expanded ZIP exceeds the import size limit.');
    entries.push({name,method,crc,size,offset,packed});
  }
  if(p!==end||!entries.length)fail();
  ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])fail();
  const documents=[];
  for(const entry of entries){const input=bytes.subarray(entry.offset,entry.offset+entry.packed),data=entry.method===0?input:await inflate(input,entry.size);if(crc32(data)!==entry.crc)throw Error('ZIP entry checksum mismatch.');documents.push({name:entry.name,size:data.length,text:utf8.decode(data)});}
  return documents;
}
