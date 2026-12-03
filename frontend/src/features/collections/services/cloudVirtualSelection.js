const keysByList=new WeakMap();
export function registerCloudVirtualKeys(list,keys){
  keysByList.set(list,keys);
  return ()=>keysByList.delete(list);
}
export function visibleCloudKeys(root){
  if(!root)return [];
  const result=[];
  for(const node of root.querySelectorAll('.pp-cloud-windowed-list,[data-cloud-select-key]')){
    if(node.matches('.pp-cloud-windowed-list')){
      const keys=keysByList.get(node);
      if(keys)result.push(...keys);
    }else if(!keysByList.has(node.closest('.pp-cloud-windowed-list'))){
      result.push(node.dataset.cloudSelectKey);
    }
  }
  return result;
}
