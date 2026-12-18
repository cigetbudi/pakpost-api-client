import {setHeader} from './generatedHeaders.js';
import {resolveVars} from './requestVariableResolution.js';
const METHODS=new Set(['GET','HEAD','OPTIONS','POST','PUT','PATCH','DELETE']);
const HEADER=/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const MAX_SIZE=1024*1024;
const encoder=new TextEncoder();
const withinBytes=(value,max)=>typeof value==='string'&&value.length<=max&&encoder.encode(value).byteLength<=max;
const forbidden=/^(?:host|content-length|connection|transfer-encoding|proxy-.*|upgrade|keep-alive|te|trailer)$/i;
export function scriptHttpCommand(config,origin){
  if(!config||typeof config!=='object'||!withinBytes(config.url,8192))throw Error('Invalid script HTTP request');
  const url=new URL(config.url);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.origin!==origin)throw Error('Script HTTP requests must use the approved request origin');
  const method=String(config.method||'GET').toUpperCase();if(!METHODS.has(method))throw Error('Unsupported script HTTP method');
  const headers={};let headerBytes=0;const source=config.header??config.headers??{};
  const entries=typeof source==='string'?source.split(/\r?\n/).filter(Boolean).map(line=>{const i=line.indexOf(':');if(i<1)throw Error('Invalid script HTTP header');return [line.slice(0,i).trim(),line.slice(i+1).trim()];}):Array.isArray(source)?source.filter(x=>!x.disabled).map(x=>[x.key,x.value]):Object.entries(source);
  if(entries.length>100)throw Error('Script HTTP header quota exceeded');
  for(const [key,value] of entries){if(typeof key!=='string'||!HEADER.test(key)||forbidden.test(key)||/[\r\n\0]/.test(String(value))||!withinBytes(String(value),8192)||!withinBytes(key,256)||(headerBytes+=encoder.encode(key+String(value)).byteLength)>32768)throw Error('Invalid script HTTP header');setHeader(headers,key,String(value));}
  const input=config.body;let body='',bodyMode='none',contentType=null,formFields=[];
  if(input!==undefined&&input!==null&&!['GET','HEAD'].includes(method)){
    const mode=typeof input==='string'?'raw':input.mode;
    if(mode==='raw'){
      body=typeof input==='string'?input:input.raw;if(!withinBytes(body,MAX_SIZE))throw Error('Invalid script HTTP raw body');
      bodyMode='raw';contentType=Object.entries(headers).find(([k])=>k.toLowerCase()==='content-type')?.[1]||'text/plain';
    }else if(mode==='urlencoded'&&Array.isArray(input.urlencoded)){
      bodyMode='urlencoded';contentType='application/x-www-form-urlencoded';formFields=input.urlencoded.filter(x=>!x.disabled).map(x=>({key:String(x.key),value:String(x.value??''),fileName:null,base64:null,contentType:null}));
      if(formFields.length>100||!withinBytes(JSON.stringify(formFields),MAX_SIZE))throw Error('Script HTTP form quota exceeded');
      for(const key of Object.keys(headers))if(key.toLowerCase()==='content-type')delete headers[key];
    }else throw Error('Only raw and URL-encoded script HTTP bodies are supported');
  }
  return {method,url:url.toString(),headers,body,bodyMode,contentType,formFields,fileName:null,fileBase64:null};
}
export function scriptRequestOrigin(url,variables){
  try{const parsed=new URL(resolveVars(url,variables).value);return ['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password?parsed.origin:null;}catch{return null;}
}
export function scriptHttpResponse(response){
  if(!response||response.truncated||!withinBytes(response.body,MAX_SIZE))throw Error('Script HTTP response exceeds 1 MiB or is unavailable');
  return {statusCode:response.statusCode,elapsedMs:response.elapsedMs,reasonPhrase:response.reasonPhrase??response.statusText??'',body:response.body,headers:Object.fromEntries(Object.entries(response.headers||{}).filter(([k])=>k.toLowerCase()!=='set-cookie'))};
}

// Permission is scoped to a single Send. No implicit wildcard or redirects to
// another origin are authorized by this decision. The transport still enforces its own policies.
export function scriptHttpOriginPolicy(initialOrigin,authorizeAdditional=()=>false){
  const approved=new Set(initialOrigin?[initialOrigin]:[]),denied=new Set();
  return config=>{
    if(!config||!withinBytes(config.url,8192))throw Error('Invalid script HTTP request');
    const url=new URL(config.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid script HTTP destination');
    if(!approved.has(url.origin)){
      if(denied.has(url.origin)||approved.size>=5||!authorizeAdditional(url.origin)){denied.add(url.origin);throw Error('Script HTTP requests must use an approved request origin');}
      approved.add(url.origin);
    }
    return scriptHttpCommand(config,url.origin);
  };
}
