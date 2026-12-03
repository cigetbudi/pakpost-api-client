import test from 'node:test';
import assert from 'node:assert/strict';
import {executeWorkbenchRequest} from '../../src/features/requests/services/executeWorkbenchRequest.js';

const request = {method:'GET',url:'https://example.invalid',rows:[],body:'',
  format:'application/json',preScript:'',postScript:'',formFields:[],binaryFile:{},interceptorMode:'native'};
const pre = {variables:{},environmentVariables:{},collectionVariables:{},localVariables:{},
  logs:['synthetic pre log'],tests:[{name:'synthetic assertion',passed:true}],error:null};
function execute(dispatch,sandbox=async()=>pre){
  return executeWorkbenchRequest({request,environmentValues:{},collectionValues:{},
    saveCollectionValues:()=>{},saveEnvironmentValues:async()=>{},sandbox,
    buildOutgoing:()=>({method:'GET',url:request.url,headers:{},bodyMode:'none'}),dispatch});
}

test('native string rejection retains its original message and execution metadata',async()=>{
  const original='Native request failed: synthetic DNS failure';
  await assert.rejects(execute(async()=>{throw original}),fault=>{
    assert.ok(fault instanceof Error);
    assert.equal(fault.message,original);
    assert.equal(fault.cause,original);
    assert.deepEqual(fault.executionLogs,['PRE: synthetic pre log']);
    assert.deepEqual(fault.executionTests,pre.tests);
    return true;
  });
});

test('frozen transport errors are not mutated and preserve status and identity as cause',async()=>{
  const original=Object.freeze(Object.assign(new Error('Synthetic connection failure'),{status:503,code:'TEST'}));
  await assert.rejects(execute(async()=>{throw original}),fault=>{
    assert.notEqual(fault,original);
    assert.equal(fault.cause,original);
    assert.equal(fault.message,original.message);
    assert.equal(fault.status,503);
    assert.equal(fault.code,'TEST');
    assert.equal(original.executionLogs,undefined);
    assert.deepEqual(fault.executionLogs,['PRE: synthetic pre log']);
    return true;
  });
});

test('null rejection is converted to a useful Error',async()=>{
  await assert.rejects(execute(async()=>{throw null}),{message:'Request failed without an error message.'});
});

test('pre-script diagnostics survive normalization and prevent dispatch',async()=>{
  let calls=0;
  const diagnostic={phase:'pre',line:1,column:16,message:'Synthetic script fault'};
  await assert.rejects(execute(async()=>{calls++;},async()=>({...pre,error:'Synthetic script fault',diagnostic})),fault=>{
    assert.equal(fault.message,'Pre-request script: Synthetic script fault');
    assert.deepEqual(fault.scriptDiagnostic,diagnostic);
    assert.deepEqual(fault.executionLogs,['PRE: synthetic pre log']);
    return true;
  });
  assert.equal(calls,0);
});
