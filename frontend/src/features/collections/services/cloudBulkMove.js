/** Preflight selected items against the loaded index; never infer folder identity from its name. */
export function planCloudBulkMove(keys,folders,requests){
  if(!Array.isArray(keys)||!keys.length||keys.length>200)throw Error('Select between 1 and 200 Cloud items');
  const folderById=new Map(folders.map(f=>[f.id,f])),requestById=new Map(requests.map(r=>[r.id,r]));
  const selectedFolders=new Set(),selectedRequests=new Set();
  for(const key of new Set(keys)){
    const colon=key.indexOf(':'),kind=key.slice(0,colon),id=key.slice(colon+1);
    if(kind==='folder'&&folderById.has(id))selectedFolders.add(id);
    else if(kind==='request'&&requestById.has(id))selectedRequests.add(id);
    else throw Error('Selected Cloud item is missing; reload and retry');
  }
  const ancestors=id=>{
    const seen=new Set();
    while(id){
      if(seen.has(id)||!folderById.has(id))throw Error('Invalid Cloud folder ancestry');
      seen.add(id);id=folderById.get(id).parentFolderId;
    }
    return seen;
  };
  const covered=id=>[...ancestors(id)].some(id=>selectedFolders.has(id));
  const roots=[...selectedFolders].filter(id=>!covered(folderById.get(id).parentFolderId));
  const subtrees=new Map(roots.map(id=>[id,[]]));
  for(const f of folders){
    for(const id of ancestors(f.id))if(subtrees.has(id))subtrees.get(id).push(f.id);
  }
  return {
    folders:roots.map(id=>{const f=folderById.get(id);return {id,version:f.version,parentFolderId:f.parentFolderId||null,subtreeIds:subtrees.get(id)};}),
    requestIds:[...selectedRequests].filter(id=>!covered(requestById.get(id).folderId)),
  };
}
