import {estimatedBodyLength,targetAuthority} from './transportHeaderMetadata.js';
import {bodyFormat,languageFromMime} from './requestBodyFormats.js';
import {resolveVars} from './requestVariableResolution.js';
import {stripJsonComments} from './jsonComments.js';
import {authorizationHeaderPreview} from './authorizationHeaderPreview.js';

export const headerName=key=>String(key??'').trim().toLowerCase();
/** Last enabled value wins; disabled rows do not override an enabled row. */
export function uniqueHeaders(entries=[]){
  const byName=new Map();
  for(const [key,value] of entries){const name=headerName(key);if(name)byName.set(name,[key,value]);}
  return Object.fromEntries(byName.values());
}
export function setHeader(headers,key,value){
  for(const previous of Object.keys(headers))if(headerName(previous)===headerName(key))delete headers[previous];
  // Define an own property, including for names such as __proto__.
  Object.defineProperty(headers,key,{value,writable:true,enumerable:true,configurable:true});
}
const matching=(rows,name,vars)=>rows.filter(r=>headerName(resolveVars(r?.key,vars,false).value)===name);
/** Shared raw MIME policy: explicit enabled row > explicit disabled row > body default. */
export function rawContentType(headers,rows,vars,format){
  const key=Object.keys(headers).find(k=>headerName(k)==='content-type');
  if(key!==undefined)return {value:headers[key],source:'Configured'};
  if(matching(rows||[],'content-type',vars).some(r=>r.enabled===false))return {value:null,source:'Disabled'};
  return {value:bodyFormat(format).mime,source:'Generated'};
}
/** Only metadata in this preview. No resolved credential, body bytes or URL is retained. */
export function generatedHeaderPreview({rows=[],auth={},method='GET',format='none',body='',binaryFile={},url='',formFields=[],variables={},interceptorMode,nativeVersion}={}){
  const authPreview=authorizationHeaderPreview(auth);
  const authorization=authPreview?[{...authPreview,source:'Authorization',description:'Generated from Authorization'}]:[];
  const fmt=bodyFormat(format);
  const manual=new Set(rows.filter(r=>r.enabled!==false&&r.key?.trim()).map(r=>headerName(resolveVars(r.key,variables,false).value)));
  const authKey=authPreview?headerName(resolveVars(authPreview.key,variables,false).value):'';
  const explicit=key=>manual.has(headerName(key))||authKey===headerName(key);
  const generated=[];
  const add=(key,value,description,transportManaged=false,source=transportManaged?'Transport':'Body')=>{if(!explicit(key))generated.push({key,value,description,source,transportManaged});};
  const bodyAllowed=!['GET','HEAD'].includes(String(method).toUpperCase());
  let raw=fmt.mode==='raw'?String(body??''):'';
  let validPreviewBody=true;
  // Preview must not crash the editor while a JSON comment is being typed.
  if(fmt.mode==='raw'&&languageFromMime(format)==='json'){try{raw=stripJsonComments(raw);}catch{validPreviewBody=false;/* validation on Send */}}
  const resolvedBody=resolveVars(raw,variables,false);
  const hasRaw=!!resolvedBody.value;
  if(fmt.mode==='raw'&&hasRaw){
    const mime=rawContentType({},rows,variables,format);
    if(mime.source==='Generated')add('Content-Type',mime.value,'Generated from body');
  }
  // Form serializers own MIME (and multipart boundary), not editable header rows.
  if(bodyAllowed&&['urlencoded','multipart','binary'].includes(fmt.mode)&&
    (fmt.mode!=='binary'||binaryFile?.name||binaryFile?.base64)){
    add('Content-Type',fmt.mode==='multipart'?'Auto':fmt.mime,'Transport serializer',true);
  }
  if(bodyAllowed&&(hasRaw||['urlencoded','multipart'].includes(fmt.mode)||(fmt.mode==='binary'&&!!(binaryFile?.name||binaryFile?.base64)))){
    let length=null;
    try{
      const fields=fmt.mode==='urlencoded'?formFields.filter(f=>f.key?.trim()).map(f=>({key:resolveVars(f.key,variables).value,value:resolveVars(f.value||'',variables).value,base64:f.fileBase64})):[];
      if(validPreviewBody&&!resolvedBody.unresolved.length)length=estimatedBodyLength({method,bodyMode:fmt.mode,body:resolvedBody.value,formFields:fields,fileBase64:binaryFile.base64});
    }catch{/* unresolved template: do not guess a length */}
    add('Content-Length',length==null?'Auto':String(length),length==null?'Transport may calculate':'Estimated body bytes',true);
  }
  const target=resolveVars(url,variables,false);
  const host=target.unresolved.length?null:targetAuthority(target.value);
  add('Host',host||'Auto',host?'Estimated target authority':'Transport may add',true);
  if(interceptorMode==='native'){
    add('Accept','*/*','Native default',false,'Transport');
    // Match the native request builder: range requests do not advertise compression.
    if(!explicit('Range'))add('Accept-Encoding','gzip, deflate, br','Native default · automatic decompression',false,'Transport');
    const version=typeof nativeVersion==='string'&&/^[0-9A-Za-z.+-]{1,128}$/.test(nativeVersion)?nativeVersion:'';
    add('User-Agent',version?'PakPost/'+version:'Auto',version?'Native default':'Native app version',!version,'Transport');
  }else{
    for(const name of ['Accept','Accept-Encoding','User-Agent'])add(name,'Auto','Transport may add',true);
  }
  return {authorization,generated};
}
export const GENERATED_HEADERS_PREFERENCE='pakpost_show_generated_headers_v1';
export function readGeneratedHeadersPreference(storage){try{return storage?.getItem(GENERATED_HEADERS_PREFERENCE)==='true';}catch{return false;}}
export function saveGeneratedHeadersPreference(storage,value){try{storage?.setItem(GENERATED_HEADERS_PREFERENCE,String(Boolean(value)));}catch{/* optional UI preference */}}
