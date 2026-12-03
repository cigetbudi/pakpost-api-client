import test from 'node:test';
import assert from 'node:assert/strict';
import {mixedTabOrder} from '../../src/features/collections/services/collectionWorkbenchTabs.js';

// The optimized membership lookup must preserve the old ordering semantics.
function baseline(requests,collections,previous=[]){
  const requestIds=requests.map(t=>t.id),collectionIds=collections.map(t=>t.id);
  const known=new Set([...requestIds,...collectionIds]);
  const retained=[...new Set(previous.filter(id=>known.has(id)))];
  for(const id of known)if(!retained.includes(id))retained.push(id);
  const requestSet=new Set(requestIds);let next=0;
  return retained.map(id=>requestSet.has(id)?requestIds[next++]:id);
}
test('mixed tab ordering preserves existing placements and drops closed IDs',()=>{
  const requests=Array.from({length:200},(_,i)=>({id:`t${i}`}));
  const collections=Array.from({length:50},(_,i)=>({id:`collection:${i}`}));
  for(const order of [[],['closed','t2','collection:4','t2'],[...collections,...requests].map(t=>t.id).reverse()]){
    assert.deepEqual(mixedTabOrder(requests,collections,order),baseline(requests,collections,order));
    assert.deepEqual(mixedTabOrder(requests.slice(2),collections.slice(3),order),baseline(requests.slice(2),collections.slice(3),order));
  }
});
