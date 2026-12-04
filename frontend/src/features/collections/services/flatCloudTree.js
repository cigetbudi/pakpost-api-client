import {filterCloudRequests} from './cloudRenderBudget.js';
/** Flatten a loaded Cloud index; server-paged branches must not use this path. */
export function flattenCloudRows(branch,depth,{expanded={},folderDefaultOpen=false,folderSort={},sortByName=false,renderDraft}={}){
  const rows=[],stack=[{kind:'branch',branch,depth}];
  while(stack.length){
    const item=stack.pop();
    if(item.kind!=='branch'){rows.push(item);continue;}
    const {branch,depth}=item;
    const sort=folderSort[branch.id]??(sortByName?'name':'manual');
    const requests=filterCloudRequests(branch.requests,'',sort==='name'||sort==='method'?sort:false);
    const drafts=renderDraft?.(branch.id,depth)||[];
    for(let i=drafts.length-1;i>=0;i--)stack.push({kind:'draft',id:`draft:${drafts[i].key??i}:${branch.id}`,element:drafts[i]});
    for(let i=requests.length-1;i>=0;i--)stack.push({kind:'request',id:`request:${requests[i].id}`,request:requests[i],depth});
    for(let i=branch.folders.length-1;i>=0;i--){
      const folder=branch.folders[i],opened=expanded[folder.id]??folderDefaultOpen;
      if(opened)stack.push({kind:'branch',branch:folder,depth:depth+1});
      stack.push({kind:'folder',id:`folder:${folder.id}`,folder,depth,opened});
    }
  }
  return rows;
}
