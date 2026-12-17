import {normalizeImportedAuthorization} from '../../requests/services/importedAuthorization.js';
/** Postman Collection v2.1 import; preserves folders, auth and examples. */
import {EMPTY,safeString,sanitizeRows,blankDraft,mimeFromHeaders} from './draftFormat.js';
import {splitQuery} from './curlImport.js';
import {sanitizeResponseExamples} from '../../requests/services/responseExamples.js';
import {postmanRequestSnapshot} from './importedExampleSnapshots.js';
import {boundedImportLimit} from './importLimits.js';
import {postmanResponseCode,postmanResponseStatus} from './postmanResponseFormat.js';
function pmUrl(url){if(typeof url==='string')return url;if(!url||typeof url!=='object')return '';if(url.raw)return safeString(url.raw);const host=Array.isArray(url.host)?url.host.join('.'):safeString(url.host);return (url.protocol?url.protocol+'://':host.startsWith('{{')?'':'https://')+host+(url.port?':'+url.port:'')+'/'+(Array.isArray(url.path)?url.path.join('/'):safeString(url.path))+(url.hash?'#'+url.hash:'');}
export function pmScript(events,listen){return (Array.isArray(events)?events:[]).filter(e=>e?.listen===listen&&e.disabled!==true).map(e=>Array.isArray(e.script?.exec)?e.script.exec.join('\n'):safeString(e.script?.exec)).filter(Boolean).join('\n\n');}
function pmBody(body,draft){if(!body)return;
  if(body.mode==='raw'){draft.body=safeString(body.raw);const lang=body.options?.raw?.language;draft.format=mimeFromHeaders(draft.rows)||({json:'application/json',xml:'application/xml',html:'text/html',text:'text/plain',javascript:'text/plain'}[lang]||'text/plain');}
  else if(body.mode==='urlencoded'||body.mode==='formdata'){
    draft.format=body.mode==='urlencoded'?'application/x-www-form-urlencoded':'multipart/form-data';
    draft.formFields=(body[body.mode]||[]).filter(v=>!v.disabled).map(v=>({key:safeString(v.key),value:safeString(v.value),...(v.type==='file'?{fileName:Array.isArray(v.src)?v.src[0]:safeString(v.src)}:{})}));
  }else if(body.mode==='file'){draft.format='application/octet-stream';draft.binaryFile={name:safeString(body.file?.src),base64:''};}
}
export function parsePostmanCollection(doc,{maxRequests}={}){
  const limit=boundedImportLimit(maxRequests);
  if(!doc||!Array.isArray(doc.item)||!doc.info)throw Error('Not a Postman Collection (requires info and item).');
  const result=[];
  // Preserve execution order of folder events in existing per-request script fields.
  // Each level has its own function scope, like an independent Postman event.
  const wrap=code=>';await (async function(){\n'+code+'\n}).call(this);';
  const merge=(ancestors,own)=>ancestors.length?[...ancestors,...(own.trim()?[own]:[])].map(wrap).join('\n'):own;
  const walk=(items,folder='',parentAuth=doc.auth,folderPath=[],parentPre=[],parentPost=[])=>{
    for(const item of items){
      if(item.item){const name=safeString(item.name);
        const pre=pmScript(item.event,'prerequest'),post=pmScript(item.event,'test');
        walk(item.item,folder?folder+' / '+name:name,item.auth??parentAuth,[...folderPath,name],
          pre.trim()?[...parentPre,pre]:parentPre,post.trim()?[...parentPost,post]:parentPost);continue;}
      if(!item.request)continue;
      const req=typeof item.request==='string'?{url:item.request,method:'GET'}:item.request;
      const draft=blankDraft();draft.name=(folder?folder+' / ':'')+safeString(item.name||'Imported request');
      draft.requestName=safeString(item.name||'Imported request');
      draft.folderPath=folderPath;
      draft.method=safeString(req.method||'GET').toUpperCase();
      const rawUrl=pmUrl(req.url);
      const clean=splitQuery(rawUrl);draft.url=clean.url;
      draft.params=Array.isArray(req.url?.query)?req.url.query.map(q=>({key:safeString(q.key),value:safeString(q.value),description:safeString(q.description),enabled:q.disabled!==true})):(clean.params||[EMPTY()]);
      let headerArr=Array.isArray(req.header)?req.header:typeof req.header==='string'?req.header.split(/\r?\n/).filter(Boolean).map(x=>({key:x.split(':')[0],value:x.slice(x.indexOf(':')+1)})):[];
      draft.rows=[...sanitizeRows(headerArr.map(x=>({...x,enabled:x.disabled!==true}))),EMPTY()];
      pmBody(req.body,draft);
      const auth=req.auth==null?parentAuth:req.auth;
      if(auth?.type==='bearer'){
        draft.authType='bearer';draft.bearerToken=safeString((auth.bearer||[]).find?.(x=>x.key==='token')?.value||auth.bearer?.token||'');
      }else if(auth?.type==='basic'){
        draft.authType='basic';draft.basicUsername=safeString((auth.basic||[]).find?.(x=>x.key==='username')?.value||'');draft.basicPassword=safeString((auth.basic||[]).find?.(x=>x.key==='password')?.value||'');
      }else if(auth?.type==='apikey'){
        draft.authType='apiKey';
        const items=auth.apikey||[];
        draft.apiKeyName=safeString(items.find?.(x=>x.key==='key')?.value||'X-API-Key');
        draft.apiKeyValue=safeString(items.find?.(x=>x.key==='value')?.value||'');
        draft.apiKeyIn=String(items.find?.(x=>x.key==='in')?.value||'header').toLowerCase()==='query'?'query':'header';
      }
      draft.preScript=merge(parentPre,pmScript(item.event,'prerequest'));draft.postScript=merge(parentPost,pmScript(item.event,'test'));draft.documentation=safeString(req.description||item.description);draft.responseExamples=parsePmResponses(item.response);
      result.push(normalizeImportedAuthorization(draft));
      if(result.length>limit)throw Error(`Import limit: maximum ${limit} requests.`);
    }
  };
  walk(doc.item);
  if(!result.length)throw Error('The collection contains no HTTP requests.');
  return result;
}
function parsePmResponses(list){
  if(!Array.isArray(list))return [];
  return sanitizeResponseExamples(list.slice(0,15).map((item,index)=>({
    id:`pm-${index}-${String(item?.name||'example').replace(/\s+/g,'-').toLowerCase()}`,
    name:safeString(item?.name||item?.status||`Example ${index+1}`),
    statusCode:postmanResponseCode(item?.code,item?.status),
    reasonPhrase:postmanResponseStatus(postmanResponseCode(item?.code,item?.status),item?.status),
    headers:Array.isArray(item?.header)?Object.fromEntries(item.header.map(x=>[safeString(x.key),safeString(x.value)])): {},
    body:typeof item?.body==='object'&&item.body!==null?JSON.stringify(item.body,null,2):safeString(item?.body),
    contentType:(Array.isArray(item?.header)?safeString(item.header.find(x=>String(x.key).toLowerCase()==='content-type')?.value||''):'')||({json:'application/json',xml:'application/xml',html:'text/html'}[item?._postman_previewlanguage]||''),
    description:'',
    requestSnapshot:postmanRequestSnapshot(item?.originalRequest),
    elapsedMs:0,
    isBinary:false,
    truncated:false
  })));
}
/** Extract folder-level description into stable relative-path keys. */
export function postmanFolderDocs(items,base=[],out={}){
  for(const node of items||[]){
    if(!Array.isArray(node?.item))continue;
    const path=[...base,safeString(node.name)];
    if(node.description||!node.item.length)out[JSON.stringify(path)]=safeString(node.description);
    postmanFolderDocs(node.item,path,out);
  }
  return out;
}
