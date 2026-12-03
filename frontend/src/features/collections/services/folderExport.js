/** A folder export must never include sibling requests or documentation. */
export function selectFolderExport(collection,path){
  const inside=other=>Array.isArray(other)&&path.every((name,i)=>other[i]===name);
  const docs={};
  for(const [key,value] of Object.entries(collection.folderDocs||{})){
    let names;try{names=JSON.parse(key)}catch{continue;}
    if(inside(names)&&names.length>path.length)docs[JSON.stringify(names.slice(path.length))]=value;
  }
  return {...collection,name:path.at(-1),documentation:collection.folderDocs?.[JSON.stringify(path)]||'',folderDocs:docs,
    folderPaths:(collection.folderPaths||[]).filter(inside).map(x=>x.slice(path.length)).filter(x=>x.length),
    requests:(collection.requests||[]).filter(r=>inside(r.folderPath)).map(r=>({...r,folderPath:r.folderPath.slice(path.length)}))};
}
