import test from 'node:test';
import assert from 'node:assert/strict';
import {AUTO_UPDATE_KEY,UP_TO_DATE_TOAST_MS,createDesktopUpdateStore} from '../../src/features/settings/services/desktopUpdateStore.js';
const setup=({desktop=true,initial=null,check=async()=>({version:'0.1.5'}),install=async()=>{}}={})=>{
  const calls=[];const storage=new Map(initial===null?[]:[[AUTO_UPDATE_KEY,initial]]);const timers=new Map();let sequence=0;
  const store=createDesktopUpdateStore({schedule:(fn,ms)=>{timers.set(++sequence,{fn,ms});return sequence;},cancel:id=>timers.delete(id),isDesktop:()=>desktop,storage:()=>({getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}),checkNative:async startup=>{calls.push(['check',startup]);return check(startup);},installNative:async(version,progress)=>{calls.push(['install',version]);return install(version,progress);}});
  return {store,calls,storage,timers};
};
test('startup checks once despite remounts; available update never installs automatically',async()=>{
  const {store,calls}=setup();await Promise.all([store.startup(),store.startup()]);await store.startup();
  assert.deepEqual(calls,[['check',true]]);assert.equal(store.getSnapshot().phase,'available');assert.equal(store.getSnapshot().toast,true);
  store.dismiss();assert.equal(store.getSnapshot().toast,false);assert.equal(store.getSnapshot().version,'0.1.5');
});
test('browser cannot call native updater, including explicit actions',async()=>{
  const {store,calls}=setup({desktop:false});await store.startup();await store.check();await store.install();assert.deepEqual(calls,[]);
});
test('startup opt-out persists; manual check still works and does not display a toast',async()=>{
  const {store,calls,storage}=setup();store.setAutoCheck(false);assert.equal(storage.get(AUTO_UPDATE_KEY),'0');await store.startup();assert.deepEqual(calls,[]);
  await store.check();assert.deepEqual(calls,[['check',false]]);assert.equal(store.getSnapshot().toast,false);
  const next=setup({initial:storage.get(AUTO_UPDATE_KEY)});await next.store.startup();assert.deepEqual(next.calls,[]);
});
test('startup offline, timeout, and skipped checks stay silent; manual error remains visible',async()=>{
  for(const check of [async()=>undefined,async()=>{throw Error('offline');},async()=>{throw Error('Update check timed out');}]){
    const {store}=setup({check});await store.startup();assert.equal(store.getSnapshot().toast,false);assert.equal(store.getSnapshot().message,'');
    await store.check();assert.notEqual(store.getSnapshot().message,'');
  }
});
test('manual and startup checks share a gate; opt-out during startup suppresses late toast',async()=>{
  let finish;const {store,calls}=setup({check:()=>new Promise(resolve=>{finish=resolve;})});const pending=store.startup();await store.check();store.setAutoCheck(false);finish({version:'0.1.5'});await pending;
  assert.deepEqual(calls,[['check',true]]);assert.equal(store.getSnapshot().toast,false);assert.equal(store.getSnapshot().phase,'available');
});
test('only explicit install uses exact checked version; shared state exposes progress and completion',async()=>{
  let finish;const {store,calls}=setup({install:(_version,progress)=>{progress({downloaded:5,total:10});return new Promise(resolve=>{finish=resolve;});}});
  await store.install();assert.deepEqual(calls,[]);await store.startup();const pending=store.install();assert.equal(store.getSnapshot().progress.downloaded,5);await store.install();await store.check();finish();await pending;
  assert.deepEqual(calls,[['check',true],['install','0.1.5']]);assert.equal(store.getSnapshot().phase,'installed');assert.match(store.getSnapshot().message,/reopen/);
});
test('failed install can be retried without an automatic second install',async()=>{
  const {store,calls}=setup({install:async()=>{throw Error('invalid signature');}});await store.startup();await store.install();assert.deepEqual(calls,[['check',true],['install','0.1.5']]);assert.equal(store.getSnapshot().phase,'available');assert.match(store.getSnapshot().message,/signature/);
});

test('successful startup no-update toast is shown for exactly three seconds',async()=>{
  const {store,timers}=setup({check:async()=>null});await store.startup();
  assert.equal(store.getSnapshot().toast,true);assert.equal(store.getSnapshot().upToDate,true);
  const [timer]=timers.values();assert.equal(timer.ms,3000);assert.equal(timer.ms,UP_TO_DATE_TOAST_MS);timer.fn();
  assert.equal(store.getSnapshot().toast,false);assert.equal(store.getSnapshot().upToDate,false);
  await store.check();assert.equal(store.getSnapshot().toast,false);assert.equal(store.getSnapshot().message,'You are up to date.');
});
test('dismiss, opt-out and manual check cancel old success timer',async()=>{
  for(const action of [s=>s.dismiss(),s=>s.setAutoCheck(false),s=>s.check()]){
    const {store,timers}=setup({check:async()=>null});await store.startup();assert.equal(timers.size,1);
    await action(store);assert.equal(timers.size,0);assert.equal(store.getSnapshot().toast,false);
  }
});
test('late successful no-update check respects opt-out',async()=>{
  let finish;const {store,timers}=setup({check:()=>new Promise(resolve=>{finish=resolve;})});
  const pending=store.startup();store.setAutoCheck(false);finish(null);await pending;
  assert.equal(store.getSnapshot().toast,false);assert.equal(timers.size,0);
});
test('available update remains visible and never schedules success timeout',async()=>{
  const {store,timers}=setup();await store.startup();assert.equal(timers.size,0);assert.equal(store.getSnapshot().toast,true);assert.equal(store.getSnapshot().upToDate,false);
});
