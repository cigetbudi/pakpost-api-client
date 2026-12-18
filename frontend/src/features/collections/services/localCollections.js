import {redactSavedRequest} from '../../requests/services/credentialPolicy.js';
import {normalizeImportedAuthorization} from '../../requests/services/importedAuthorization.js';
/** Browser-local imported collections. Nothing is sent to a remote workspace. */
import {blankDraft} from '../../import-export/services/draftFormat.js';
import {safeExportDraft} from '../../import-export/services/postmanExport.js';
import {validateCollectionVariableRows} from './collectionVariableSession.js';
import {collectionScripts} from './collectionScripts.js';
import {MAX_LOCAL_COLLECTIONS,localRequestLimit} from '../../import-export/services/importLimits.js';

const LIVE='pakpost_v5_collections_live';
const FALLBACK='pakpost_v5_collections_recovery';
export {MAX_BROWSER_LOCAL_REQUESTS,MAX_DESKTOP_LOCAL_REQUESTS,localRequestLimit} from '../../import-export/services/importLimits.js';
const MAX_BYTES=2*1024*1024;
const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`local-${Math.random().toString(36).slice(2)}`;

export function toLocalCollection(source,idFactory=uid){
  const requests=(source?.requests||[]).map(r=>({
    ...blankDraft(),...redactSavedRequest(normalizeImportedAuthorization(r)),
    id:idFactory(),
    requestName:String(r.requestName||r.name||'Imported Request'),
    folderPath:Array.isArray(r.folderPath)?r.folderPath.map(String):[],
    // Imported files store metadata only; never persist bytes.
    binaryFile:{name:r.binaryFile?.name||'',base64:''},
    formFields:(r.formFields||[]).map(f=>({...f,fileBase64:undefined})),
    responseExamples:(r.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}})),
    result:null,scriptLog:[],scriptTests:[],scriptError:'',
  }));
  return {id:idFactory(),name:String(source?.name||'Imported collection'),parentCollectionId:null,sortOrder:0,...collectionScripts(source),variables:(source?.variables||[]).map(v=>({key:String(v.key||''),value:String(v.value||''),isSecret:!!v.isSecret})),documentation:String(source?.documentation||''),folderDocs:{...(source?.folderDocs||{})},requests};
}

export function validateLibrary(collections,{maxRequests=localRequestLimit()}={}){
  if(!Array.isArray(collections)||collections.length>MAX_LOCAL_COLLECTIONS)throw Error(`Maximum ${MAX_LOCAL_COLLECTIONS} local collections.`);
  if(collections.reduce((total,c)=>total+(c.requests||[]).length,0)>maxRequests)throw Error(`Maximum ${maxRequests} local requests.`);
  const ids=new Set(collections.map(c=>c.id));
  if(ids.size!==collections.length)throw Error('Duplicate local collection IDs');
  for(const collection of collections){
    validateCollectionVariableRows(collection.variables||[]);
    collectionScripts(collection);
    if(collection.parentCollectionId&&(!ids.has(collection.parentCollectionId)||collection.parentCollectionId===collection.id))
      throw Error('Invalid local collection parent');
  }
  for(const item of collections){
    const seen=new Set([item.id]);let parent=item.parentCollectionId,depth=1;
    while(parent){
      if(seen.has(parent)||depth++>=12)throw Error('Collection nesting cycle or depth limit exceeded');
      seen.add(parent);
      parent=collections.find(c=>c.id===parent)?.parentCollectionId||null;
    }
  }
  return collections;
}

export function makeCollectionTree(requests,folderDocs={}){
  const root={folders:[],requests:[]};
  const childIndexes=new WeakMap();
  const ensure=path=>{
    let node=root;
    for(const segment of path){
      let children=childIndexes.get(node);
      if(!children){children=new Map();childIndexes.set(node,children);}
      let folder=children.get(segment);
      if(!folder){folder={name:segment,folders:[],requests:[]};children.set(segment,folder);node.folders.push(folder);}
      node=folder;
    }
    return node;
  };
  for(const key of Object.keys(folderDocs||{})){
    try{const path=JSON.parse(key);if(Array.isArray(path)&&path.length<=24&&path.every(s=>typeof s==='string'&&s.length))ensure(path);}catch{}
  }
  for(const request of requests||[])ensure(request.folderPath||[]).requests.push(request);
  return root;
}

export function filterCollectionTree(tree,search){
  const term=String(search||'').trim().toLowerCase();
  if(!term)return tree;
  const visit=node=>({
    requests:node.requests.filter(r=>`${r.requestName||r.name} ${r.method} ${r.url}`.toLowerCase().includes(term)),
    folders:node.folders.map(f=>f.name.toLowerCase().includes(term)?f:{name:f.name,...visit(f)})
      .filter(f=>f.name.toLowerCase().includes(term)||f.requests.length||f.folders.length),
  });
  return visit(tree);
}

// Per explorer instance; weak keys and one cached term per collection avoid
// retaining closed collections or accumulating an unbounded search history.
export function createCollectionTreeCache(){
  const cache=new WeakMap();
  return (requests,folderDocs,search='')=>{
    let entry=cache.get(requests);
    if(!entry||entry.folderDocs!==folderDocs){
      entry={folderDocs,tree:makeCollectionTree(requests,folderDocs),term:'',filtered:null};
      cache.set(requests,entry);
    }
    const term=String(search||'').trim().toLowerCase();
    if(!term)return entry.tree;
    if(entry.term!==term){entry.term=term;entry.filtered=filterCollectionTree(entry.tree,term);}
    return entry.filtered;
  };
}

// Recovery-safe snapshot. Secrets are deliberately omitted from disk persistence.
export function safeLocalCollectionsSnapshot(collections) {
  validateLibrary(collections);
  return {version:1,collections:collections.map(c=>({...c,
    variables:(c.variables||[]).map(v=>v.isSecret?{...v,value:''}:v),
    requests:(c.requests||[]).map(r=>safeExportDraft(redactSavedRequest(r),false)),
  }))};
}

export function readLocalCollections(){
  if(typeof sessionStorage==='undefined')return [];
  for(const [store,key] of [[sessionStorage,LIVE],[localStorage,FALLBACK]]){
    try{
      const data=JSON.parse(store.getItem(key)||'null');
      if(data?.version===1&&Array.isArray(data.collections))return validateLibrary(data.collections);
    }catch{/* Storage disabled, corrupt, or over limits. */}
  }
  return [];
}

export function writeLocalCollections(collections){
  try{
    validateLibrary(collections);
    const normalized=collections.map(c=>({...c,requests:c.requests.map(r=>({...redactSavedRequest(r),
      binaryFile:{name:r.binaryFile?.name||'',base64:''},
      formFields:(r.formFields||[]).map(f=>({...f,fileBase64:undefined})),
      responseExamples:(r.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}})),
      result:null,scriptLog:[],scriptTests:[],scriptError:''
    }))}));
    const live=JSON.stringify({version:1,collections:normalized});
    if(live.length<=MAX_BYTES)sessionStorage.setItem(LIVE,live);
    // Request credentials are cleared in both snapshots; collection variable session behavior is unchanged.
    const fallback=JSON.stringify({version:1,collections:normalized.map(c=>({...c,
      variables:(c.variables||[]).map(v=>v.isSecret?{...v,value:''}:v),
      requests:c.requests.map(r=>safeExportDraft(redactSavedRequest(r),false))}))});
    if(fallback.length<=MAX_BYTES)localStorage.setItem(FALLBACK,fallback);
  }catch{/* Persistence must never interrupt request editing. */}
}
