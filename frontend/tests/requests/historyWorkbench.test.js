import test from 'node:test';
import assert from 'node:assert/strict';
import {historyEntryId,carryHistoryIdentity,historyTabTarget,findHistoryEntry,historyPanelTarget,historyDraft} from '../../src/features/requests/services/historyWorkbenchView.js';
import {collectionTabId,openCollectionTab} from '../../src/features/collections/services/collectionWorkbenchTabs.js';
const entry=()=>({method:'POST',url:'https://example.test/inquiry?a=1&a=2',status:200,elapsed:23,localDraftAllowed:true,payload:{request:{method:'POST',url:'https://example.test/inquiry?a=1&a=2',bodyMode:'raw',contentType:'application/json',body:'{"id":7}',headers:{Authorization:'[REDACTED]'},formFields:[]},response:{statusCode:200,body:'{"ok":true}',headers:{}}}});
test('history tabs have unique ids, deduplicate the same execution and retain metadata only',()=>{
  const a=entry(),b=entry(),target=historyTabTarget(a);
  assert.notEqual(historyEntryId(a),historyEntryId(b));
  assert.equal(collectionTabId(target),'history:'+historyEntryId(a));
  assert.equal(openCollectionTab(openCollectionTab([],target),target).length,1);
  assert.equal(Object.hasOwn(target,'payload'),false);assert.equal(Object.hasOwn(target,'result'),false);
  assert.equal(historyPanelTarget(target,b).result,null);
});
test('history reads current retained payload and never resurrects evicted or removed data',()=>{
  const a=entry(),target=historyTabTarget(a);
  assert.equal(historyPanelTarget(target,findHistoryEntry([a],target.historyId)).result.elapsedMs,23);
  const {payload,...metadata}=a;const released=carryHistoryIdentity(a,{...metadata,payloadReleased:true});
  assert.equal(findHistoryEntry([released],target.historyId),released);
  for(const items of [[released],[]]){const view=historyPanelTarget(target,findHistoryEntry(items,target.historyId));assert.equal(view.result,null);assert.equal(view.requestSnapshot,null);assert.match(view.description,/Only metadata/);}
});
test('binary history does not invent response bytes',()=>{
  const a=entry();a.payload.response.isBinary=true;a.payload.response.body='not retained';
  const view=historyPanelTarget(historyTabTarget(a),a);assert.equal(view.result.body,'');assert.match(view.description,/Binary response bytes were not retained/);
});
test('new draft copies complete Local request only, does not send or restore secrets/scripts/response',()=>{
  const a=entry(),draft=historyDraft(a);assert.equal(draft.url,a.url);assert.deepEqual(draft.params,[]);assert.equal(draft.rows[0].enabled,false);assert.equal(draft.authType,'none');assert.equal(draft.preScript,'');assert.equal(draft.result,undefined);
  assert.equal(historyDraft({...a,localDraftAllowed:false}),null);assert.equal(historyDraft({...a,payload:null}),null);
  for(const field of [{truncated:true},{bodyMode:'binary'},{bodyMode:'multipart'},{url:'https://user:pass@example.test/'}])assert.equal(historyDraft({...a,payload:{...a.payload,request:{...a.payload.request,...field}}}),null);
});
