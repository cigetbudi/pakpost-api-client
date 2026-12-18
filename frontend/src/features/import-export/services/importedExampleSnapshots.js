import {sanitizeRequestExampleSnapshot} from '../../requests/services/requestExampleSnapshot.js';
import {sanitizeResponseExamples} from '../../requests/services/responseExamples.js';
import {exampleSnapshotUrl} from '../../requests/services/exampleSnapshotUrl.js';
import {normalizeHoppscotchVariables as hopp} from './hoppscotchCompat.js';
const str=x=>String(x??'');
const list=x=>Array.isArray(x)?x:[];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const text=x=>typeof x==='string'?x:x==null?'':JSON.stringify(x,null,2);
const enabled=x=>x&&x.disabled!==true&&x.enabled!==false&&x.active!==false;
const rows=(input,convert=str)=>list(input).filter(enabled).filter(x=>x.key||x.name).slice(0,401).map(x=>({key:convert(x.key??x.name),value:convert(x.value),fileName:x.type==='file'?str(Array.isArray(x.src)?x.src[0]:x.src||x.fileName||'attachment').split(/[\\/]/).pop():x.fileName?str(x.fileName).split(/[\\/]/).pop():null}));
function headers(input,convert=str){
  if(typeof input==='string')input=input.split(/\r?\n/).filter(x=>x.includes(':')).map(x=>({key:x.slice(0,x.indexOf(':')).trim(),value:x.slice(x.indexOf(':')+1).trim()}));
  return Object.fromEntries(rows(input,convert).map(x=>[x.key,x.value]));
}
const mime=h=>Object.entries(h).find(([k])=>k.toLowerCase()==='content-type')?.[1]||'';
function redactAuth(auth,headerMap,query){
  if(!auth||auth.disabled===true||auth.authActive===false)return '';
  const type=str(auth.type||auth.mode||auth.authType).toLowerCase();
  if(['none','noauth','inherit',''].includes(type))return '';
  if(type==='apikey'||type==='api-key'){
    const data=auth.apikey||auth.apiKey||auth;
    const get=k=>Array.isArray(data)?data.find(v=>v.key===k)?.value:data[k];
    const key=str(get('key')||'X-API-Key');
    if(str(get('in')||get('placement')||get('addTo')).toLowerCase()==='query'){query.push({key,value:'[REDACTED]'});}
    else if(!Object.keys(headerMap).some(k=>k.toLowerCase()===key.toLowerCase()))headerMap[key]='[REDACTED]';
    return key;
  }
  // Never synthesize a token or run any authorization scheme. A marker is sufficient.
  if(!Object.keys(headerMap).some(k=>k.toLowerCase()==='authorization'))headerMap.Authorization='[REDACTED]';
  return '';
}
function appendQuery(url,query){
  const parsed=exampleSnapshotUrl(url);if(!parsed)return null;
  // Structured params are authoritative when supplied (avoid duplicating raw query).
  if(query!==null){parsed.parsed.search='';for(const {key,value} of query)parsed.parsed.searchParams.append(key,value);}
  // URLSearchParams escapes braces in appended values; restore only valid variable syntax.
  return parsed.render().replace(/%7B%7B([A-Za-z_$][\w.$-]*)%7D%7D/gi,'{{$1}}');
}
function snapshot({method,url,headerRows,queryRows,bodyMode='none',body='',contentType='',formFields=[],fileName='',auth,convert=str,source='imported',truncated=false}){
  const h=headers(headerRows,convert),q=queryRows==null?null:rows(queryRows,convert);
  const target=appendQuery(convert(url),q);if(!target)return null;
  const parsed=exampleSnapshotUrl(target);if(!parsed)return null;
  const authParams=[];const custom=redactAuth(auth,h,authParams);
  for(const p of authParams){if(!parsed.parsed.searchParams.has(p.key))parsed.parsed.searchParams.append(p.key,p.value);}
  const format=contentType||mime(h);
  if(format&&format!=='none'&&!mime(h)&&bodyMode!=='none')h['Content-Type']=format;
  return sanitizeRequestExampleSnapshot({method:str(method).toUpperCase(),url:parsed.render(),headers:h,bodyMode,body:convert(body),contentType:format,formFields:rows(formFields,convert),fileName:str(fileName).split(/[\\/]/).pop(),source,truncated},custom);
}
function postmanUrl(url){if(typeof url==='string')return url;if(!url)return '';if(url.raw)return str(url.raw);const host=Array.isArray(url.host)?url.host.join('.'):str(url.host);return (url.protocol?url.protocol+'://':host.startsWith('{{')?'':'https://')+host+(url.port?':'+url.port:'')+'/'+(Array.isArray(url.path)?url.path.join('/'):str(url.path));}
export function postmanRequestSnapshot(req){
  if(typeof req==='string')req={method:'GET',url:req};if(!req?.url)return null;
  const b=obj(req.body),mode=b.mode;const format={json:'application/json',xml:'application/xml',html:'text/html',text:'text/plain',javascript:'text/plain'}[b.options?.raw?.language]||'';
  return snapshot({method:req.method||'GET',url:postmanUrl(req.url),headerRows:req.header,queryRows:Array.isArray(req.url?.query)&&req.url.query.length?req.url.query:null,
    bodyMode:mode==='raw'?'raw':mode==='urlencoded'?'urlencoded':mode==='formdata'?'multipart':mode==='file'?'binary':'none',body:b.raw,contentType:mode==='raw'?(mime(headers(req.header))||format||'text/plain'):mode==='urlencoded'?'application/x-www-form-urlencoded':mode==='formdata'?'multipart/form-data':mode==='file'?'application/octet-stream':'',formFields:b[mode],fileName:b.file?.src,auth:req.auth,truncated:!!mode&&!['raw','urlencoded','formdata','file','none'].includes(mode)});
}
function structuredBody(format,body){if(format==='multipart/form-data'||format==='application/x-www-form-urlencoded'){
  const values=Array.isArray(body)?body:typeof body==='string'&&format==='application/x-www-form-urlencoded'?[...new URLSearchParams(body)].map(([key,value])=>({key,value})):Object.entries(obj(body)).map(([key,value])=>({key,value:text(value)}));
  return {bodyMode:format==='multipart/form-data'?'multipart':'urlencoded',formFields:values,contentType:format};
}return {bodyMode:format?'raw':'none',body:text(body),contentType:format||''};}
export function hoppRequestSnapshot(req){if(!req?.endpoint||req.name==='PakPost: original request unavailable'&&req.body?.contentType===null&&!req.headers?.length&&!req.params?.length)return null;return snapshot({method:req.method||'GET',url:req.endpoint,headerRows:req.headers,queryRows:Array.isArray(req.params)&&req.params.length?req.params:null,auth:req.auth,convert:hopp,...structuredBody(req.body?.contentType,req.body?.body)});}
export function hoppExamples(source){const data=Array.isArray(source?.responses)?source.responses:Object.values(obj(source?.responses));return sanitizeResponseExamples(data.slice(0,15).filter(x=>x&&Number(x.code)>=100).map((x,i)=>({id:`hopp-${i}`,name:x.name||`Example ${i+1}`,statusCode:Number(x.code),reasonPhrase:str(x.status),headers:headers(x.headers),body:text(x.body),requestSnapshot:hoppRequestSnapshot(x.originalRequest)})));}
export function brunoRequestSnapshot(req){if(!req?.url)return null;const b=obj(req.body),mode=b.mode||'none',format={json:'application/json',xml:'application/xml',text:'text/plain',formUrlEncoded:'application/x-www-form-urlencoded',multipartForm:'multipart/form-data',file:'application/octet-stream'}[mode]||'';
  let url=req.url;for(const p of list(req.params).filter(x=>enabled(x)&&x.type==='path')){const key=str(p.name);url=url.split('/').map(v=>v===`:${key}`?str(p.value)||`{{${key}}}`:v).join('/');}
  const q=list(req.params).filter(x=>!x.type||x.type==='query');return snapshot({method:req.method||'GET',url,headerRows:req.headers,queryRows:q.length?q:null,auth:req.auth,bodyMode:mode==='formUrlEncoded'?'urlencoded':mode==='multipartForm'?'multipart':mode==='file'?'binary':format?'raw':'none',body:text(b[mode]),contentType:format,formFields:b[mode],fileName:Array.isArray(b.file)?b.file[0]?.name:b.file,truncated:!format&&mode!=='none'});}
