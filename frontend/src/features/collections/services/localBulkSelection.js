import {flattenLocalRows} from './flatLocalTree.js';
import {reorderRequestGroup,groupDragPreview} from './groupDrag.js';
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
const prefixKeys=(path,includeSelf=true)=>Array.from({length:Math.max(0,path.length-(includeSelf?0:1))},(_,i)=>JSON.stringify(path.slice(0,i+1)));
export const MAX_LOCAL_BULK_ITEMS=10000;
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
  return flattenLocalRows(node,collectionId,expanded,search,[],path).map(row=>localTargetKey({
    type:row.kind,collectionId,folderPath:row.path,requestId:row.request?.id,exampleId:row.example?.id,
  }));
}

// Resolve every target before mutating. Reject stale/ambiguous IDs. A selected
// ancestor covers its descendants; an example alone never covers its parent.
export function planLocalTargets(collections,items){
  if(!Array.isArray(items)||!items.length||items.length>MAX_LOCAL_BULK_ITEMS)throw Error(`Select between 1 and ${MAX_LOCAL_BULK_ITEMS} Local items`);
  const byCollection=new Map(collections.map(c=>[c.id,c]));
  const unique=[...new Map(items.map(item=>[localTargetKey(item),item])).values()];
  const indexes=new Map();
  const indexFor=c=>{
    if(!indexes.has(c.id)){
      const requests=new Map();
      for(const row of c.requests||[])requests.set(row.id,requests.has(row.id)?null:row);
      const paths=new Set(allPaths(c).flatMap(path=>prefixKeys(path)));
      indexes.set(c.id,{requests,paths});
    }
    return indexes.get(c.id);
  };
  const resolved=unique.map(item=>{
    const c=byCollection.get(item.collectionId);
    if(!c)throw Error('Selected collection no longer exists');
    const index=indexFor(c);
    if(item.type==='folder'){
      if(!Array.isArray(item.folderPath)||!index.paths.has(JSON.stringify(item.folderPath)))throw Error('Selected folder no longer exists');
      return {...item,folderPath:[...item.folderPath]};
    }
    if(!['request','example'].includes(item.type))throw Error('Unsupported Local item');
    const request=index.requests.get(item.requestId);
    if(!request)throw Error('Selected request missing or ambiguous');
    if(item.type==='example'&&(request.responseExamples||[]).filter(e=>e.id===item.exampleId).length!==1)
      throw Error('Selected example missing or ambiguous');
    return {...item,folderPath:request.folderPath||[]};
  });
  const folders=new Set(resolved.filter(i=>i.type==='folder').map(i=>JSON.stringify([i.collectionId,i.folderPath])));
  const requests=new Set(resolved.filter(i=>i.type==='request').map(i=>localRequestIdentity(i.collectionId,i.requestId)));
  return resolved.filter(item=>!prefixKeys(item.folderPath,item.type!=='folder').some(key=>folders.has(JSON.stringify([item.collectionId,JSON.parse(key)])))&&
    !(item.type==='example'&&requests.has(localRequestIdentity(item.collectionId,item.requestId))));
}

