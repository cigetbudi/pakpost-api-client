import test from 'node:test';
import assert from 'node:assert/strict';
import {createUiScaleQueue} from '../../src/features/settings/services/desktopUiScale.js';

test('native zoom requests serialize and coalesce while a previous IPC is pending',async()=>{
  const calls=[];
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const request=createUiScaleQueue(async factor=>{calls.push(factor);if(calls.length===1)await gate;});
  const first=request(75);
  await request(100);
  await request(150);
  assert.deepEqual(calls,[.75]);
  release();await first;
  assert.deepEqual(calls,[.75,1.5]);
  await request(150);
  assert.deepEqual(calls,[.75,1.5]);
});
test('zoom error can recover on a later request without blocking the queue',async()=>{
  let fail=true;const statuses=[];const calls=[];
  const request=createUiScaleQueue(async value=>{calls.push(value);if(fail)throw Error('test');},value=>statuses.push(value));
  await request(125);
  assert.match(statuses.at(-1),/Could not apply/);
  fail=false;await request(100);
  assert.deepEqual(calls,[1.25,1]);
  assert.equal(statuses.at(-1),'');
});
