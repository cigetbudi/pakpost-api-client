import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleExplorerDisclosure,nextExplorerIndex,explorerNavigationEntries,registerExplorerNavigationWindow,EXPLORER_ROW} from '../../src/features/collections/services/explorerKeyboard.js';
const read=path=>readFileSync(new URL(`../../src/${path}`,import.meta.url),'utf8');
const event=(key,extra={})=>({key,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},currentTarget:{closest:()=>null,dataset:{},ownerDocument:{}},...extra});
test('Left and Right disclose only when state changes, without activating a request',()=>{
  let toggles=0;const toggle=()=>toggles++;
  for(const [key,open,expected] of [['ArrowRight',false,1],['ArrowRight',true,1],['ArrowLeft',true,2],['ArrowLeft',false,2],['ArrowRight',undefined,2]]){
    const e=event(key);assert.equal(handleExplorerDisclosure(e,open,toggle),true);assert.equal(toggles,expected);assert.ok(e.defaultPrevented&&e.stopped);
  }
  for(const e of [event('ArrowUp'),event('Enter'),event('ArrowRight',{shiftKey:true}),event('ArrowLeft',{ctrlKey:true})])assert.equal(handleExplorerDisclosure(e,false,toggle),false);
  assert.equal(toggles,2);
});
test('navigation visits logical rows in both directions and does not skip unloaded pages on Down',()=>{
  const rows=[{kind:'row'},{kind:'window'},{kind:'window'},{kind:'more'},{kind:'row'}];
  assert.equal(nextExplorerIndex(rows,0,1),1);
  assert.equal(nextExplorerIndex(rows,1,1),2);
  assert.equal(nextExplorerIndex(rows,2,1),3);
  assert.equal(nextExplorerIndex(rows,4,-1),2);
  assert.equal(nextExplorerIndex(rows,0,-1),-1);
  assert.equal(nextExplorerIndex(rows,4,1),-1);
});
test('windowed traversal includes every loaded row and skips hidden or duplicate mounted rows',()=>{
  const window={matches:s=>s==='[data-windowed="true"]',closest:()=>null};
  const row={matches:()=>false,closest:s=>s==='[data-windowed="true"]'?window:null};
  const hidden={matches:()=>false,closest:s=>s.includes('[inert]')?{}:null};
  const ordinary={matches:()=>false,closest:()=>null};
  const root={querySelectorAll:()=>[ordinary,window,row,hidden]};
  const stop=registerExplorerNavigationWindow(window,{count:300,focus:()=>true});
  const entries=explorerNavigationEntries(root);
  assert.equal(entries.length,301);
  assert.equal(entries[300].index,299);
  stop();assert.equal(explorerNavigationEntries(root).length,2);
});
test('all primary row types share disclosure, selection count is bulk-only, and outside clear is wired',()=>{
  const component=name=>read(`features/collections/components/${name}.jsx`);
  const local=component('LocalCollectionBranch'),cloud=component('WorkbenchExplorer');
  assert.match(local,/handleExplorerDisclosure\(e,opened/);
  assert.match(local,/handleExplorerDisclosure\(e,examples.length\?examplesOpen/);
  assert.match(cloud,/installExplorerKeyboard\(explorerRef.current\)/);
  assert.match(cloud,/handleExplorerDisclosure\(e,meta.responseExamples\?\.length/);
  assert.match(component('renderCloudFolderNodes'),/handleExplorerDisclosure\(e,isOpen/);
  assert.match(component('CollectionGroupControls'),/ids.length>1&&<div className="pp-cloud-selection-toolbar"/);
  for(const name of ['CollectionGroupControls','LocalCollectionsTree','CloudFolderTree'])assert.match(component(name),/addEventListener\(EXPLORER_CLEAR_EVENT/);
  assert.match(component('ExplorerRequestWindow'),/flushSync\(\(\)=>setWindowState\(next\)\)/);
  assert.match(component('CloudFolderTree'),/inside&&activeRequestId&&focused.dataset.cloudSelectKey/);
});
