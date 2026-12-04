import {mixedTabOrder} from './collectionWorkbenchTabs.js';
import {planTabClose} from '../../requests/services/tabActions.js';
export function planMixedTabClose(requests,collections,order,target,active,action){
  const byId=new Map([...requests,...collections].map(t=>[t.id,t]));
  const visual=mixedTabOrder(requests,collections,order).map(id=>byId.get(id));
  const result=planTabClose(visual,target,active,action);
  const blocked=result.removedIds.filter(id=>byId.get(id)?.busy);
  return {...result,blocked,requestIds:result.removedIds.filter(id=>requests.some(t=>t.id===id)),collectionIds:result.removedIds.filter(id=>collections.some(t=>t.id===id))};
}
