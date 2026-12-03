import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudViewportWindow} from '../../src/features/collections/services/cloudRenderBudget.js';
import {subscribeExplorerScroll} from '../../src/features/collections/services/explorerScrollScheduler.js';
import {registerCloudVirtualKeys,visibleCloudKeys} from '../../src/features/collections/services/cloudVirtualSelection.js';

test('paged list outside viewport mounts zero rows and retains total height',()=>{
  assert.deepEqual(cloudViewportWindow(1000,-10000,600),{start:0,end:0,top:0,bottom:28000});
  assert.deepEqual(cloudViewportWindow(1000,40000,600),{start:1000,end:1000,top:28000,bottom:0});
  for(const offset of [-300,0,1000,20000,40000]){
    const {start,end,top,bottom}=cloudViewportWindow(1000,offset,600);
    assert.ok(end-start<=43);
    assert.equal(top+bottom+(end-start)*28,28000);
  }
});
test('shared scroll scheduler installs one listener and batches reads before writes',()=>{
  let callback,adds=0,removes=0,reads=0,frames=0;const order=[];
  const root={ownerDocument:{defaultView:{requestAnimationFrame:fn=>{callback=fn;return ++frames;},cancelAnimationFrame:()=>{}}},
    getBoundingClientRect:()=>{reads++;return {top:0,height:100};},addEventListener:()=>adds++,removeEventListener:()=>removes++};
  const first=subscribeExplorerScroll(root,()=>{order.push('read1');return ()=>order.push('write1');});
  const second=subscribeExplorerScroll(root,()=>{order.push('read2');return ()=>order.push('write2');});
  assert.equal(adds,1);assert.equal(frames,1);callback();
  assert.equal(reads,1);assert.deepEqual(order,['read1','read2','write1','write2']);
  first.unsubscribe();assert.equal(removes,0);second.unsubscribe();assert.equal(removes,1);
});
test('Cloud range includes loaded offscreen keys exactly once in display order',()=>{
  const list={matches:()=>true};
  const row=(key,parent=null)=>({matches:()=>false,closest:()=>parent,dataset:{cloudSelectKey:key}});
  const root={querySelectorAll:()=>[row('folder:first'),list,row('request:b',list),row('folder:next')]};
  const unregister=registerCloudVirtualKeys(list,['request:a','request:b','request:c']);
  assert.deepEqual(visibleCloudKeys(root),['folder:first','request:a','request:b','request:c','folder:next']);
  unregister();assert.deepEqual(visibleCloudKeys(root),['folder:first','request:b','folder:next']);
});
