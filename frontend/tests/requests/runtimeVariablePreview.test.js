import test from 'node:test';
import assert from 'node:assert/strict';
import {captureRuntimeVariablePreview,attachRuntimePreview,createRuntimePreviewCache,protectRuntimePreview} from '../../src/features/requests/services/runtimeVariablePreview.js';
import {withRuntimeVariableUi} from '../../src/features/requests/services/runtimeVariableHints.js';
import {variableDescriptors} from '../../src/features/environments/services/variableExperience.js';

test('captures actual pre-phase values, not guessed branches or unchanged inherited values',()=>{
  const pre={localVariables:{TEST_MESSAGE:'Hello from Bruno',ZERO:0,EMPTY:''},environmentVariables:{UNCHANGED:'old',WRITTEN:'new'},collectionVariables:{},variables:{TEST_MESSAGE:'Hello from Bruno',ZERO:0,EMPTY:'',UNCHANGED:'old',WRITTEN:'new'}};
  const script='bru.setVar("TEST_MESSAGE", x); bru.setVar("ZERO", 0); bru.setVar("EMPTY", ""); bru.setEnvVar("UNCHANGED", "old"); bru.setEnvVar("WRITTEN", "new"); if(false) bru.setVar("MISSING", 1);';
  const got=captureRuntimeVariablePreview(pre,{preScript:script,environmentValues:{UNCHANGED:'old',WRITTEN:'old'}});
  assert.equal(got.TEST_MESSAGE.value,'Hello from Bruno');assert.equal(got.ZERO.value,'0');assert.equal(got.EMPTY.value,'');assert.equal(got.WRITTEN.value,'new');assert.equal(got.MISSING,undefined);assert.equal(got.UNCHANGED,undefined);
});
test('known credentials are masked before caching and previews are bounded',()=>{
  const variables={ACCESS_TOKEN:'secret-token',USERNAME:'private-user',PAYLOAD:'{"password":"private-pass"}',LONG:'x'.repeat(600)};
  const pre={variables,localVariables:variables};const script=Object.keys(variables).map(k=>`bru.setVar("${k}", x);`).join('\n');
  const got=captureRuntimeVariablePreview(pre,{preScript:script});
  for(const k of ['ACCESS_TOKEN','USERNAME','PAYLOAD'])assert.deepEqual(got[k],{masked:true});
  assert.equal(got.LONG.value.length,512);assert.equal(got.LONG.truncated,true);assert.ok(!JSON.stringify(got).includes('private-pass'));
});
test('runtime preview remains UI-only and cannot override restricted or resolved values',()=>{
  const ui=withRuntimeVariableUi({variables:{KNOWN:'real'},definitions:[{key:'BLOCKED',isRedacted:true},{key:'PRIVATE',isSecret:true}]},['RUNTIME','KNOWN','BLOCKED','PRIVATE']);
  const next=attachRuntimePreview(ui,{RUNTIME:{value:'last'},KNOWN:{value:'wrong'},BLOCKED:{value:'wrong'},PRIVATE:{value:'hidden'}});
  assert.equal(next.variables,ui.variables);const d=k=>variableDescriptors('{{'+k+'}}',next.variables,next.definitions)[0];
  assert.equal(d('RUNTIME').type,'runtime');assert.equal(d('RUNTIME').value,null);assert.equal(d('RUNTIME').runtimePreview.value,'last');assert.equal(d('KNOWN').value,'real');assert.equal(d('BLOCKED').type,'restricted');assert.deepEqual(d('PRIVATE').runtimePreview,{masked:true});assert.deepEqual(protectRuntimePreview(ui,{PRIVATE:{value:'hidden'},BLOCKED:{value:'restricted'}}),{PRIVATE:{masked:true}});
});
test('cache isolates tabs, invalidates stale tickets and does not revive cleared previews',()=>{
  const c=createRuntimePreviewCache();const a=c.begin('a'),b=c.begin('b');assert.equal(c.publish('a','script1',a,{X:{value:'a'}}),true);assert.equal(c.publish('b','script2',b,{X:{value:'b'}}),true);
  assert.equal(c.read('a','script1').X.value,'a');assert.deepEqual(c.read('a','edited'),{});assert.equal(c.read('b','script2').X.value,'b');
  const old=c.begin('a');assert.deepEqual(c.read('a','script1'),{});const newer=c.begin('a');assert.equal(c.publish('a','script1',old,{}),false);c.invalidate('a');assert.equal(c.publish('a','script1',newer,{}),false);c.retain(['a']);assert.deepEqual(c.read('b','script2'),{});const last=c.begin('a');c.clear();assert.equal(c.publish('a','script1',last,{}),false);
});
