import test from 'node:test';
import assert from 'node:assert/strict';
import {readWorkbenchCache,writeWorkbenchCache} from '../../src/features/workspace/services/workspaceCache.js';
const live='pakpost_workbench_v4_live', fallback='pakpost_workbench_v4_recovery';
function storage(){const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};}
function withStorage(fn){const previous=[globalThis.sessionStorage,globalThis.localStorage];globalThis.sessionStorage=storage();globalThis.localStorage=storage();try{fn();}finally{[globalThis.sessionStorage,globalThis.localStorage]=previous;}}
const tab={id:'t1',name:'Local',method:'POST',source:null};
const draft={url:'https://example.test/?token=literal-secret',body:'{"password":"literal-secret","amount":100}',bearerToken:'literal-secret',result:{body:'literal-secret'},prettyResponse:'literal-secret',scriptLog:['literal-secret']};
test('fresh recovery writes omit literal credentials and execution output in both stores',()=>withStorage(()=>{
  writeWorkbenchCache({openTabs:[tab],activeTabId:tab.id,drafts:{},active:draft,envScope:'local'});
  for(const [store,key] of [[sessionStorage,live],[localStorage,fallback]]){const value=store.getItem(key);assert.ok(value);assert.doesNotMatch(value,/literal-secret/);}
  const restored=readWorkbenchCache().drafts.t1;assert.equal(JSON.parse(restored.body).amount,100);assert.equal(restored.result,null);
}));
test('legacy recovery sanitizes both stores even when the first is selected',()=>withStorage(()=>{
  const old=JSON.stringify({version:1,openTabs:[tab],activeTabId:tab.id,drafts:{t1:draft},recent:[]});
  sessionStorage.setItem(live,old);localStorage.setItem(fallback,old);
  assert.equal(readWorkbenchCache().drafts.t1.result,null);
  for(const [store,key] of [[sessionStorage,live],[localStorage,fallback]])assert.doesNotMatch(store.getItem(key),/literal-secret/);
}));
