import {arrangeCollections,collectionParentChain,visibleCollectionNodes} from './collectionHierarchy.js';
import {groupDragPreview} from './groupDrag.js';

export function planCollectionGroup(collections,ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>200)throw Error('Select 1–200 collections');
  const chosen=new Set(ids),all=new Set(collections.map(c=>c.id));
  if(chosen.size!==ids.length||ids.some(id=>!all.has(id)))throw Error('Collection selection is stale');
  const ordered=visibleCollectionNodes(collections).map(n=>n.collection).filter(c=>chosen.has(c.id));
  if(ordered.length!==chosen.size)throw Error('Invalid collection hierarchy');
  return ordered;
}
export function planCollectionDeletion(collections,ids){
  const selected=planCollectionGroup(collections,ids),chosen=new Set(ids);
  if(collections.some(c=>chosen.has(c.parentCollectionId)&&!chosen.has(c.id)))throw Error('Select all subcollections before deleting their parent, or move them elsewhere.');
  return selected.sort((a,b)=>collectionParentChain(collections,b.id).length-collectionParentChain(collections,a.id).length).map(c=>c.id);
}
export function planCollectionMove(collections,ids,targetId,placement){
  const selected=planCollectionGroup(collections,ids),chosen=new Set(ids);
  const roots=selected.filter(c=>!collectionParentChain(collections,c.id).slice(1).some(id=>chosen.has(id)));
  if(placement!=='root'&&collectionParentChain(collections,targetId).some(id=>chosen.has(id)))throw Error('Cannot drop into a selected collection or its descendants');
  let next=collections,steps=[];
  for(const c of roots){
    const step={sourceId:c.id,targetId,placement};
    next=arrangeCollections(next,c.id,targetId,placement);steps.push(step);
    if(placement==='after')targetId=c.id;
  }
  return {collections:next,steps};
}
export function collectionGroupDrag(collections,selection,id){
  const ids=selection.includes(id)?selection:[id];
  const rows=planCollectionGroup(collections,ids);
  return {collectionId:id,collectionIds:rows.map(c=>c.id),preview:groupDragPreview(rows.map(c=>({label:c.name})))};
}