// Use existing folder move validation, but group request and example mutations
// into one immutable state update instead of repeated whole-library writes.
export function applyLocalBulk(collections,{action,items,targetCollectionId,targetFolderPath=[],beforeRequestId,placement='before'},applyLocalAction,validateLibrary){
  const targets=planLocalTargets(collections,items);
  const byCollection=new Map();
  for(const item of targets){
    if(!byCollection.has(item.collectionId))byCollection.set(item.collectionId,[]);
    byCollection.get(item.collectionId).push(item);
  }
  if(action==='bulkDelete'){
    const next=collections.map(c=>{
      const selected=byCollection.get(c.id);if(!selected)return c;
      const folders=new Set(selected.filter(i=>i.type==='folder').map(i=>JSON.stringify(i.folderPath)));
      const requests=new Set(selected.filter(i=>i.type==='request').map(i=>i.requestId));
      const examples=new Map();
      for(const item of selected.filter(i=>i.type==='example')){
        if(!examples.has(item.requestId))examples.set(item.requestId,new Set());
        examples.get(item.requestId).add(item.exampleId);
      }
      const removed=path=>prefixKeys(path||[]).some(key=>folders.has(key));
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
  if(beforeRequestId){
    const anchor=destination.requests.find(row=>row.id===beforeRequestId);
    const samePath=path=>JSON.stringify(path||[])===JSON.stringify(targetFolderPath);
    if(!anchor||!samePath(anchor.folderPath)||targets.some(i=>i.type!=='request'||i.collectionId!==targetCollectionId||!samePath(i.folderPath)))
      throw Error('Reorder selected requests within the same folder');
    const reordered=reorderRequestGroup(destination.requests,targets.map(i=>i.requestId),beforeRequestId,placement);
    return {collections:validateLibrary(collections.map(c=>c.id===targetCollectionId?{...c,requests:reordered}:c)),targets};
  }
  if(targets.some(i=>i.type==='folder'&&i.collectionId===targetCollectionId&&prefix(targetFolderPath,i.folderPath)))
    throw Error('Cannot move into a selected folder or its descendants');
  // Validate all moves on a private snapshot. Nothing is published if one fails.
  let next=collections;
  const folderTargets=targets.filter(i=>i.type==='folder');
  if(folderTargets.length>500)throw Error('Move at most 500 independent folders per operation');
  for(const item of folderTargets){
    const from=next.find(c=>c.id===item.collectionId),to=next.find(c=>c.id===targetCollectionId);
    if(from!==to){
      const ids=new Set(to.requests.map(r=>r.id));
      if(from.requests.some(r=>prefix(r.folderPath||[],item.folderPath)&&ids.has(r.id)))throw Error('Request ID collision in destination');
    }
    next=applyLocalAction(next,{...item,type:'moveFolder',targetCollectionId,targetFolderPath});
  }
  const requests=targets.filter(i=>i.type==='request');
  if(requests.length){
    const moving=new Map(),ordered=[],requestIndex=new Map();
    for(const c of next)for(const row of c.requests)requestIndex.set(localRequestIdentity(c.id,row.id),row);
    for(const item of requests){
      const row=requestIndex.get(localRequestIdentity(item.collectionId,item.requestId));
      if(!row)throw Error('Selected request no longer exists');
      moving.set(localRequestIdentity(item.collectionId,item.requestId),true);
      ordered.push({...row,folderPath:[...targetFolderPath]});
    }
    const sources=new Set(requests.map(item=>item.collectionId));
    next=next.map(c=>sources.has(c.id)?{...c,requests:c.requests.filter(r=>!moving.has(localRequestIdentity(c.id,r.id)))}:c);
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

// Freeze the selected group when dragging starts, including unmounted rows.
export function localGroupDragDetails(collections,selectedItems){
  const targets=planLocalTargets(collections,selectedItems);
  if(targets.some(item=>item.type==='example'))throw Error('Response examples cannot be moved');
  const requests=new Map();
  for(const c of collections)for(const r of c.requests)requests.set(localRequestIdentity(c.id,r.id),r);
  const items=targets.map(item=>{
    if(item.type==='folder')return {label:item.folderPath.at(-1)};
    const row=requests.get(localRequestIdentity(item.collectionId,item.requestId));
    return {label:row.requestName||row.name,method:row.method};
  });
  return {bulkItems:targets,preview:groupDragPreview(items)};
}
export function canReorderLocalDrag(drag,collectionId,path,targetId){
  if(!drag)return false;
  if(!drag.bulkItems)return drag.requestId!==targetId;
  return drag.bulkItems.every(item=>item.type==='request'&&item.collectionId===collectionId&&
    item.requestId!==targetId&&JSON.stringify(item.folderPath||[])===JSON.stringify(path||[]));
}
