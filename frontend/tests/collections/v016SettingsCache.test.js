import test from 'node:test';
import assert from 'node:assert/strict';
import {createCollectionSettingsCache} from '../../src/features/collections/services/collectionSettingsCache.js';

const options=(load,overrides={})=>({scope:'user-a/ws-a',isCurrent:()=>true,reuse:true,load,...overrides});
test('fresh settings use scoped RAM cache; expiry and forced reload fetch again',async()=>{
  let now=0,calls=0;
  const cache=createCollectionSettingsCache({clock:()=>now,ttlMs:30000});
  const read=(overrides={})=>cache.read('collection',options(async()=>({version:++calls}),overrides));
  assert.equal((await read()).version,1);
  now=29999;assert.equal((await read()).version,1);
  now=30000;assert.equal((await read()).version,2);
  assert.equal((await read({reload:true})).version,3);
  assert.equal((await read()).version,3);
  assert.equal((await read({scope:'user-b/ws-b'})).version,4);
});
test('offline reads are never reused and clearing the cache forces a read',async()=>{
  let calls=0;const cache=createCollectionSettingsCache();
  const read=(reuse=true)=>cache.read('collection',options(async()=>++calls,{reuse}));
  assert.equal(await read(),1);assert.equal(await read(false),2);assert.equal(await read(false),3);
  assert.equal(await read(),4);cache.clear();assert.equal(await read(),5);
});
test('scope change and invalidation reject in-flight stale reads',async()=>{
  let current=true,release;
  const cache=createCollectionSettingsCache();
  const pending=cache.read('collection',options(()=>new Promise(resolve=>{release=resolve;}),{isCurrent:()=>current}));
  current=false;release({version:1});await assert.rejects(pending,/changed/);
  const pending2=cache.read('collection',options(()=>new Promise(resolve=>{release=resolve;})));
  cache.clear();release({version:1});await assert.rejects(pending2,/changed/);
  assert.deepEqual(await cache.read('collection',options(async()=>({version:2}))),{version:2});
});
test('late older reads cannot replace newer data',async()=>{
  let release;const cache=createCollectionSettingsCache();
  const old=cache.read('collection',options(()=>new Promise(resolve=>{release=resolve;})));
  await cache.read('collection',options(async()=>({version:2}),{reload:true}));
  release({version:1});await old;
  assert.deepEqual(await cache.read('collection',options(async()=>{throw Error('should use cached result');})),{version:2});
});
