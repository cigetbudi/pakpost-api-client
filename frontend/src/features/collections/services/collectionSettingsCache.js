export function createCollectionSettingsCache({ttlMs=30000,maxEntries=50,clock=()=>Date.now()}={}) {
  const entries=new Map(),inFlight=new Map();
  let epoch=0,sequence=0;
  const clear=()=>{epoch++;entries.clear();inFlight.clear();};
  async function read(key,{scope,isCurrent,reuse=false,reload=false,load}) {
    if(!isCurrent())throw Error('Collection context changed');
    const cached=entries.get(key);
    if(reuse&&!reload&&cached?.scope===scope&&cached.data&&clock()-cached.at<ttlMs){
      entries.delete(key);entries.set(key,cached);return cached.data;
    }
    const started=epoch,id=++sequence;
    entries.delete(key);inFlight.set(key,id);
    try{
      const data=await load();
      if(started!==epoch||!isCurrent())throw Error('Collection settings changed; please retry.');
      if(reuse&&inFlight.get(key)===id){
        entries.delete(key);entries.set(key,{scope,data,at:clock(),id});
        while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
      }
      return data;
    }finally{if(inFlight.get(key)===id)inFlight.delete(key);}
  }
  return {read,clear};
}
