import {selectCloudItem} from './cloudSelection.js';
export const emptyCloudExamples=()=>({requestId:'',requestName:'',ids:[],anchor:''});
export function chooseCloudExample(previous,requestId,requestName,id,visible,{toggle=false,range=false,all=false}={}){
  const keys=[...new Set(visible)];
  if(!keys.includes(id))return emptyCloudExamples();
  const current=previous.requestId===requestId?previous:emptyCloudExamples();
  const result=all?{keys,anchor:id}:selectCloudItem(current.ids.filter(k=>keys.includes(k)),current.anchor,id,keys,{toggle,range});
  return {requestId,requestName,ids:result.keys,anchor:result.anchor};
}
export function cloudExampleDeleteIds(group,requestId,focusedId){
  return group.requestId===requestId&&group.ids.includes(focusedId)?[...group.ids]:[focusedId];
}
export function removeCloudExamples(examples,ids){
  if(!Array.isArray(ids)||ids.length<1||ids.length>15||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)
    throw Error('Select between 1 and 15 distinct response examples');
  const selected=new Set(ids);
  for(const id of selected)if(examples.filter(example=>example.id===id).length!==1)throw Error('Saved response example missing or ambiguous; reload and retry');
  return examples.filter(example=>!selected.has(example.id));
}
