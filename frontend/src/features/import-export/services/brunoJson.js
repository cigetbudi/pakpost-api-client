import {normalizeBrunoEnvironmentRows,brunoVariableTemplates} from './brunoNativeNames.js';
import {normalizeImportedAuthorization} from '../../requests/services/importedAuthorization.js';
/** Bruno JSON interchange; native source runs only in the existing Pakpost sandbox.
 * Unsupported transports/auth/body modes fail closed; scripts are never executed during import. */
import {blankDraft,safeString as s} from './draftFormat.js';
import {brunoExamples} from './importedExampleSnapshots.js';
import {safeExportDraft} from './postmanExport.js';
import {brunoHooks,hasHooks,joinPortableScripts} from './portableScriptSource.js';
import {boundedImportLimit} from './importLimits.js';
import {isSensitiveVariable} from '../../environments/services/variableExperience.js';
const list=x=>Array.isArray(x)?x:[];
const methods=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
export const isBrunoCollection=doc=>doc?.brunoConfig?.type==='collection'&&Array.isArray(doc.items)&&typeof doc.name==='string';
const importRows=items=>list(items).map(x=>({key:s(x.name??x.key),value:brunoVariableTemplates(x.value),description:s(x.description),enabled:x.enabled!==false})).filter(x=>x.key);
const exportRows=items=>list(items).filter(x=>x.key).map(x=>({name:x.key,value:s(x.value),description:s(x.description),enabled:x.enabled!==false}));
export function brunoEnvironmentRows(doc){
  const envs=Array.isArray(doc.environments)?doc.environments:[doc];
  if(!envs.length||envs.length>50)throw Error('Bruno environment export must contain 1–50 environments');
  return envs.map(env=>{
    if(env.extends)throw Error('Bruno environment inheritance is not supported; export a resolved environment instead.');
    if(!Array.isArray(env.variables)||env.variables.some(v=>!v||typeof v.name!=='string'))throw Error('Invalid Bruno environment variables');
    return {name:s(env.name||'Bruno environment'),variables:normalizeBrunoEnvironmentRows(env.variables,isSensitiveVariable)};
  });
}
export function parseBrunoCollection(doc,{maxRequests}={}){
  if(!isBrunoCollection(doc))throw Error('Invalid Bruno collection JSON');
  const limit=boundedImportLimit(maxRequests),requests=[],folderDocs={},folderPaths=[],warnings=new Set();
  const rootHooks=brunoHooks(doc.root?.request||doc.root);
  const inherited=doc.root?.request?.auth||doc.root?.auth||doc.auth;
  const unsupportedRoot=doc.root?.request||doc.root;
  if(unsupportedRoot&&Object.keys(unsupportedRoot).some(k=>!['auth','docs','script','tests'].includes(k)))warnings.add('Collection-level Bruno configuration is not translated.');
  function walk(items,path,parentAuth,parentHooks=[]){
    if(path.length>24)throw Error('Bruno folder depth exceeds 24');
    for(const item of items){
      if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>120)throw Error('Invalid Bruno item name');
      if(item.type==='folder'){
        if(!Array.isArray(item.items))throw Error('Invalid Bruno folder');
        const child=[...path,item.name];folderPaths.push(child);
        if(folderPaths.length>10000)throw Error('Too many Bruno folders');
        const config=item.root?.request||item.request||{};
        folderDocs[JSON.stringify(child)]=s(config.docs);
        if(Object.keys(config).some(k=>!['auth','docs','script','tests'].includes(k)))warnings.add('Folder-level Bruno configuration is not translated.');
        const hooks=brunoHooks(config);
        if(hasHooks(hooks))warnings.add('Folder hooks are flattened into request scripts; Pakpost runs collection → folder → request for each phase.');
        walk(item.items,child,config.auth?.mode==='inherit'?parentAuth:config.auth||parentAuth,[...parentHooks,hooks]);continue;
      }
      if(!['http','http-request'].includes(item.type))throw Error(`Unsupported Bruno item type: ${s(item.type)}`);
      if(requests.length>=limit)throw Error(`Import limit: maximum ${limit} requests`);
      const source=item.request;if(!source||typeof source.url!=='string'||!source.url.trim())throw Error(`Bruno request ${item.name} has no URL`);
      const method=s(source.method).toUpperCase();if(!methods.has(method))throw Error(`Unsupported Bruno HTTP method: ${method}`);
      const request={...blankDraft(),name:item.name,requestName:item.name,folderPath:path,method,url:brunoVariableTemplates(source.url),rows:importRows(source.headers),params:importRows(list(source.params).filter(p=>!p.type||p.type==='query')),documentation:s(source.docs)};
      for(const p of list(source.params).filter(p=>p.type==='path'&&p.enabled!==false)){
        const name=s(p.name);if(!/^[\w.-]+$/.test(name))throw Error('Unsupported Bruno path parameter');
        request.url=request.url.split('/').map(seg=>seg===`:${name}`?s(p.value)||`{{${name}}}`:seg).join('/');
      }
      const auth=source.auth?.mode==='inherit'||!source.auth?parentAuth:source.auth;
      switch(auth?.mode||'none'){
        case 'none':case 'inherit':break;
        case 'bearer':request.authType='bearer';request.bearerToken=brunoVariableTemplates(auth.bearer?.token);break;
        case 'basic':request.authType='basic';request.basicUsername=brunoVariableTemplates(auth.basic?.username);request.basicPassword=brunoVariableTemplates(auth.basic?.password);break;
        case 'apikey':case 'apiKey':{const a=auth.apikey||auth.apiKey||{};request.authType='apiKey';request.apiKeyName=s(a.key||'X-API-Key');request.apiKeyValue=brunoVariableTemplates(a.value);request.apiKeyIn=a.placement==='query'?'query':'header';break;}
        default:throw Error(`Unsupported Bruno authentication: ${auth.mode}`);
      }
      const body=source.body||{},mode=body.mode||'none';
      if(['json','text','xml'].includes(mode)){request.format={json:'application/json',text:'text/plain',xml:'application/xml'}[mode];request.body=brunoVariableTemplates(body[mode]);}
      else if(mode==='formUrlEncoded'){request.format='application/x-www-form-urlencoded';request.formFields=importRows(body.formUrlEncoded);}
      else if(mode==='multipartForm'){if(list(body.multipartForm).some(x=>x.type==='file'))throw Error('Bruno multipart file paths cannot be imported safely.');request.format='multipart/form-data';request.formFields=importRows(body.multipartForm);}
      else if(mode!=='none')throw Error(`Unsupported Bruno body mode: ${mode}`);
      const hooks=brunoHooks(source);
      request.preScript=joinPortableScripts(...parentHooks.map(h=>h.preScript),hooks.preScript);
      request.postScript=joinPortableScripts(...parentHooks.map(h=>h.postScript),hooks.postScript);
      if(hasHooks(request)||hasHooks(rootHooks))warnings.add('Imported JavaScript runs only on Send or Runner; review scripts and unsupported APIs before execution.');
      if(list(source.assertions).length||Object.values(source.vars||{}).some(v=>Array.isArray(v)?v.length:!!v))warnings.add('Bruno declarative assertions and request variables are not translated.');
      request.responseExamples=brunoExamples(item);
      requests.push(normalizeImportedAuthorization(request));
    }
  }
  walk(doc.items,[],inherited);
  if(!requests.length)throw Error('Bruno collection has no HTTP requests');
  return {kind:'bruno',requests,collections:[{name:doc.name,documentation:s(doc.root?.request?.docs||doc.description),folderDocs,folderPaths,...rootHooks,requests}],environments:[],warnings:[...warnings]};
}
export function exportBrunoCollection(drafts,{name='Pakpost collection',includeSecrets=false,localCollection=null,documentation='',folderDocs={}}={}){
  const items=[];const folders=new Map();
  function target(path){let result=items,prefix=[];for(const segment of path){prefix.push(segment);const key=JSON.stringify(prefix);if(!folders.has(key)){const folder={type:'folder',name:segment,filename:`folder-${result.length+1}`,seq:result.length+1,items:[],root:{request:{docs:s((localCollection?.folderDocs||folderDocs)[key]),auth:{mode:'none'}}}};result.push(folder);folders.set(key,folder);}result=folders.get(key).items;}return result;}
  for(const path of localCollection?.folderPaths||[])target(path);
  for(const key of Object.keys(localCollection?.folderDocs||folderDocs)){let path;try{path=JSON.parse(key);}catch{continue;}if(Array.isArray(path))target(path);}
  for(const d of drafts){
    const r=safeExportDraft(d,includeSecrets),parent=target(r.folderPath||[]),body={mode:'none',json:'',text:'',xml:'',formUrlEncoded:[],multipartForm:[],file:[]};
    if(r.format==='application/x-www-form-urlencoded'){body.mode='formUrlEncoded';body.formUrlEncoded=exportRows(r.formFields);}
    else if(r.format==='multipart/form-data'){if(list(r.formFields).some(x=>x.fileName))throw Error('Bruno export cannot include local file references.');body.mode='multipartForm';body.multipartForm=exportRows(r.formFields).map(x=>({...x,type:'text'}));}
    else if(r.format==='application/octet-stream')throw Error('Bruno binary file export is not supported.');
    else if(r.body){body.mode=r.format?.includes('json')?'json':r.format?.includes('xml')?'xml':'text';body[body.mode]=r.body;}
    const auth={mode:r.authType==='apiKey'?'apikey':r.authType||'none'};
    if(auth.mode==='bearer')auth.bearer={token:r.bearerToken};
    else if(auth.mode==='basic')auth.basic={username:r.basicUsername,password:r.basicPassword};
    else if(auth.mode==='apikey')auth.apikey={key:r.apiKeyName,value:r.apiKeyValue,placement:r.apiKeyIn};
    else if(auth.mode!=='none')throw Error('Unsupported Bruno export authentication');
    const label=r.requestName||r.name||'Request';
    parent.push({type:'http',name:label,filename:`request-${parent.length+1}.bru`,seq:parent.length+1,settings:{encodeUrl:true},tags:[],request:{url:r.url,method:r.method,headers:exportRows(r.rows),params:exportRows(r.params).map(x=>({...x,type:'query'})),body,auth,script:{req:r.preScript||'',res:r.postScript||''},vars:{},assertions:[],tests:'',docs:r.documentation||''}});
  }
  return {name,version:'1',items,environments:[],root:{request:{docs:localCollection?.documentation||documentation,auth:{mode:'none'},script:{req:localCollection?.preScript||'',res:localCollection?.postScript||''}}},brunoConfig:{version:'1',name,type:'collection',ignore:['node_modules','.git']}};
}
export function exportBrunoEnvironment(env,{includeSecrets=false}={}){
  return {name:env.name||'Pakpost environment',variables:list(env.variables).filter(v=>v.key).map(v=>({name:v.key,value:(v.isRedacted||(!includeSecrets&&isSensitiveVariable(v.key,v)))?'':s(v.value),type:'text',enabled:true,secret:isSensitiveVariable(v.key,v)})),info:{type:'bruno-environment',exportedUsing:'Pakpost'}};
}
