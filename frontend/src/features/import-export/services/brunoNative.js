// Official Bruno grammar/serializer, imported by direct browser-safe subpaths.
// No dotenv, filesystem, CLI, evaluation or network calls during conversion.
import parseRequest from '@usebruno/lang/v2/src/bruToJson.js';
import writeRequest from '@usebruno/lang/v2/src/jsonToBru.js';
import {parseExample,writeExample} from './brunoNativeExamples.js';
import parseRoot from '@usebruno/lang/v2/src/collectionBruToJson.js';
import writeRoot from '@usebruno/lang/v2/src/jsonToCollectionBru.js';
import parseEnv from '@usebruno/lang/v2/src/envToJson.js';
import writeEnv from '@usebruno/lang/v2/src/jsonToEnv.js';
import {parseBrunoCollection,exportBrunoCollection,brunoEnvironmentRows,exportBrunoEnvironment} from './brunoJson.js';
import {protectInsomniaDraft,maskInsomniaBody,maskInsomniaRows,maskInsomniaUrl} from './insomniaCredentials.js';
import {sanitizeResponseExamples} from '../../requests/services/responseExamples.js';
import {brunoVariableTemplates} from './brunoNativeNames.js';
const list=x=>Array.isArray(x)?x:[];
const s=x=>String(x??'');
const marker='PakPost: original request unavailable';
const bodyModes={'none':'none','json':'json','text':'text','xml':'xml','form-urlencoded':'formUrlEncoded','multipart-form':'multipartForm','file':'file'};
const nativeModes=Object.fromEntries(Object.entries(bodyModes).map(([k,v])=>[v,k]));
const textRows=rows=>list(rows).map(r=>({...r,value:brunoVariableTemplates(r.value)}));
function parseSafe(parser,doc){
  // Parser errors can echo secret-bearing source lines: report filename only.
  try{return parser(doc.text.replace(/^\uFEFF/,''));}catch{throw Error(`Cannot parse Bruno file: ${doc.name}`);}
}
// Parse each top-level example separately. The published npm language package
// does not contain the example submodules available in the GitHub source.
function parseNativeRequest(text,name){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),base=[],examples=[];
  let block=false,example=null,settings=null,hasSettings=false;
  for(const line of lines){
    // The published @usebruno/lang 0.12.0 grammar predates request settings.
    // Consume only this top-level metadata block, never script/body content.
    if(settings!==null){
      if(/^}[ \t]*$/.test(line)){settings=null;continue;}
      if(line.trim()&&!/^ +[\w-]+:[^\r\n]*$/.test(line))throw Error(`Invalid Bruno settings block: ${name}`);
      continue;
    }
    if(!block&&example===null&&/^settings[ \t]*\{[ \t]*$/.test(line)){
      if(hasSettings)throw Error(`Duplicate Bruno settings block: ${name}`);
      hasSettings=true;settings=true;continue;
    }
    if(example!==null){
      if(line==='}'){
        const source=example.map(v=>v.replace(/^ {2}/,'')).join('\n');
        const parsed=parseSafe(parseExample,{text:source,name});
        if(!parsed?.request||!parsed?.response||parsed.error)throw Error(`Invalid Bruno example in ${name}`);
        examples.push(parsed);example=null;continue;
      }
      example.push(line);continue;
    }
    if(!block&&/^example[ \t]*\{[ \t]*$/.test(line)){example=[];continue;}
    base.push(line);
    if(block&&line==='}')block=false;
    else if(!block&&/^[^\s][^\r\n]*\{[ \t]*$/.test(line))block=true;
  }
  if(settings!==null)throw Error(`Unclosed Bruno settings block: ${name}`);
  if(example!==null)throw Error(`Unclosed Bruno example in ${name}`);
  const ast=parseSafe(parseRequest,{text:base.join('\n'),name});
  if(list(ast.examples).length)throw Error(`Unsupported Bruno example block layout: ${name}`);
  return {...ast,examples,hasSettings};
}
function serializeNativeRequest(request,examples,name){
  const base=writeRequest({...request,examples:[]}).trimEnd();
  const blocks=examples.map(ex=>{
    const content=writeExample(ex).trimEnd();
    if(!content)throw Error(`Bruno example serializer returned no content: ${name}`);
    return `example {\n${content.split(/\r?\n/).map(line=>'  '+line).join('\n')}\n}`;
  });
  const text=[base,...blocks].join('\n\n')+'\n';
  const parsed=parseNativeRequest(text,name);
  if(parsed.examples.length!==examples.length)throw Error(`Bruno example count mismatch: ${name} (${parsed.examples.length}/${examples.length})`);
  for(let i=0;i<examples.length;i++){
    const expected=examples[i],actual=parsed.examples[i];
    if(actual.name!==expected.name||Number(actual.response?.status)!==Number(expected.response.status)||actual.description!==expected.description&&!!expected.description||String(actual.response?.body?.content??'').trim()!==String(expected.response.body?.content??'').trim())throw Error(`Bruno example round-trip mismatch: ${name} (#${i+1})`);
  }
  return text;
}
export function parseBrunoNativeEnvironment(text,name){
  const env=parseSafe(parseEnv,{text,name});
  if(env.extends||env.externalSecrets)throw Error('Bruno inherited environments/external vaults need a resolved export.');
  return brunoEnvironmentRows({...env,name:name.split('/').pop().replace(/\.bru$/i,'')})[0];
}
function requestFromNative(ast){
  if(!ast.http||!ast.http.method)throw Error('Only native Bruno HTTP requests are supported.');
  const mode=bodyModes[ast.http.body||'none'];if(!mode)throw Error('Unsupported Bruno body mode: '+ast.http.body);
  const auth={...ast.auth,mode:ast.http.auth||'none'};
  for(const type of ['bearer','basic','apikey'])if(auth[type])auth[type]=Object.fromEntries(Object.entries(auth[type]).map(([k,v])=>[k,brunoVariableTemplates(v)]));
  const body={...ast.body,mode};
  if(['json','xml','text'].includes(mode))body[mode]=brunoVariableTemplates(body[mode]);
  if(['formUrlEncoded','multipartForm'].includes(mode))body[mode]=textRows(body[mode]);
  return {...ast,method:s(ast.http.method).toUpperCase(),url:brunoVariableTemplates(ast.http.url),auth,body,headers:textRows(ast.headers),params:textRows(ast.params)};
}
const seq=ast=>Number(ast?.meta?.seq)||0;
function nativeExample(ex){
  if(!ex?.response||ex.error)throw Error('Invalid Bruno response example.');
  const req=ex.request;
  if(req&&ex.description!==marker){
    const mode=bodyModes[req.body?.mode]||req.body?.mode||'none';
    return {...ex,request:{...req,url:brunoVariableTemplates(req.url),body:{...req.body,mode},headers:textRows(req.headers),params:textRows(req.params)}};
  }
  return {...ex,request:undefined};
}
export function parseBrunoNativeArchive(docs,{maxRequests}={}){
  const roots=docs.filter(d=>/(^|\/)bruno\.json$/.test(d.name));
  if(!roots.length){
    if(docs.length&&docs.every(d=>/^environments\/[^/]+\.bru$/i.test(d.name)))return {kind:'environment',collections:[],requests:[],environments:docs.map(d=>parseBrunoNativeEnvironment(d.text,d.name)),warnings:[]};
    return null;
  }
  if(roots.length!==1)throw Error('Import one native Bruno collection ZIP at a time.');
  const root=roots[0],prefix=root.name.slice(0,-'bruno.json'.length);
  if(docs.some(d=>!d.name.startsWith(prefix)))throw Error('Files outside the Bruno collection root are not supported.');
  let config;try{config=JSON.parse(root.text);}catch{throw Error('Invalid bruno.json');}
  if(config.type!=='collection'||typeof config.name!=='string')throw Error('Invalid Bruno collection metadata.');
  const files=new Map(docs.map(d=>[d.name.slice(prefix.length),d]));
  const base=files.has('collection.bru')?parseSafe(parseRoot,files.get('collection.bru')):{};
  const folders=new Map(),items=[],environments=[],warnings=new Set();
  function target(path){
    let parent=items,segments=[];
    for(const part of path){segments.push(part);const id=segments.join('/');
      if(!folders.has(id)){
        const f=files.get(id+'/folder.bru'),ast=f?parseSafe(parseRoot,f):{};
        const entry={name:ast.meta?.name||part,type:'folder',seq:seq(ast),items:[],root:{request:ast}};
        parent.push(entry);folders.set(id,entry);
      }
      parent=folders.get(id).items;
    }
    return parent;
  }
  for(const [name,doc] of files){
    if(name==='bruno.json'||name==='collection.bru')continue;
    if(/^environments\/[^/]+\.bru$/i.test(name)){environments.push(parseBrunoNativeEnvironment(doc.text,name));continue;}
    if(!name.endsWith('.bru'))throw Error(`Unsupported native Bruno archive entry: ${name}`);
    const parts=name.split('/'),file=parts.pop();
    if(file==='folder.bru'){target(parts);continue;}
    if(parts[0]==='environments')throw Error('Nested Bruno environment directories are unsupported.');
    const ast=parseNativeRequest(doc.text,doc.name),request=requestFromNative(ast);
    if(ast.hasSettings)warnings.add('Bruno request settings (URL encoding, timeout, redirects) are not imported; review PakPost transport settings before Send.');
    target(parts).push({type:'http',name:ast.meta?.name||file.slice(0,-4),seq:seq(ast),request,examples:list(ast.examples).map(nativeExample)});
  }
  function order(entries){entries.sort((a,b)=>a.seq-b.seq);for(const entry of entries)if(entry.items)order(entry.items);}
  order(items);
  if(environments.length>50)throw Error('Too many Bruno environments.');
  const parsed=parseBrunoCollection({name:config.name,brunoConfig:config,items,root:{request:base}},{maxRequests});
  warnings.add('Bruno scripts are imported as source, not executed. Review declarative variables, inherited headers/settings, and script API compatibility before Send. Hyphenated template names use underscores; review script string references manually.');
  return {...parsed,environments,warnings:[...parsed.warnings,...warnings]};
}
function segment(name){const out=s(name).replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g,'_').replace(/[. ]+$/,'').trim().slice(0,100);return !out||out==='.'||out==='..'?'Item':/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(out)?'_'+out:out;}
function uniqueSegment(name,used,extension=''){
  const base=segment(name);let result=base,n=2;while(used.has((result+extension).toLowerCase()))result=`${base.slice(0,90)}-${n++}`;used.add((result+extension).toLowerCase());return result;
}
function safeMeta(name){const value=s(name);if(/[\r\n]/.test(value))throw Error('Bruno item name cannot contain a newline.');return value;}
function exampleForBruno(ex){
  if(ex.isBinary)throw Error('Bruno native export does not support binary response examples.');
  const snap=ex.requestSnapshot;
  const mode={raw:snap?.contentType?.includes('json')?'json':snap?.contentType?.includes('xml')?'xml':'text',urlencoded:'formUrlEncoded',multipart:'multipartForm',none:'none',binary:'none'}[snap?.bodyMode]||'none';
  const body={mode};if(['json','xml','text'].includes(mode))body[mode]=maskInsomniaBody(snap?.body||'',snap?.contentType);
  if(['formUrlEncoded','multipartForm'].includes(mode))body[mode]=maskInsomniaRows(list(snap?.formFields).filter(f=>!f.fileName)).map(f=>({name:f.key,value:s(f.value),enabled:true,type:'text'}));
  const headers=Object.entries(ex.headers||{}).filter(([key])=>!/^(set-cookie|content-length)$/i.test(key)).map(([name,value])=>({name,value:s(value),enabled:true}));
  if(ex.contentType&&!headers.some(h=>h.name.toLowerCase()==='content-type'))headers.push({name:'Content-Type',value:ex.contentType,enabled:true});
  return {name:safeMeta(ex.name),description:snap?ex.description:marker,request:{url:snap?.url?maskInsomniaUrl(snap.url):'https://example.invalid/',method:snap?.method||'GET',headers:maskInsomniaRows(Object.entries(snap?.headers||{}).map(([key,value])=>({key,value}))).map(({key,value})=>({name:key,value,enabled:true})),params:[],body},response:{status:ex.statusCode,statusText:ex.reasonPhrase,headers,body:{type:ex.contentType?.includes('json')?'json':'text',content:maskInsomniaBody(ex.body,ex.contentType)}}};
}
export function exportBrunoNativeEnvironment(env,{includeSecrets=false}={}){
  const doc=exportBrunoEnvironment(env,{includeSecrets});
  // Native vars:secret stores names only. Include secrets is an explicit opt-in
  // to ordinary vars, which is how an actual value can travel in a .bru file.
  return writeEnv({variables:doc.variables.map(v=>({...v,secret:includeSecrets&&!env.variables?.find(x=>x.key===v.name)?.isRedacted?false:v.secret}))});
}
export function createBrunoNativeEntries(collection,environments=[],{includeSecrets=false}={}){
  const entries=[];const add=(name,text)=>entries.push({name,text:s(text)});
  const drafts=(collection?.requests||[]).map(d=>protectInsomniaDraft(d,includeSecrets));
  const doc=collection?exportBrunoCollection(drafts,{name:collection.name,localCollection:collection,includeSecrets}):null;
  // Match each exported request to its source by folder/name/order, not URL.
  const queues=new Map();for(const d of drafts){const key=JSON.stringify([d.folderPath||[],d.requestName||d.name||'Request']);if(!queues.has(key))queues.set(key,[]);queues.get(key).push(d);}
  if(doc){
    add('bruno.json',JSON.stringify(doc.brunoConfig,null,2)+'\n');add('collection.bru',writeRoot(doc.root.request));
    function walk(items,path,display){const used=new Set(['folder.bru','collection.bru','bruno.json','environments']);for(const item of items){
      if(item.type==='folder'){
        const dir=uniqueSegment(item.name,used),folder=[...path,dir];
        add([...folder,'folder.bru'].join('/'),writeRoot({...item.root.request,meta:{name:safeMeta(item.name),seq:item.seq}}));walk(item.items,folder,[...display,item.name]);continue;
      }
      const request=item.request,raw=queues.get(JSON.stringify([display,item.name]))?.shift();
      const examples=sanitizeResponseExamples(raw?.responseExamples).map(exampleForBruno);
      const native={...request,meta:{name:safeMeta(item.name),type:'http',seq:item.seq},http:{method:request.method.toLowerCase(),url:request.url,body:nativeModes[request.body.mode],auth:request.auth.mode},examples};
      const text=serializeNativeRequest(native,examples,item.name);
      add([...path,uniqueSegment(item.name,used,'.bru')+'.bru'].join('/'),text);
    }}walk(doc.items,[],[]);
  }
  const used=new Set();for(const env of environments)add('environments/'+uniqueSegment(env.name,used,'.bru')+'.bru',exportBrunoNativeEnvironment(env,{includeSecrets}));
  return entries;
}
