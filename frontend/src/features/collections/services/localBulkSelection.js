export const localTargetKey = item => JSON.stringify([
  item.type,item.collectionId,
  item.type==='folder'?item.folderPath:item.requestId,
  item.type==='example'?item.exampleId:null,
]);
export function localTargetFromKey(key){
  const [type,collectionId,identity,exampleId]=JSON.parse(key);
  if(type==='folder')return {type,collectionId,folderPath:identity};
  if(type==='request')return {type,collectionId,requestId:identity};
  if(type==='example')return {type,collectionId,requestId:identity,exampleId};
  throw Error('Unknown Local selection type');
}
const prefix=(path,base)=>base.length<=path.length&&base.every((name,i)=>path[i]===name);
const pathEqual=(a,b)=>a.length===b.length&&prefix(a,b);
export const localRequestIdentity=(collectionId,requestId)=>JSON.stringify([collectionId,requestId]);
function allPaths(collection){
  const paths=(collection.requests||[]).map(r=>r.folderPath||[]);
  for(const key of Object.keys(collection.folderDocs||{})){
    try{const path=JSON.parse(key);if(Array.isArray(path))paths.push(path);}catch{}
  }
  return paths;
}
function hasFolder(collection,path){return Array.isArray(path)&&path.length>0&&allPaths(collection).some(p=>prefix(p,path));}

// Order mirrors the recursive renderer, including rows outside its viewport.
export function collectLocalVisibleKeys(node,collectionId,expanded,search='',path=[]){
  if(!node)return [];
  const keys=[],term=String(search||'').trim().toLowerCase();
  for(const folder of node.folders){
    const folderPath=[...path,folder.name];
    keys.push(localTargetKey({type:'folder',collectionId,folderPath}));
    if(search||expanded[`${collectionId}:${JSON.stringify(folderPath)}`]===true)
      keys.push(...collectLocalVisibleKeys(folder,collectionId,expanded,search,folderPath));
  }
  for(const request of node.requests){
    keys.push(localTargetKey({type:'request',collectionId,requestId:request.id}));
    if(!(expanded[`examples:${collectionId}:${request.id}`]??!!search))continue;
    const label=String(request.requestName||request.name||'').toLowerCase();
    for(const example of request.responseExamples||[]){
      if(term&&!label.includes(term)&&!`${example.name} ${example.statusCode} ${example.reasonPhrase||''}`.toLowerCase().includes(term))continue;
      keys.push(localTargetKey({type:'example',collectionId,requestId:request.id,exampleId:example.id}));
    }
  }
  return keys;
}

// Resolve every target before mutating. Reject stale/ambiguous IDs. A selected
// ancestor covers its descendants; an example alone never covers its parent.
export function planLocalTargets(collections,items){
  if(!Array.isArray(items)||!items.length||items.length>500)throw Error('Select between 1 and 500 Local items');
  const byCollection=new Map(collections.map(c=>[c.id,c]));
  const unique=[...new Map(items.map(item=>[localTargetKey(item),item])).values()];
  const resolved=unique.map(item=>{
    const c=byCollection.get(item.collectionId);
    if(!c)throw Error('Selected collection no longer exists');
    if(item.type==='folder'){
      if(!hasFolder(c,item.folderPath))throw Error('Selected folder no longer exists');
      return {...item,folderPath:[...item.folderPath]};
    }
    if(!['request','example'].includes(item.type))throw Error('Unsupported Local item');
    const matches=c.requests.filter(r=>r.id===item.requestId);
    if(matches.length!==1)throw Error('Selected request missing or ambiguous');
    const request=matches[0];
    if(item.type==='example'&&(request.responseExamples||[]).filter(e=>e.id===item.exampleId).length!==1)
      throw Error('Selected example missing or ambiguous');
    return {...item,folderPath:request.folderPath||[]};
  });
  const folders=resolved.filter(i=>i.type==='folder');
  const requests=new Set(resolved.filter(i=>i.type==='request').map(i=>localRequestIdentity(i.collectionId,i.requestId)));
  return resolved.filter(item=>!folders.some(f=>f!==item&&f.collectionId===item.collectionId&&
    prefix(item.folderPath,f.folderPath)&&(item.type!=='folder'||!pathEqual(item.folderPath,f.folderPath)))&&
    !(item.type==='example'&&requests.has(localRequestIdentity(item.collectionId,item.requestId))));
}

