import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {buildScript} from '../requests/sandboxWebApis.fixture.js';
import {createEnvironmentActions} from '../../src/features/environments/controllers/environmentActions.js';
import {createActiveEnvironmentBridge} from '../../src/features/environments/controllers/createActiveEnvironmentBridge.js';
import {noEnvironmentSessionKey,readableEnvironmentValues,applySessionOverrides,sessionOverridesFromValues,storeSessionOverrides} from '../../src/features/environments/services/sessionEnvironment.js';
const run=async(code,input)=>JSON.parse(await vm.runInNewContext(buildScript(code,input).source,{}, {timeout:1000}));
const key=noEnvironmentSessionKey('workspace','ws','alice');
const store={current:new Map()};
const bridge=(sessionKey=key)=>createActiveEnvironmentBridge({
  STORAGE_WORKSPACE:'workspace',envScope:'workspace',activeEnvironment:null,
  activeSessionEnvironmentKey:sessionKey,activeSessionOverrides:store.current.get(sessionKey)||{},
  sessionEnvironmentOverlays:store,readableEnvironmentValues,applySessionOverrides,sessionOverridesFromValues,storeSessionOverrides,
  isSensitiveVariable:k=>k==='token',refreshSessionEnvironment:()=>{},
});
test('exact legacy Postman response script feeds next request with no selected environment',async()=>{
  store.current.clear();let notice='';
  const actions=createEnvironmentActions({STORAGE_WORKSPACE:'workspace',envScope:'workspace',
    rememberSessionValues:bridge().rememberSessionValues,setNotice:v=>{notice=v;},api:()=>{throw Error('must not write Cloud');}});
  const post=await run('var jsonData = JSON.parse(responseBody);\npostman.setEnvironmentVariable("token", jsonData.accessToken);',{
    phase:'post',variables:{},response:{body:'{"accessToken":"dummy-token"}',statusCode:200}});
  assert.equal(post.scriptFault,null);assert.deepEqual(post.environmentVariables,{token:'dummy-token'});
  const context={environment:null,scope:'workspace',sessionKey:key,initialValues:{}};
  await actions.applyScriptVariables(post.environmentVariables,context);
  assert.match(notice,/session only/);
  assert.deepEqual(bridge().varsFromEnv(),{token:'dummy-token'});
  assert.deepEqual(bridge().varsFromEnv(false),{token:'[REDACTED]'});
  const pre=await run('if(pm.variables.get("token")!=="dummy-token") throw Error("missing token");', {variables:bridge().varsFromEnv(),phase:'pre'});
  assert.equal(pre.scriptFault,null);
  assert.deepEqual(bridge(noEnvironmentSessionKey('workspace','other','alice')).varsFromEnv(),{});
  assert.deepEqual(bridge(noEnvironmentSessionKey('workspace','ws','bob')).varsFromEnv(),{});
  await actions.applyScriptVariables({},context);
  assert.deepEqual(bridge().varsFromEnv(),{});
});
test('no-environment keys isolate scopes and reject missing Cloud context',()=>{
  assert.notEqual(noEnvironmentSessionKey('local','ws','alice'),key);
  assert.equal(noEnvironmentSessionKey('workspace','','alice'),'');
});
