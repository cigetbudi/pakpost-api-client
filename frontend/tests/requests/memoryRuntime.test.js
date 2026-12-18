import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSandboxWorker} from '../../src/features/requests/services/sandboxPreparation.js';
import {runSandbox} from '../../src/features/requests/services/runScript.js';
import {retainSessionHistory} from '../../src/features/requests/services/sessionHistory.js';
import {releaseInactiveResponses} from '../../src/features/requests/services/responseRetention.js';
import {createRunnerProgressPublisher} from '../../src/features/collections/services/runnerProgress.js';
import {createRequestTabManagementActions} from '../../src/features/requests/controllers/createRequestTabManagementActions.js';
import {planTabClose} from '../../src/features/requests/services/tabActions.js';
import {readFileSync} from 'node:fs';
const fake=()=>({messages:[],terminated:0,postMessage(message){this.messages.push(message);},terminate(){this.terminated++;}});
test('preparation contains no user data; a prepared worker is consumed exactly once and not terminated by lease after take',async()=>{
  const worker=fake(),lease=prepareSandboxWorker(undefined,{factory:()=>worker});
  assert.deepEqual(worker.messages,[{kind:'prepare'}]);
  const pending=runSandbox('pm.variables.set("test","yes")','pre',{},null,null,{},{},{},{},{},{preparedWorker:lease});
  const [{},message]=worker.messages;assert.equal(message.code,'pm.variables.set("test","yes")');assert.equal(lease.take(),null);
  lease.dispose();assert.equal(worker.terminated,0);
  worker.onmessage({data:{id:message.id,ok:true,data:{error:null}}});
  assert.deepEqual(await pending,{error:null});assert.equal(worker.terminated,1);assert.equal(worker.onmessage,null);
});
test('unused preparation releases on abort, expiry and error',async()=>{
  const controller=new AbortController(),worker=fake();
  const lease=prepareSandboxWorker(controller.signal,{factory:()=>worker});controller.abort();assert.equal(lease.take(),null);assert.equal(worker.terminated,1);lease.dispose();assert.equal(worker.terminated,1);
  const expired=fake(),timed=prepareSandboxWorker(undefined,{factory:()=>expired,ttlMs:1});await new Promise(resolve=>setTimeout(resolve,15));assert.equal(timed.take(),null);assert.equal(expired.terminated,1);
  const broken=fake(),failed=prepareSandboxWorker(undefined,{factory:()=>broken});broken.onerror();assert.equal(failed.take(),null);assert.equal(broken.terminated,1);
  assert.equal(prepareSandboxWorker(controller.signal,{factory:()=>{throw Error('must not start');}}),null);
});
test('empty script and oversized input discard prepared workers without executing',async()=>{
  const a=fake(),lease=prepareSandboxWorker(undefined,{factory:()=>a});await runSandbox('','pre',{},null,null,{},{},{},{},{},{preparedWorker:lease});assert.equal(a.terminated,1);assert.equal(a.messages.length,1);
  const b=fake(),other=prepareSandboxWorker(undefined,{factory:()=>b});await assert.rejects(runSandbox('x'.repeat(262145),'pre',{},null,null,{},{},{},{},{},{preparedWorker:other}),/source size/);assert.equal(b.terminated,1);
});
test('history drops oldest oversized payloads but preserves metadata and scope',()=>{
  const scope={},entries=Array.from({length:25},(_,id)=>({id,url:'https://example.test/',historyScope:scope,payload:{response:{body:'x'.repeat(80000)}}}));
  const retained=retainSessionHistory(entries);assert.equal(retained.length,20);assert.equal(retained.filter(x=>x.payload).length,6);assert.equal(retained[0],entries[0]);assert.equal(retained[6].id,6);assert.equal(retained[6].historyScope,scope);assert.equal(retained[6].payloadReleased,true);assert.equal(retained[6].payload,undefined);assert.ok(entries[6].payload);assert.equal(retainSessionHistory(retained)[6],retained[6]);
});
test('explicit release skips active and in-flight tabs and leaves request content untouched',()=>{
  const draft={body:'unsaved',authType:'bearer',bearerToken:'dummy',binaryFile:{name:'file',base64:'AA=='},responseExamples:[{id:1}],result:{body:'a'},prettyResponse:'b',scriptLog:['c'],scriptTests:[{passed:true}],scriptDiagnostic:{line:1}};
  const drafts={active:draft,busy:draft,other:draft,blank:{body:'x'}};
  assert.equal(releaseInactiveResponses(drafts,'active','busy'),1);assert.equal(drafts.active,draft);assert.equal(drafts.busy,draft);assert.equal(drafts.other.result,null);assert.equal(drafts.other.prettyResponse,'');assert.equal(drafts.other.scriptDiagnostic,null);for(const key of ['body','authType','bearerToken','binaryFile','responseExamples'])assert.equal(drafts.other[key],draft[key]);assert.equal(releaseInactiveResponses(drafts,'active','busy'),0);
});
test('closing active execution is blocked and duplicate avoids reading response for serialization',()=>{
  const rows=[{id:'a',name:'A',method:'GET'}],result={toJSON(){throw Error('response serialized');}};
  const draftsRef={current:{a:{body:'unsaved',result,prettyResponse:'big'}}};let notice='',tabs=rows;
  const actions=createRequestTabManagementActions({draftsRef,openTabs:rows,activeTabRef:{current:'a'},executionRef:{current:{tabId:'a'}},setNotice:value=>notice=value,stashActive:()=>{},setTabMenu:()=>{},planTabClose,tabSequence:{current:0},requestFingerprint:()=>'',setOpenTabs:update=>tabs=update(tabs),selectTabFromDraft:()=>{}});
  actions.performTabAction('close','a',true);assert.match(notice,/active operation/);assert.equal(draftsRef.current.a.result,result);
  actions.performTabAction('duplicate','a');assert.equal(tabs.length,2);assert.equal(draftsRef.current.t1.result,null);assert.equal(draftsRef.current.t1.prettyResponse,'');assert.equal(draftsRef.current.t1.body,'unsaved');
});
test('runner batches only visual updates and always publishes terminal summary',()=>{
  let callback,cancelled=0;const seen=[];const pub=createRunnerProgressPublisher(s=>seen.push(s),{schedule:fn=>{callback=fn;return 1;},cancel:()=>cancelled++});
  pub.push({status:'running',completed:0});for(let i=1;i<50;i++)pub.push({status:'running',completed:i});assert.equal(seen.length,1);callback();assert.equal(seen[1].completed,49);
  pub.push({status:'running',completed:50});pub.push({status:'completed',completed:51});assert.equal(seen.at(-1).completed,51);assert.equal(cancelled,1);pub.close();callback();assert.equal(seen.length,3);
});
test('unchanged Zustand updates do not publish and real updates keep identities',async()=>{
  const source=readFileSync(new URL('../../src/features/requests/store/createRequestWorkbenchStore.js',import.meta.url),'utf8').replace(/^import.*zustand\/vanilla.*;$/m,'');
  const stub=`const createStore=init=>{let state;let count=0;state=init(fn=>{const next=fn(state);if(Object.is(state,next))return;state={...state,...next};count++;});return {getState:()=>state,count:()=>count};};`;
  const {createRequestWorkbenchStore}=await import('data:text/javascript;base64,'+Buffer.from(stub+source).toString('base64'));
  const store=createRequestWorkbenchStore();const first=store.getState();first.setOpenTabs(x=>x);first.setReqTab('params');assert.equal(store.count(),0);assert.equal(store.getState(),first);first.setReqTab('body');assert.equal(store.count(),1);assert.equal(store.getState().openTabs,first.openTabs);
});

test('late Beautify completion cannot restore an obsolete response into another tab',async()=>{
  const {createRequestPresentationActions}=await import('../../src/features/requests/controllers/createRequestPresentationActions.js');
  let current=true,complete,writes=0;
  const actions=createRequestPresentationActions({result:{body:'{}'},languageFromMime:()=> 'json',formatSource:()=>new Promise(resolve=>complete=resolve),setPrettyResponse:()=>writes++,setResponsePretty:()=>writes++,isResultCurrent:()=>current});
  const pending=actions.beautifyResult();current=false;complete('{ }');await pending;assert.equal(writes,0);
});