// Use existing folder move validation, but group request and example mutations
// into one immutable state update instead of repeated whole-library writes.
export function applyLocalBulk(collections,{action,items,targetCollectionId,targetFolderPath=[]},applyLocalAction,validateLibrary){
  const targets=planLocalTargets(collections,items);
  const byCollection=new Map();
  for(const item of targets){
    if(!byCollection.has(item.collectionId))byCollection.set(item.collectionId,[]);
    byCollection.get(item.collectionId).push(item);
  }
  if(action==='bulkDelete'){
    const next=collections.map(c=>{
      const selected=byCollection.get(c.id);if(!selected)return c;
      const folders=selected.filter(i=>i.type==='folder').map(i=>i.folderPath);
      const requests=new Set(selected.filter(i=>i.type==='request').map(i=>i.requestId));
      const examples=new Map();
      for(const item of selected.filter(i=>i.type==='example')){
        if(!examples.has(item.requestId))examples.set(item.requestId,new Set());
        examples.get(item.requestId).add(item.exampleId);
      }
      const removed=path=>folders.some(f=>prefix(path||[],f));
      return {...c,requests:c.requests.filter(r=>!requests.has(r.id)&&!removed(r.folderPath)).map(r=>
        examples.has(r.id)?{...r,responseExamples:(r.responseExamples||[]).filter(e=>!examples.get(r.id).has(e.id))}:r),
        folderDocs:Object.fromEntries(Object.entries(c.folderDocs||{}).filter(([key])=>{try{return !removed(JSON.parse(key));}catch{return true;}}))};
    });
    return {collections:validateLibrary(next),targets};
  }
  if(action!=='bulkMove'||targets.some(i=>i.type==='example'))throw Error('Only requests and folders can be moved');
  const destination=collections.find(c=>c.id===targetCollectionId);
  if(!destination||!Array.isArray(targetFolderPath)||(targetFolderPath.length&&!hasFolder(destination,targetFolderPath)))
    throw Error('Destination no longer exists');
  if(targets.some(i=>i.type==='folder'&&i.collectionId===targetCollectionId&&prefix(targetFolderPath,i.folderPath)))
    throw Error('Cannot move into a selected folder or its descendants');
  // Validate all moves on a private snapshot. Nothing is published if one fails.
  let next=collections;
  for(const item of targets.filter(i=>i.type==='folder')){
    const from=next.find(c=>c.id===item.collectionId),to=next.find(c=>c.id===targetCollectionId);
    if(from!==to){
      const ids=new Set(to.requests.map(r=>r.id));
      if(from.requests.some(r=>prefix(r.folderPath||[],item.folderPath)&&ids.has(r.id)))throw Error('Request ID collision in destination');
    }
    next=applyLocalAction(next,{...item,type:'moveFolder',targetCollectionId,targetFolderPath});
  }
  const requests=targets.filter(i=>i.type==='request');
  if(requests.length){
    const moving=new Map(),ordered=[];
    for(const item of requests){
      const row=next.find(c=>c.id===item.collectionId)?.requests.find(r=>r.id===item.requestId);
      if(!row)throw Error('Selected request no longer exists');
      moving.set(localRequestIdentity(item.collectionId,item.requestId),true);
      ordered.push({...row,folderPath:[...targetFolderPath]});
    }
    next=next.map(c=>({...c,requests:c.requests.filter(r=>!moving.has(localRequestIdentity(c.id,r.id)))}));
    const to=next.find(c=>c.id===targetCollectionId);
    const ids=new Set(to.requests.map(r=>r.id));
    for(const request of ordered){if(ids.has(request.id))throw Error('Request ID collision in destination');ids.add(request.id);}
    next=next.map(c=>c.id===targetCollectionId?{...c,requests:[...c.requests,...ordered]}:c);
  }
  return {collections:validateLibrary(next),targets};
}

export function localSourceAfterBulk(source,collections,targets,operation){
  if(source?.scope!=='local')return source;
  const row=collections.find(c=>c.id===source.collectionId)?.requests.find(r=>r.id===source.requestId);
  const path=row?.folderPath||source.folderPath||[];
  const item=targets.find(i=>i.collectionId===source.collectionId&&(
    i.type==='folder'?prefix(path,i.folderPath):i.type==='request'&&i.requestId===source.requestId));
  if(!item)return source;
  if(operation.action==='bulkDelete')return null;
  const folderPath=item.type==='folder'?[...operation.targetFolderPath,item.folderPath.at(-1),...path.slice(item.folderPath.length)]:[...operation.targetFolderPath];
  return {...source,collectionId:operation.targetCollectionId,folderPath};
}
export function localDeletedExampleIds(source,targets){
  if(source?.scope!=='local')return new Set();
  return new Set(targets.filter(i=>i.type==='example'&&i.collectionId===source.collectionId&&i.requestId===source.requestId).map(i=>i.exampleId));
}
