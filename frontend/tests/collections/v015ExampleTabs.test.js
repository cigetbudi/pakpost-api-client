import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionTabId,openCollectionTab,mixedTabOrder} from '../../src/features/collections/services/collectionWorkbenchTabs.js';
import {createCollectionOpenActions} from '../../src/features/collections/controllers/createCollectionOpenActions.js';
import {createResponseExample,exampleToResult} from '../../src/features/requests/services/responseExamples.js';
import {captureRequestExample} from '../../src/features/requests/services/requestExampleSnapshot.js';
import {encodeStoredHeaders,decodeStoredHeaders} from '../../src/features/requests/services/requestMetadata.js';
const target={kind:'example',scope:'local',collectionId:'c',requestId:'r',exampleId:'e',name:'OK'};
const snapshot=captureRequestExample({method:'POST',url:'https://example.test/pay?trace=1',headers:{Authorization:'secret','X-Trace-ID':'abc'},bodyMode:'raw',body:'{"amount":100000}',contentType:'application/json',formFields:[]});
const example=createResponseExample({statusCode:200,body:'{"ok":true}',requestSnapshot:snapshot},{name:'Success'});
test('example identities are distinct from endpoints, collections, siblings and workspaces',()=>{
  const id=collectionTabId(target);assert.match(id,/^example:/);assert.notEqual(id,collectionTabId({...target,kind:undefined}));
  for(const field of ['requestId','exampleId','collectionId','workspaceId','scope'])assert.notEqual(id,collectionTabId({...target,[field]:'other'}));
});
test('reopen refreshes snapshot and retains identity and pin without duplicate',()=>{
  const first=openCollectionTab([],target);first[0].pinned=true;
  const next=openCollectionTab(first,{...target,name:'Changed'});assert.equal(next.length,1);assert.equal(next[0].id,first[0].id);assert.equal(next[0].target.name,'Changed');assert.equal(next[0].pinned,true);
  assert.deepEqual(mixedTabOrder([{id:'t1'}],next),['t1',next[0].id]);
});
function setup(){const opened=[];const fail=()=>assert.fail('must not mutate endpoint');const actions=createCollectionOpenActions({selectedWs:'w',exampleToResult,openExampleTab:t=>opened.push(t),addTab:fail,setResult:fail,restoreDraft:fail,setOpenTabs:fail,selectTab:fail});return {opened,actions};}
test('Local example uses saved snapshot rather than edited request body',()=>{
  const {opened,actions}=setup();const parent={id:'r',name:'Pay',body:'{"amount":200000}'};
  actions.openLocalExample(parent,'c',example);assert.equal(opened.length,1);assert.equal(opened[0].kind,'example');assert.equal(opened[0].result.requestSnapshot.body,'{"amount":100000}');assert.equal(opened[0].result.requestSnapshot.headers.Authorization,'[REDACTED]');assert.equal(parent.body,'{"amount":200000}');
});
test('Cloud example retains request+response after metadata encode/decode',()=>{
  const {opened,actions}=setup();const restored=decodeStoredHeaders(encodeStoredHeaders([],[],'',[example])).responseExamples[0];actions.openWorkspaceExample({id:'r',name:'Pay'},'c',restored);
  assert.equal(opened[0].workspaceId,'w');assert.deepEqual(opened[0].result.requestSnapshot,snapshot);assert.equal(opened[0].result.body,'{"ok":true}');
});
test('legacy example does not invent a request snapshot',()=>{
  const {opened,actions}=setup();actions.openLocalExample({id:'r',name:'Pay',body:'current'},'c',{id:'old',statusCode:400,body:'old response'});assert.equal(opened[0].result.requestSnapshot,undefined);assert.equal(opened[0].result.body,'old response');
});
