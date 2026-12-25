import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDatabaseHealth } from '../../src/features/settings/services/databaseHealthProbe.js';

const good = { service:'pakpost-api', status:'healthy', database:{status:'connected',latencyMs:2} };
const ready = { reachable:true,status:200,data:{status:'healthy'} };

test('authenticated readiness avoids a duplicate database probe', async () => {
  let calls=0;
  assert.deepEqual(await resolveDatabaseHealth(async()=>good,async()=>{calls++;return ready;}), {state:'healthy',latencyMs:2});
  assert.equal(calls,0);
});
test('guest and legacy/malformed private responses fall back to readiness', async () => {
  for (const read of [null,async()=>null,async()=>{throw Error('HTTP 401');},async()=>({...good,service:'other'}),async()=>({...good,status:'degraded'})]) {
    let calls=0;
    assert.deepEqual(await resolveDatabaseHealth(read,async()=>{calls++;return ready;}),{state:'healthy',latencyMs:null});
    assert.equal(calls,1);
  }
});
test('unavailable database, offline server and malformed status stay distinct', async () => {
  for (const [result,state] of [[{reachable:true,status:503,data:{status:'unavailable'}},'unavailable'],[{reachable:false,status:0},'unknown'],[{reachable:true,status:200,data:null},'unknown']]) {
    assert.deepEqual(await resolveDatabaseHealth(null,async()=>result),{state,latencyMs:null});
  }
  assert.deepEqual(await resolveDatabaseHealth(async()=>({...good,database:{status:'connected',latencyMs:-1}}),async()=>ready),{state:'healthy',latencyMs:null});
});
