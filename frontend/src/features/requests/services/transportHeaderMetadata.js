/** Local estimates only: never inject these values into an outgoing command.
 * HTTP framing/authority can differ (HTTP/2, proxy, compression, serializers).
 */
const MAX_PREVIEW_BYTES=16*1024*1024;
const KNOWN_MIME=new Set(['application/json','application/ld+json','application/hal+json','application/vnd.api+json','application/xml','text/xml','text/html','text/plain','application/x-www-form-urlencoded','application/octet-stream']);
export function targetAuthority(url){
  try {
    const target=new URL(url);
    if(!['http:','https:'].includes(target.protocol)||target.username||target.password)return null;
    return target.host||null;
  }catch{return null;}
}
const utf8Length=text=>String(text).length<=MAX_PREVIEW_BYTES?new TextEncoder().encode(String(text)).length:null;
function base64Length(value){
  if(typeof value!=='string'||!value||value.length>Math.ceil(MAX_PREVIEW_BYTES/3)*4||value.length%4!==0)return null;
  // Validate alphabet and padding without decoding or copying the file.
  const padding=value.endsWith('==')?2:value.endsWith('=')?1:0;
  for(let i=0;i<value.length-padding;i++){
    const c=value.charCodeAt(i);
    if(!((c>=65&&c<=90)||(c>=97&&c<=122)||(c>=48&&c<=57)||c===43||c===47))return null;
  }
  const size=value.length/4*3-padding;
  return size<=MAX_PREVIEW_BYTES?size:null;
}
export function estimatedBodyLength(command={}){
  if(['GET','HEAD'].includes(String(command.method||'GET').toUpperCase()))return null;
  if(command.bodyMode==='raw'&&command.body)return utf8Length(command.body);
  if(command.bodyMode==='binary')return base64Length(command.fileBase64);
  if(command.bodyMode==='urlencoded'){
    const fields=command.formFields||[];
    if(fields.some(f=>f.base64))return null;
    const pairs=new URLSearchParams();
    for(const field of fields)if(field.key)pairs.append(field.key,String(field.value??''));
    return utf8Length(pairs.toString());
  }
  // Multipart length depends on the serializer's boundary and part headers.
  return null;
}
/** Augment the masked explicit snapshot with last-send estimates and the
 * limited, noncredential native request-builder metadata. Never echo arbitrary
 * response headers or trust them as outgoing request metadata. */
export function completeEffectiveHeaders(explicit,command,response,mode){
  const result=[...explicit];
  const names=new Set(result.map(h=>h.key.toLowerCase()));
  const add=(key,value,source)=>{if(value==null||names.has(key.toLowerCase()))return;names.add(key.toLowerCase());result.push({key,value:String(value),source,masked:false});};
  if(mode==='native'){
    const native=response?.preparedTransportHeaders;
    if(native&&typeof native==='object'){
      const mime=native['content-type'];
      if(typeof mime==='string'&&(KNOWN_MIME.has(mime)||/^multipart\/form-data; boundary=[A-Za-z0-9_.-]{1,200}$/.test(mime)))add('Content-Type',mime,'Native prepared');
      const length=native['content-length'];
      if(typeof length==='string'&&/^\d{1,12}$/.test(length))add('Content-Length',length,'Native prepared');
      for(const [name,key] of [['accept','Accept'],['accept-encoding','Accept-Encoding'],['user-agent','User-Agent']]){
        const value=native[name];
        if(typeof value==='string'&&value.length>0&&value.length<=256&&/^[\x20-\x7e]+$/.test(value))add(key,value,'Native prepared');
      }
    }
  }
  add('Host',targetAuthority(command.url),'Estimated');
  add('Content-Length',estimatedBodyLength(command),'Estimated');
  return result;
}
