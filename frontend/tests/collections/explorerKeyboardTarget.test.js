import test from 'node:test';
import assert from 'node:assert/strict';
import {focusedCloudTargets} from '../../src/features/collections/services/cloudSelection.js';

test('unselectable example and editor focus cannot delete parent request',()=>{
  const selected=['request:parent','request:another'];
  assert.deepEqual(focusedCloudTargets(selected,undefined),[]);
  assert.deepEqual(focusedCloudTargets(selected,'example:parent:example-id'),[]);
});
test('focused member preserves multi-selection but unrelated row replaces stale selection',()=>{
  const selected=['request:a','folder:b'];
  assert.deepEqual(focusedCloudTargets(selected,'request:a'),selected);
  assert.deepEqual(focusedCloudTargets(selected,'request:c'),['request:c']);
});
