/** Native Hoppscotch interchange: collection v12, REST v17, environment v2.
 * No script translation or file access. Known credentials follow the export policy.
 */
import {safeExportDraft} from './postmanExport.js';
import {toPostmanUrl} from '../../requests/services/postmanUrl.js';
import {isCredentialName,isVariableReference} from '../../requests/services/credentialPolicy.js';

const text=value=>String(value??'');
const template=value=>text(value).replace(/\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g,'<<$1>>');
const none=()=>({authType:'none',authActive:true});
const namedRows=rows=>(rows||[]).filter(row=>row?.key?.trim());
const rows=source=>namedRows(source).map(row=>({key:template(row.key),value:template(row.value),active:row.enabled!==false,description:text(row.description)}));
const variables=(source,includeSecrets)=>namedRows(source).map(row=>({key:text(row.key),initialValue:row.isRedacted||row.isSecret&&!includeSecrets?'':template(row.value),currentValue:'',secret:!!(row.isSecret||row.isRedacted)}));
const rawTypes=new Set(['application/json','application/ld+json','application/hal+json','application/vnd.api+json','application/xml','text/xml','text/html','text/plain']);
const note=(description,warnings)=>[text(description),warnings.length?'PakPost export notes:\n'+warnings.map(w=>'- '+w).join('\n'):''].filter(Boolean).join('\n\n')||null;

