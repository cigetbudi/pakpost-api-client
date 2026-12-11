const prefix=(path,base)=>Array.isArray(path)&&base.length<=path.length&&base.every((part,i)=>part===path[i]);
const parsePath=key=>{try{const p=JSON.parse(key);return Array.isArray(p)?p:null;}catch{return null;}};
export function duplicateLocalFolder(collection,path,idFactory){
  if(!Array.isArray(path)||!path.length)throw Error('Folder path required');
  const docs=Object.entries(collection.folderDocs||{}).map(([key,value])=>({path:parsePath(key),value})).filter(x=>x.path);
  const paths=[...docs.map(x=>x.path),...collection.requests.map(r=>r.folderPath||[])];
  if(!paths.some(p=>prefix(p,path)))throw Error('Folder not found');
  const parent=path.slice(0,-1);
  const siblings=new Set(paths.filter(p=>prefix(p,parent)&&p.length>parent.length).map(p=>String(p[parent.length]).toLowerCase()));
  let n=1,name;
  do {const suffix=n===1?' (copy)':` (copy ${n})`;name=String(path.at(-1)).slice(0,120-suffix.length)+suffix;n++;}while(siblings.has(name.toLowerCase()));
  const target=[...parent,name];
  const remap=p=>[...target,...p.slice(path.length)];
  // Build an independent subtree before mutating the cloned library.
  const requests=collection.requests.filter(r=>prefix(r.folderPath||[],path)).map(r=>{
    const clone=structuredClone(r);
    return {...clone,id:idFactory(),folderPath:remap(r.folderPath||[]),
      responseExamples:(clone.responseExamples||[]).map(example=>({...example,id:idFactory()})),
      result:null,scriptLog:[],scriptTests:[],scriptError:''};
  });
  const folderDocs={...collection.folderDocs};
  for(const entry of docs)if(prefix(entry.path,path))folderDocs[JSON.stringify(remap(entry.path))]=entry.value;
  if(!Object.hasOwn(folderDocs,JSON.stringify(target)))folderDocs[JSON.stringify(target)]='';
  return {requests:[...collection.requests,...requests],folderDocs};
}
