import {runCollectionPhase} from '../../collections/services/collectionScripts.js';
import {postmanRequestSnapshot} from './postmanCompat.js';
import {buildRequestCommand} from './requestCommand.js';
import {applyScriptRequest} from './applyScriptRequest.js';
import {dynamicVariableScope,dynamicScriptValues} from './dynamicVariables.js';
import {scriptHttpResponse} from './scriptHttpTransport.js';
import {languageFromMime,syntaxProblem} from './requestTools.js';
import {stripJsonComments} from './jsonComments.js';
const reserved=new Set(['__proto__','constructor','prototype']);
function values(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>1000)throw Error('Invalid saved request variables');
  return Object.fromEntries(Object.entries(input).map(([key,value])=>{
    if(reserved.has(key)||key.length>1024||!['string','number','boolean'].includes(typeof value)||String(value).length>262144)throw Error('Invalid saved request variable');
    return [key,String(value)];
  }));
}
// Execute a referenced saved request in a fresh sandbox. The caller supplies an
// authorized same-collection loader. No recursive orchestration or Cloud writes.
export function createSavedScriptRequestExecutor({load,sandbox,send,approve=()=>false,isCurrent=()=>true,collectionPre='',collectionPost='',currentId}){
  return async (input,active=()=>true,signal)=>{
    const valid=()=>isCurrent()&&active();const check=()=>{if(!valid())throw Error('Referenced request cancelled');};
    check();const id=input?.id;
    if(typeof id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(id)||id===currentId)throw Error('Expected a different saved request ID in this collection');
    const target=await load(id);check();
    if(!target||target.id!==id)throw Error('Saved request not found in this collection');
    const method=String(target.method||'GET').toUpperCase();
    if(!['GET','HEAD','OPTIONS','POST','PUT','PATCH','DELETE'].includes(method))throw Error('Unsupported referenced request method');
    const env=values(input.environment),collection=values(input.collection),globals=values(input.globals),data=values(input.data);
    const overrides=values(input.overrides),local={...values(input.local),...overrides};
    const draft={...target,method,format:target.format||'application/json',rows:target.rows||[],params:target.params||[],body:target.body||'',formFields:target.formFields||[],binaryFile:target.binaryFile||{base64:'',name:''},auth:target.auth||target};
    if(draft.formFields.some(x=>x.fileName&&!x.fileBase64))throw Error('Referenced multipart file is not attached');
    if(draft.format==='binary'&&!draft.binaryFile.base64)throw Error('Referenced binary file is not attached');
    const scope=dynamicVariableScope({...globals,...collection,...env,...data,...local});
    const settings={signal,globalVariables:globals,dynamicValues:dynamicScriptValues(scope)};
    const info={requestId:id,requestName:target.requestName||target.name||'Saved request'};
    const pre=await runCollectionPhase(sandbox,collectionPre,target.preScript||'','pre',env,postmanRequestSnapshot({method,url:draft.url,headers:Object.fromEntries(draft.rows.filter(r=>r.key&&r.enabled!==false).map(r=>[r.key,r.value])),body:languageFromMime(draft.format)==='json'?stripJsonComments(draft.body):draft.body,format:draft.format,params:draft.params,formFields:draft.formFields},scope),null,local,collection,data,info,{},settings);
    check();if(pre.error)throw Error('Referenced pre-request: '+pre.error);if(pre.skipRequest)return null;
    const resolved=dynamicVariableScope(pre.variables||scope,scope);
    const command=applyScriptRequest(buildRequestCommand({...draft,body:pre.requestBodyOverride??draft.body},resolved),pre,resolved);
    const url=new URL(command.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid referenced request destination');
    if(command.bodyMode==='binary'&&!draft.binaryFile.base64)throw Error('Referenced binary file is not attached');
    if(command.bodyMode==='raw'){const problem=syntaxProblem(command.body,languageFromMime(draft.format));if(problem)throw Error('Invalid referenced request body: '+problem.message);}
    if(!approve({id,name:info.requestName,method,origin:url.origin}))throw Error('Referenced request not authorized');
    check();const response=await send(command,signal);check();
    const post=await runCollectionPhase(sandbox,collectionPost,target.postScript||'','post',pre.environmentVariables||env,command,response,pre.localVariables||local,pre.collectionVariables||collection,data,info,pre.legacyHelpers||{}, {...settings,globalVariables:pre.globalVariables||globals});
    check();if(post.error)throw Error('Referenced post-response: '+post.error);
    // Referenced script state is private. Return only the bounded response.
    return scriptHttpResponse(response);
  };
}
