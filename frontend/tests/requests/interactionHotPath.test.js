import test from 'node:test';
import assert from 'node:assert/strict';
import {hasUnsavedMarker,needsCloseConfirmation,requestFingerprint} from '../../src/features/requests/services/draftLifecycle.js';

test('tab dirty marker avoids unnecessary draft snapshots',()=>{
  let calls=0;
  const draft={method:'GET',url:'https://example.test/'};
  const snapshot=()=>{calls++;return draft;};
  const saved={name:'Request',savedName:'Request',source:{scope:'local'},savedFingerprint:requestFingerprint(draft,'Request')};
  assert.equal(hasUnsavedMarker({...saved,source:null},snapshot),true);
  assert.equal(hasUnsavedMarker({...saved,source:{pending:true}},snapshot),true);
  assert.equal(hasUnsavedMarker({...saved,pendingCopy:true},snapshot),true);
  assert.equal(hasUnsavedMarker({...saved,name:'Renamed'},snapshot),true);
  assert.equal(hasUnsavedMarker({...saved,savedFingerprint:null},snapshot),false);
  assert.equal(calls,0);
  assert.equal(hasUnsavedMarker(saved,snapshot),false);
  assert.equal(calls,1);
  draft.url='https://example.test/changed';
  assert.equal(hasUnsavedMarker(saved,snapshot),true);
  assert.equal(calls,2);
  assert.equal(needsCloseConfirmation(saved,draft),true);
});
