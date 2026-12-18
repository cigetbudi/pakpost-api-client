import {blankDraft,safeString as s} from './draftFormat.js';
import {normalizeHoppscotchVariables as v} from './hoppscotchCompat.js';
import {hoppExamples} from './importedExampleSnapshots.js';
import {boundedImportLimit} from './importLimits.js';
import {normalizeImportedAuthorization} from '../../requests/services/importedAuthorization.js';
const list=x=>Array.isArray(x)?x:[];
const isCollection=x=>x&&typeof x.name==='string'&&Array.isArray(x.requests)&&Array.isArray(x.folders);
export const isHoppscotchCollection=doc=>isCollection(doc)||Array.isArray(doc)&&doc.length>0&&doc.every(isCollection);
const rows=x=>list(x).filter(y=>y&&typeof y==='object').slice(0,400).map(y=>({key:v(y.key),value:v(y.value),description:s(y.description),enabled:y.active!==false&&y.disabled!==true}));
export function parseHoppscotchCollection(doc,{maxRequests}={}){
  if(!isHoppscotchCollection(doc))throw Error('Invalid Hoppscotch collection JSON');const limit=boundedImportLimit(maxRequests),requests=[],collections=[],warnings=new Set();let folders=0;
  for(const source of Array.isArray(doc)?doc:[doc]){
    if(collections.length>=200)throw Error('Too many Hoppscotch collections');
    const collection={name:s(source.name).slice(0,120),documentation:s(source.description),folderDocs:{},folderPaths:[],requests:[],variables:list(source.variables).filter(row=>row?.key).slice(0,100).map(row=>({key:s(row.key),value:v(row.currentValue||row.initialValue||row.value||''),isSecret:row.secret===true}))};
    function walk(node,path){if(path.length>24||++folders>10000)throw Error('Hoppscotch folder limit exceeded');
      if(node.preRequestScript||node.testScript)warnings.add('Hoppscotch collection scripts omitted; recreate them in PakPost.');
      if(path.length&&list(node.variables).length)warnings.add('Hoppscotch folder variables are not imported.');
      for(const r of list(node.requests)){
        const method=s(r?.method).toUpperCase();if(!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(method)||!r?.endpoint)throw Error('Unsupported Hoppscotch request');
        if(requests.length>=limit)throw Error(`Import limit: maximum ${limit} requests`);
        const name=s(r.name||'Request').slice(0,120);const draft={...blankDraft(),name,requestName:name,folderPath:path,method,url:v(r.endpoint),rows:rows(r.headers),params:rows(r.params),documentation:s(r.description),responseExamples:hoppExamples(r),format:r.body?.contentType||'none'};
        if(draft.format==='multipart/form-data'||draft.format==='application/x-www-form-urlencoded'){
          if(Array.isArray(r.body?.body)){
            draft.formFields=rows(r.body.body.filter(field=>!field?.isFile));
            if(r.body.body.some(field=>field?.isFile))warnings.add('Hoppscotch file attachments omitted; reattach before sending.');
          }
          else if(draft.format==='application/x-www-form-urlencoded'&&typeof r.body?.body==='string')draft.formFields=[...new URLSearchParams(r.body.body)].map(([key,value])=>({key:v(key),value:v(value)}));
          else if(r.body?.body)warnings.add('Unsupported Hoppscotch form body omitted.');
        }else if(draft.format==='application/octet-stream'){warnings.add('Hoppscotch binary attachment omitted; choose a file before sending.');}
        else if(r.body?.body!=null)draft.body=v(typeof r.body.body==='string'?r.body.body:JSON.stringify(r.body.body));
        const auth=r.auth||{};
        if(auth.authActive!==false){if(auth.authType==='bearer'){draft.authType='bearer';draft.bearerToken=v(auth.token);}else if(auth.authType==='basic'){draft.authType='basic';draft.basicUsername=v(auth.username);draft.basicPassword=v(auth.password);}else if(auth.authType==='api-key'){draft.authType='apiKey';draft.apiKeyName=v(auth.key);draft.apiKeyValue=v(auth.value);draft.apiKeyIn=['query','query_params','query params'].includes(s(auth.addTo).toLowerCase())?'query':'header';}else if(auth.authType&&!['none'].includes(auth.authType))warnings.add('Unsupported or inherited Hoppscotch auth requires review.');}
        if(r.preRequestScript||r.testScript)warnings.add('Hoppscotch script dialect is not translated; source scripts omitted.');
        const normalized=normalizeImportedAuthorization(draft);requests.push(normalized);collection.requests.push(normalized);
      }
      for(const folder of list(node.folders)){const next=[...path,s(folder.name).slice(0,120)];collection.folderPaths.push(next);collection.folderDocs[JSON.stringify(next)]=s(folder.description);walk(folder,next);}
    }walk(source,[]);collections.push(collection);
  }
  if(!requests.length)throw Error('Hoppscotch collection has no HTTP requests');return {kind:'hoppscotch',requests,collections,environments:[],warnings:[...warnings]};
}
