// Documentation snapshot of the transport command, not a wire capture.
// Never retain binary/file bytes, auth configuration, or known credential values.
import {isCredentialName} from './credentialPolicy.js';
import {exampleSnapshotUrl} from './exampleSnapshotUrl.js';
import {toPostmanUrl} from './postmanUrl.js';
import {resolveVars} from './requestVariableResolution.js';
const REDACTED='[REDACTED]';
const sensitive=(name,custom='')=>isCredentialName(name,custom)||/token|secret|password|passwd|authorization|cookie|credential|signature|api[-_]?key|private[-_]?key/i.test(String(name));
const bounded=(value,n)=>String(value??'').slice(0,n);
const modes=new Set(['raw','none','urlencoded','multipart','binary']);
const methods=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
function redactBody(text,custom){
  // Preserve original formatting if no known sensitive field is present.
  if(!text)return '';
  try{const data=JSON.parse(text);let changed=false;
    const pending=[data];while(pending.length){const value=pending.pop();if(!value||typeof value!=='object')continue;for(const key of Object.keys(value)){
      if(sensitive(key,custom)){value[key]=REDACTED;changed=true;}else if(value[key]&&typeof value[key]==='object')pending.push(value[key]);
    }}return changed?JSON.stringify(data,null,2):text;
  }catch{return text;}
}
export function sanitizeRequestExampleSnapshot(value,custom=''){
  if(!value||typeof value!=='object'||!methods.has(value.method)||!modes.has(value.bodyMode))return null;
  const parsed=exampleSnapshotUrl(value.url);if(!parsed)return null;
  const url=parsed.parsed;
  for(const key of new Set(url.searchParams.keys()))if(sensitive(parsed.restore(key),custom)){
    const replaced=new URLSearchParams();for(const [k,v] of url.searchParams)replaced.append(k,k===key?REDACTED:v);url.search=replaced.toString();
  }
  const safeUrl=parsed.render();if(safeUrl.length>8192)return null;
  const headers=Object.fromEntries(Object.entries(value.headers||{}).slice(0,100).filter(([k])=>/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,200}$/.test(k)).map(([k,v])=>[k,sensitive(k,custom)?REDACTED:bounded(v,2048)]));
  const fields=Array.isArray(value.formFields)?value.formFields.slice(0,100).map(field=>({key:bounded(field?.key,200),value:field?.fileName||field?.base64?null:sensitive(field?.key,custom)?REDACTED:bounded(field?.value,4096),fileName:bounded(field?.fileName,255)||null})):[];
  const rawBody=value.bodyMode==='raw'?String(value.body??''):'';
  const body=rawBody.length<=64000?redactBody(rawBody,custom):'';
  // Oversized snapshots are explicitly marked, not silently presented as complete.
  let truncated=!!value.truncated||rawBody.length>64000||body.length>64000||Object.keys(value.headers||{}).length>100||Object.values(value.headers||{}).some(v=>String(v??'').length>2048)||(value.formFields||[]).length>100||Array.isArray(value.formFields)&&value.formFields.some(f=>String(f?.value??'').length>4096||String(f?.key??'').length>200||String(f?.fileName??'').length>255);
  let result={method:value.method,url:safeUrl,headers,bodyMode:value.bodyMode,body:body.length>64000?'':body,contentType:bounded(value.contentType,200),formFields:fields,fileName:bounded(value.fileName,255),truncated,...(['imported','openapi'].includes(value.source)?{source:value.source}:{})};
  if(JSON.stringify(result).length>96000){result={...result,body:'',formFields:[],truncated:true};}
  if(JSON.stringify(result).length>96000){result={...result,headers:{},truncated:true};}
  return result;
}
export function captureRequestExample(command,auth={},vars={}){
  let custom='';if(auth?.authType==='apiKey'){try{custom=resolveVars(auth.apiKeyName,vars).value;}catch{custom=String(auth.apiKeyName||'');}}
  try{return sanitizeRequestExampleSnapshot(command,custom);}catch{return null;}
}
export function postmanExampleRequest(snapshot){
  const s=sanitizeRequestExampleSnapshot(snapshot);if(!s)return null;
  const request={method:s.method,header:Object.entries(s.headers).map(([key,value])=>({key,value,type:'text'})),url:toPostmanUrl(s.url),description:(s.source==='openapi'?'OpenAPI contract example, not a recorded request.':s.source==='imported'?'Imported request example (not a wire capture).':'Captured request snapshot (known credentials redacted; not a wire capture).')+(s.truncated?' Snapshot incomplete.':'')};
  if(s.bodyMode==='raw')request.body={mode:'raw',raw:s.body,options:{raw:{language:s.contentType.includes('json')?'json':s.contentType.includes('xml')?'xml':s.contentType.includes('html')?'html':'text'}}};
  if(s.bodyMode==='urlencoded'||s.bodyMode==='multipart')request.body={mode:s.bodyMode==='multipart'?'formdata':'urlencoded',[s.bodyMode==='multipart'?'formdata':'urlencoded']:s.formFields.map(f=>f.fileName?{key:f.key,type:'file',src:f.fileName}:{key:f.key,type:'text',value:f.value??''})};
  if(s.bodyMode==='binary')request.body={mode:'file',file:{src:s.fileName}};
  return request;
}
