import {parseDocument} from 'yaml';
import {parseInsomniaV4,exportInsomniaV4Collection} from './insomniaCollectionFormat.js';
import {insomniaEnvironmentData,insomniaCredentialName} from './insomniaCredentials.js';
import {boundedImportLimit} from './importLimits.js';
const COLLECTION='collection.insomnia.rest/5.0', ENVIRONMENT='environment.insomnia.rest/5.0';
const list=x=>Array.isArray(x)?x:[];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const text=x=>String(x??'');
const variable=x=>text(x).replace(/\{\{\s*_\.([A-Za-z0-9_.-]+)\s*\}\}/g,'{{$1}}');
const exportVariable=x=>text(x).replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,'{{ _.$1 }}');
export const isInsomniaV5=doc=>[COLLECTION,ENVIRONMENT].includes(doc?.type);
// Insomnia v5 import accepts YAML and JSON. Native export must start with `type: `.
export function parseInsomniaYaml(source){
  if(typeof source!=='string'||new TextEncoder().encode(source).length>32*1024*1024)throw Error('Insomnia YAML exceeds import size limit.');
  const parsed=parseDocument(source,{strict:true,uniqueKeys:true,version:'1.2'});
  if(parsed.errors.length||parsed.warnings.length)throw Error('Invalid or unsupported Insomnia YAML.');
  const doc=parsed.toJS({maxAliasCount:0});
  if(!isInsomniaV5(doc))throw Error('Expected Insomnia v5 collection or environment YAML.');
  return doc;
}
const meta=(r)=>({id:r._id,sortKey:r.metaSortKey??0,...(r.description?{description:r.description}:{})});
const scripts=r=>({...(r.preRequestScript?{preRequest:r.preRequestScript}:{}),...(r.afterResponseScript?{afterResponse:r.afterResponseScript}:{})});
function exportEnv(env,includeSecrets,id='env_pakpost_base'){
  const {data,confidentialKeys}=insomniaEnvironmentData(env.variables,includeSecrets);
  return {name:env.name||'Base Environment',meta:{id},data:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,exportVariable(v)])),confidentialKeys};
}
export function exportInsomniaV5Environment(env,{includeSecrets=false}={}){
  return {type:ENVIRONMENT,schema_version:'5.1',name:env.name||'Environment',meta:{id:'wrk_pakpost_environment'},environments:exportEnv(env,includeSecrets)};
}
export function exportInsomniaV5Collection(drafts,options={}){
  const {resources}=exportInsomniaV4Collection(drafts,options);const root=resources[0],byParent=new Map();
  for(const r of resources.slice(1)){if(!byParent.has(r.parentId))byParent.set(r.parentId,[]);byParent.get(r.parentId).push(r);}
  function walk(parent){return (byParent.get(parent)||[]).filter(r=>r._type==='request'||r._type==='request_group').map((r,i)=>{
    if(r._type==='request_group')return {name:r.name,meta:{...meta(r),sortKey:i},children:walk(r._id)};
    const examples=(byParent.get(r._id)||[]).filter(e=>e._type==='example').map(e=>({name:e.name,meta:meta(e),request:e.request,response:e.response}));
    return {name:r.name,url:r.url,method:r.method,meta:{...meta(r),sortKey:i},body:r.body,headers:r.headers,parameters:r.parameters,authentication:r.authentication,scripts:scripts(r),pathParameters:null,...(examples.length?{examples}:{})};
  });}
  const doc={type:COLLECTION,schema_version:'5.1',name:root.name,meta:{id:'wrk_pakpost_collection',...(root.description?{description:root.description}:{})},scripts:scripts(root),collection:walk(root._id)};
  if(options.variables?.length)doc.environments=exportEnv({name:'Base Environment',variables:options.variables},options.includeSecrets);
  return doc;
}
export function insomniaV5Environments(doc){
  if(!isInsomniaV5(doc))return null;
  const base=doc.environments;if(!base)return [];
  const subs=list(base.subEnvironments);if(subs.length>49)throw Error('Too many Insomnia environments.');
  function convert(env,inherit=false){
    const values=inherit?{...obj(base.data),...obj(env.data)}:obj(env.data);
    const secrets=new Set([...(inherit?list(base.confidentialKeys):[]),...list(env.confidentialKeys)]);
    const variables=Object.entries(values).map(([key,value])=>({key,value:variable(typeof value==='object'?JSON.stringify(value):value),isSecret:secrets.has(key)||insomniaCredentialName(key)}));
    if(variables.length>100)throw Error('Insomnia environment exceeds 100 variables.');
    const seen=new Set();for(const row of variables){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(row.key)||seen.has(row.key.toLowerCase())||row.value.length>8192)throw Error('Invalid, duplicate or oversized Insomnia environment variable.');seen.add(row.key.toLowerCase());}
    return {name:text(env.name||doc.name||'Insomnia environment').slice(0,120),variables};
  }
  return [convert(base),...subs.map(e=>convert(e,true))].filter(e=>e.variables.length);
}
export function parseInsomniaV5(doc,options={}){
  if(!isInsomniaV5(doc))throw Error('Expected Insomnia v5 document.');
  if(doc.schema_version&&!['5.0','5.1'].includes(String(doc.schema_version)))throw Error('Unsupported Insomnia schema version.');
  const environments=insomniaV5Environments(doc);
  if(doc.type===ENVIRONMENT){if(!environments.length)throw Error('Insomnia document has no environments.');return {kind:'environment',requests:[],environments};}
  const limit=boundedImportLimit(options.maxRequests);const resources=[];let count=0,folders=0,seq=0;const warnings=new Set();
  const root={_id:'wrk_import',_type:'workspace',name:doc.name,description:doc.meta?.description,preRequestScript:doc.scripts?.preRequest,afterResponseScript:doc.scripts?.afterResponse};resources.push(root);
  function warnScope(node){if(list(node.headers).length||Object.keys(obj(node.authentication)).length||Object.keys(obj(node.environment)).length)warnings.add('Collection/folder inherited headers, auth or folder variables require manual review.');}
  warnScope(doc);
  function walk(items,parent,depth){if(depth>16)throw Error('Insomnia folder depth exceeds 16.');if(items!=null&&!Array.isArray(items))throw Error('Invalid Insomnia collection items.');
    for(const item of list(items)){
      if(!item||typeof item!=='object')throw Error('Invalid Insomnia collection item.');
      const id=`item_${++seq}`,description=text(item.meta?.description??item.description),hooks={preRequestScript:item.scripts?.preRequest,afterResponseScript:item.scripts?.afterResponse};
      if(Array.isArray(item.children)||!item.method&&!item.url&&item.children===undefined){if(++folders>10000)throw Error('Insomnia folder limit exceeded.');warnScope(item);resources.push({_id:id,_type:'request_group',parentId:parent,name:item.name,description,...hooks});walk(item.children,id,depth+1);continue;}
      if(typeof item.method!=='string'||typeof item.url!=='string'||!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS','TRACE'].includes(item.method.toUpperCase()))throw Error('Unsupported non-HTTP Insomnia request.');
      if(++count>limit)throw Error(`Import limit: maximum ${limit} requests`);
      if(list(item.pathParameters).length)warnings.add('Insomnia path parameters require review.');
      const req={_id:id,_type:'request',parentId:parent,name:item.name,description,url:item.url,method:item.method,body:item.body,headers:item.headers,parameters:item.parameters,authentication:item.authentication,...hooks};resources.push(req);
      if(list(item.examples).length>15)warnings.add('PakPost retains up to 15 examples per request.');
      for(const e of list(item.examples).slice(0,15))resources.push({_id:`exp_import_${++seq}`,_type:'example',parentId:id,name:e.name,description:e.meta?.description,request:e.request,response:e.response});
    }
  }
  walk(doc.collection,root._id,0);
  const result=parseInsomniaV4({__export_format:4,resources},options);
  if(environments.length){const base=doc.environments;const baseName=text(base?.name||doc.name||'Insomnia environment').slice(0,120);const baseEnv=environments.find(e=>e.name===baseName);if(baseEnv&&result.collections[0])result.collections[0].variables=baseEnv.variables;}
  result.environments=environments;
  return {...result,warnings:[...new Set([...(result.warnings||[]),...warnings])]};
}