export function brunoExamples(item){return sanitizeResponseExamples(list(item?.examples).slice(0,15).filter(x=>x?.response&&Number(x.response.status)>=100).map((x,i)=>{const r=x.response;return {id:`bruno-${i}`,name:x.name||`Example ${i+1}`,description:x.description,statusCode:Number(r.status),reasonPhrase:str(r.statusText),headers:headers(r.headers),body:text(r.body?.content),contentType:mime(headers(r.headers)),requestSnapshot:brunoRequestSnapshot(x.request),truncated:!!r.body&&r.body.content==null};}));}
const insomniaVar=x=>str(x).replace(/\{\{\s*_\.([A-Za-z0-9_.-]+)\s*\}\}/g,'{{$1}}');
function insomniaRequestSnapshot(req){if(!req?.url)return null;const b=obj(req.body);return snapshot({method:req.method||'GET',url:req.url,headerRows:req.headers,queryRows:list(req.parameters).length?req.parameters:null,auth:req.authentication,convert:insomniaVar,...(Array.isArray(b.params)?structuredBody(b.mimeType||b.mime||'multipart/form-data',b.params):{bodyMode:b.text!=null?'raw':'none',body:b.text,contentType:b.mimeType||b.mime})});}
// Insomnia v4 standard exports generally do not include response history or external body files.
// Only import explicitly linked, inline response records; never read bodyPath or infer a historical request.
export function insomniaExamples(resources,requestId){
  const result=[];
  for(const r of resources){
    if(!r||r.parentId!==requestId||!['example','response'].includes(r._type))continue;
    const response=r._type==='example'?r.response:r;
    if(!response||!Number.isInteger(Number(response.statusCode))||Number(response.statusCode)<100||Number(response.statusCode)>599||typeof response.body!=='string')continue;
    result.push({id:str(r._id||`insomnia-${result.length}`),name:r.name||response.statusMessage||`HTTP ${response.statusCode}`,description:r.description,statusCode:Number(response.statusCode),reasonPhrase:response.statusMessage,headers:headers(response.headers),body:response.body,contentType:response.contentType||mime(headers(response.headers)),elapsedMs:response.elapsedTime,requestSnapshot:insomniaRequestSnapshot(r._type==='example'?r.request:r.originalRequest)});
    if(result.length===15)break;
  }
  return sanitizeResponseExamples(result);
}
export function openApiRequestExample(draft,{body,format,formFields}={}){
  const actualFormat=format||draft.format;const hasBody=body!==undefined||!!draft.body||!!formFields?.length||list(draft.formFields).some(x=>x.key);
  const mode=!hasBody?'none':actualFormat==='multipart/form-data'?'multipart':actualFormat==='application/x-www-form-urlencoded'?'urlencoded':actualFormat==='application/octet-stream'?'binary':'raw';
  return snapshot({method:draft.method,url:draft.url,headerRows:draft.rows,queryRows:list(draft.params).some(x=>x.key)?draft.params:null,bodyMode:mode,contentType:hasBody?actualFormat:'',body:body===undefined?draft.body:text(body),formFields:formFields||draft.formFields,auth:{type:draft.authType,key:draft.apiKeyName,addTo:draft.apiKeyIn},source:'openapi'});
}