function endpointAndParams(url,params=[]){
  const parsed=toPostmanUrl(url,params);
  return {endpoint:template(parsed.raw.split(/[?#]/,1)[0]),params:parsed.query.map(row=>({key:template(row.key),value:template(row.value),active:row.disabled!==true,description:text(row.description)}))};
}
function authorization(draft,includeSecrets){
  const secret=value=>includeSecrets||isVariableReference(value)?template(value):'';
  if(draft.authType==='bearer')return {authType:'bearer',authActive:true,token:secret(draft.bearerToken)};
  if(draft.authType==='basic')return {authType:'basic',authActive:true,username:secret(draft.basicUsername),password:secret(draft.basicPassword)};
  if(draft.authType==='apiKey')return {authType:'api-key',authActive:true,key:template(draft.apiKeyName||'X-API-Key'),value:secret(draft.apiKeyValue),addTo:draft.apiKeyIn==='query'?'QUERY_PARAMS':'HEADERS'};
  return none();
}
function bodyFor(draft,warnings,includeSecrets){
  const format=text(draft.format||'none');
  const fields=namedRows(draft.formFields).map(field=>({...field,value:!includeSecrets&&isCredentialName(field.key,draft.authType==='apiKey'?draft.apiKeyName:'')&&!isVariableReference(field.value)?'':field.value}));
  if(format==='none')return {contentType:null,body:null};
  if(format==='multipart/form-data')return {contentType:format,body:fields.map(field=>{
    if(field.fileName){warnings.push('Multipart file attachments omitted; reattach and enable the corresponding fields before sending.');return {key:template(field.key),active:false,isFile:true,value:[]};}
    return {key:template(field.key),active:field.enabled!==false,isFile:false,value:template(field.value)};
  })};
  if(format==='application/x-www-form-urlencoded'){
    if(fields.some(field=>field.enabled===false))warnings.push('Disabled URL-encoded fields omitted (Hoppscotch uses a string body).');
    const body=new URLSearchParams(fields.filter(field=>field.enabled!==false).map(field=>[template(field.key),template(field.value)])).toString().replace(/%3C%3C([A-Za-z_][\w.-]*)%3E%3E/gi,'<<$1>>');
    return {contentType:format,body};
  }
  if(format==='application/octet-stream'){warnings.push('Binary file content omitted; choose a file before sending.');return {contentType:format,body:null};}
  if(rawTypes.has(format))return {contentType:format,body:template(draft.body)};
  throw Error(`Unsupported Hoppscotch body type: ${format}`);
}
function originalRequest(snapshot,name,warnings){
  const format=snapshot.bodyMode==='none'?'none':snapshot.bodyMode==='multipart'?'multipart/form-data':snapshot.bodyMode==='urlencoded'?'application/x-www-form-urlencoded':snapshot.bodyMode==='binary'?'application/octet-stream':snapshot.contentType||'text/plain';
  // Strip MIME parameters, but preserve a captured non-standard MIME via its header.
  const mime=format.split(';')[0].trim().toLowerCase();
  const bodyFormat=rawTypes.has(mime)||['none','multipart/form-data','application/x-www-form-urlencoded','application/octet-stream'].includes(mime)?mime:'text/plain';
  return {v:'6',name,method:snapshot.method,...endpointAndParams(snapshot.url),headers:rows(Object.entries(snapshot.headers||{}).map(([key,value])=>({key,value}))),
    auth:none(),requestVariables:[],body:bodyFor({format:bodyFormat,body:snapshot.body,formFields:snapshot.formFields},warnings,false)};
}
function exportRequest(source,includeSecrets){
  const draft=safeExportDraft(source,includeSecrets),warnings=[];
  const name=draft.requestName||draft.name||'Request';
  const responses=Object.create(null);
  // Hoppscotch displays the response map key, not just response.name.
  // Legacy examples have no recorded original request. Keep their response,
  // using only the current endpoint/method as an explicitly labelled placeholder.
  const url=text(draft.url).replace(/^(https?:\/\/)[^/?#]*@/i,'$1');
  const endpoint=endpointAndParams(url,draft.params).endpoint;
  const reservedNames=new Set(draft.responseExamples.map(example=>example.name));
  for(const example of draft.responseExamples){
    if(example.isBinary){warnings.push(`Example ${example.name} omitted: binary response.`);continue;}
    let label=example.name,sequence=2;
    while(label==='__proto__'||Object.hasOwn(responses,label)){
      do{label=`${example.name} (${sequence++})`;}while(reservedNames.has(label));
    }
    const code=Number(example.statusCode);
    const snapshot=example.requestSnapshot;
    const original=snapshot?originalRequest(snapshot,label,warnings):{
      v:'6',name:'PakPost: original request unavailable',method:draft.method||'GET',endpoint,
      params:[],headers:[],auth:none(),requestVariables:[],body:{contentType:null,body:null}
    };
    if(!snapshot)warnings.push(`Example ${label}: original request unavailable; current endpoint/method only (not a captured request).`);
    responses[label]={name:label,code:Number.isInteger(code)&&code>=100&&code<=599?code:null,status:example.reasonPhrase||'',headers:Object.entries(example.headers||{}).map(([key,value])=>({key,value:text(value)})),body:text(example.body),originalRequest:original};
    if(example.truncated||snapshot?.truncated)warnings.push(`Example ${label} contains an incomplete snapshot.`);
  }
  if(draft.preScript||draft.postScript)warnings.push('PakPost scripts omitted; recreate them in Hoppscotch before running this request.');
  if([draft.url,draft.body,...draft.rows.map(row=>row.value),...draft.params.map(row=>row.value),...draft.formFields.map(row=>row.value)].some(value=>/\{\{\s*\$/.test(text(value))))warnings.push('PakPost dynamic variables require manual replacement in Hoppscotch.');
  const body=bodyFor(draft,warnings,includeSecrets);
  return {v:'17',name,method:draft.method||'GET',...endpointAndParams(url,draft.params),headers:rows(draft.rows),auth:authorization(draft,includeSecrets),body,requestVariables:[],responses,preRequestScript:'',testScript:'',description:note(draft.documentation,[...new Set(warnings)])};
}
function folder(name,description=null){return {v:12,name,folders:[],requests:[],auth:none(),headers:[],variables:[],description:description||null,preRequestScript:'',testScript:''};}
export function exportHoppscotchCollection(drafts,{name='Pakpost collection',includeSecrets=false,localCollection=null,documentation='',folderDocs={}}={}){
  const source=localCollection||{},warnings=[];
  if(source.preScript||source.postScript)warnings.push('Collection scripts omitted; recreate them in Hoppscotch before sending requests.');
  const root=folder(name,note(source.documentation??documentation,warnings));
  root.variables=variables(source.variables,includeSecrets);
  const docs=source.folderDocs??folderDocs;
  function ensure(path){let parent=root;const prefix=[];for(const segment of path||[]){prefix.push(segment);let child=parent.folders.find(item=>item.name===segment);if(!child){child=folder(segment,docs[JSON.stringify(prefix)]);parent.folders.push(child);}parent=child;}return parent;}
  for(const path of source.folderPaths||[])ensure(path);
  for(const key of Object.keys(docs)){let path;try{path=JSON.parse(key);}catch{continue;}if(Array.isArray(path))ensure(path);}
  for(const draft of drafts||[])ensure(draft.folderPath).requests.push(exportRequest(draft,includeSecrets));
  return [root];
}
export function exportHoppscotchEnvironment(env,{includeSecrets=false}={}){
  return {v:2,id:text(env.id||'pakpost-export'),name:env.name||'Pakpost environment',variables:variables(env.variables,includeSecrets)};
}
