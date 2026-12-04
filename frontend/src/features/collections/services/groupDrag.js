// Preserve stored order, not Ctrl-click order. A selected target is a no-op.
export function reorderRequestGroup(rows, ids, targetId, placement){
  const selected=new Set(ids);
  if(!selected.size||selected.has(targetId)||!['before','after'].includes(placement))throw Error('Choose a different request as drop target');
  const moving=rows.filter(row=>selected.has(row.id));
  const remaining=rows.filter(row=>!selected.has(row.id));
  const index=remaining.findIndex(row=>row.id===targetId);
  if(moving.length!==selected.size||index<0)throw Error('Selected requests or destination no longer exist');
  remaining.splice(index+(placement==='after'?1:0),0,...moving);
  return remaining;
}
export function groupDragPreview(items){
  return {count:items.length,rows:items.slice(0,4).map(item=>({
    label:String(item.label||'Item').slice(0,180),method:String(item.method||'').slice(0,12),
  }))};
}
export function cloudRequestDragDetails(ids,records){
  const byId=records instanceof Map?records:new Map(records.map(row=>[row.id,row]));
  const items=ids.map(id=>byId.get(id));
  if(!items.length||items.some(row=>!row))throw Error('Selected requests are no longer loaded; select again');
  return {sameFolder:items.every(row=>(row.folderId||null)===(items[0].folderId||null)),
    preview:groupDragPreview(items.map(row=>({label:row.name||row.requestName,method:row.method}))) };
}
export function readGroupDragPreview(transfer){
  // The pointer transport uses the actual drag payload, including virtual rows.
  for(const type of transfer.types||[]){
    if(type!=='application/x-pakpost-collection'&&!/^application\/x-pakpost-(local|workspace|cloud)-(request|folder)$/.test(type))continue;
    try{
      const preview=JSON.parse(transfer.getData(type)).preview;
      if(Number.isInteger(preview?.count)&&preview.count>1&&preview.count<=10000&&Array.isArray(preview.rows)&&preview.rows.length)
        return {count:preview.count,rows:preview.rows.slice(0,4).map(row=>({label:String(row.label||'Item').slice(0,180),method:String(row.method||'').slice(0,12)}))};
    }catch{}
  }
  return null;
}
