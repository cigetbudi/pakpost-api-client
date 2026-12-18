/** Fixed-height rows for one open Local collection. No DOM or React dependency. */
export function localVisibleExamples(request,search=''){
  const term=String(search||'').trim().toLowerCase();
  const label=String(request.requestName||request.name||'').toLowerCase();
  const examples=request.responseExamples||[];
  if(!term||label.includes(term))return examples;
  return examples.filter(example=>`${example.name} ${example.statusCode} ${example.reasonPhrase||''}`.toLowerCase().includes(term));
}
export function flattenLocalRows(node,collectionId,expanded,search='',pendingTabs=[],rootPath=[],rootDepth=0){
  if(!node)return [];
  const rows=[],drafts=new Map(),term=String(search||'').toLowerCase();
  for(const tab of pendingTabs||[]){
    if(tab.source?.collectionId!==collectionId||(term&&!tab.name.toLowerCase().includes(term)))continue;
    const key=JSON.stringify(tab.source.folderPath||[]);
    if(!drafts.has(key))drafts.set(key,[]);
    drafts.get(key).push(tab);
  }
  const visit=(branch,path,depth)=>{
    for(const folder of branch.folders){
      const folderPath=[...path,folder.name],key=`${collectionId}:${JSON.stringify(folderPath)}`;
      const opened=!!search||expanded[key]===true;
      rows.push({id:`folder:${key}`,windowKey:JSON.stringify(['folder',collectionId,folderPath]),kind:'folder',folder,path:folderPath,depth,opened});
      if(opened)visit(folder,folderPath,depth+1);
    }
    for(const tab of drafts.get(JSON.stringify(path))||[])rows.push({id:`draft:${tab.id}`,windowKey:JSON.stringify(['draft',tab.id]),kind:'draft',tab,depth});
    for(const request of branch.requests){
      const examples=localVisibleExamples(request,search),exampleKey=`examples:${collectionId}:${request.id}`;
      const examplesOpen=expanded[exampleKey]??!!search;
      rows.push({id:request.id,windowKey:JSON.stringify(['request',collectionId,request.id]),kind:'request',request,path,depth,examples,exampleKey,examplesOpen});
      if(examplesOpen)for(const example of examples)rows.push({id:`example:${request.id}:${example.id}`,windowKey:JSON.stringify(['example',collectionId,request.id,example.id]),kind:'example',request,example,depth});
    }
  };
  visit(node,rootPath,rootDepth);
  return rows;
}
