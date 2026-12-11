import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveVars,resolveRows} from '../../src/features/requests/services/requestVariableResolution.js';
import {dynamicVariableScope,DYNAMIC_VARIABLES} from '../../src/features/requests/services/dynamicVariables.js';
import {suggestVariables,insertVariable,splitUrlVariables} from '../../src/features/requests/services/urlSuggestions.js';
import {variableDescriptors} from '../../src/features/environments/services/variableExperience.js';
import {createRequestTimeline} from '../../src/features/requests/services/requestTimeline.js';
test('scope is consistent but never persisted into environment values',()=>{
  const values={nested:'{{$guid}}'};
  const s=dynamicVariableScope(values);
  const uuid=resolveVars('{{nested}}',s).value;
  assert.match(uuid,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(resolveVars('{{$randomUUID}}',s).value,uuid);
  assert.equal(resolveRows([{key:'x',value:'{{$guid}}'}],s)[0].value,uuid);
  assert.notEqual(resolveVars('{{$guid}}',dynamicVariableScope(values)).value,uuid);
  assert.deepEqual(Object.keys(s),['nested']);assert.deepEqual(values,{nested:'{{$guid}}'});
  assert.equal(resolveVars('{{$guid}}',dynamicVariableScope({},s)).value,uuid);
});
test('all generators have safe shapes; timestamp pair shares clock',()=>{
  const s=dynamicVariableScope();const val=k=>resolveVars(`{{${k}}}`,s).value;
  assert.match(val('$randomEmail'),/^test-[a-f0-9]{16}@example\.test$/);
  assert.match(val('$randomHex'),/^[a-f0-9]{16}$/);
  assert.match(val('$randomNumeric'),/^\d{12}$/);
  assert.ok(+val('$randomInt')>=0&&+val('$randomInt')<=1000);
  assert.equal(+val('$timestamp'),Math.floor(Date.parse(val('$isoTimestamp'))/1000));
  for(const key of Object.keys(DYNAMIC_VARIABLES))assert.ok(val(key));
});
test('unsupported dynamic names fail closed; normal variables keep precedence',()=>{
  assert.throws(()=>resolveVars('{{$noSuchVariable}}',{}),/Unresolved/);
  assert.equal(resolveVars('{{normal}}',{normal:'ok'}).value,'ok');
  assert.deepEqual(resolveVars('{{$missing}}',{},false).unresolved,['$missing']);
});
test('typing dollar suggests dynamic names, no eager generated preview',()=>{
  assert.ok(suggestVariables('{{$',3,{}).includes('$guid'));
  assert.deepEqual(suggestVariables('{{foo',5,{foo:1}),['foo']);
  assert.equal(insertVariable('{{$gu}}',5,'$guid').url,'{{$guid}}');
  assert.equal(splitUrlVariables('{{$guid}}')[0].type,'known');
  const [part]=variableDescriptors('{{$guid}}');assert.equal(part.dynamic,true);assert.equal(part.value,null);
});
test('timing records measured durations and never invents network internals',()=>{
  let now=10;const timer=createRequestTimeline('native',()=>now);
  now=12;timer.mark('collection');now=15;timer.mark('pre');now=20;timer.mark('prepare');now=120;timer.mark('transport');now=125;timer.mark('post');now=126;timer.mark('finalize');
  const result=timer.finish(90);assert.equal(result.totalMs,116);assert.equal(result.reportedMs,90);
  assert.deepEqual(result.stages.map(s=>s.elapsedMs),[2,3,5,100,5,1]);
  assert.equal(result.stages.some(s=>s.id==='dns'||s.id==='tls'),false);
});

import {buildRequestCommand} from '../../src/features/requests/services/requestCommand.js';
import {syntaxProblem} from '../../src/features/requests/services/requestSourceFormatting.js';
test('command resolves URL, query, headers, authorization and body with one scope',()=>{
  const draft={method:'POST',url:'https://example.test/{{$guid}}',params:[{key:'id',value:'{{$guid}}'}],rows:[{key:'X-Request-ID',value:'{{$guid}}'}],body:'{"id":"{{$guid}}","timestamp":{{$timestamp}}}',format:'application/json',formFields:[],binaryFile:{base64:'',name:''},auth:{authType:'apiKey',apiKeyIn:'header',apiKeyName:'X-Correlation-ID',apiKeyValue:'{{$guid}}'}};
  const command=buildRequestCommand(draft,{}),url=new URL(command.url),id=url.pathname.slice(1);
  assert.equal(url.searchParams.get('id'),id);assert.equal(command.headers['X-Request-ID'],id);assert.equal(command.headers['X-Correlation-ID'],id);assert.equal(JSON.parse(command.body).id,id);
  assert.notEqual(new URL(buildRequestCommand(draft,{}).url).pathname,url.pathname);
  assert.equal(syntaxProblem(draft.body,'json'),null);
});
