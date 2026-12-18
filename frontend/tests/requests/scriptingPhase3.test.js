import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {buildScript} from './sandboxWebApis.fixture.js';
import {parseScriptOutput} from '../../src/features/requests/services/sandboxLimits.js';
import {createAsyncOperations} from '../../src/features/requests/services/sandboxAsyncBridge.js';
import {createSessionVault,createScriptVault} from '../../src/features/requests/services/scriptVault.js';
import {createNetworkSession} from '../../src/features/requests/services/networkSession.js';
import {createSavedScriptRequestExecutor} from '../../src/features/requests/services/scriptSavedRequest.js';
import {scriptHttpOriginPolicy} from '../../src/features/requests/services/scriptHttpTransport.js';
import {dynamicVariableScope,dynamicScriptValues} from '../../src/features/requests/services/dynamicVariables.js';
import {resolveVars} from '../../src/features/requests/services/requestVariableResolution.js';
async function guest(code,input={},options={},packages){
  const operations=createAsyncOperations({hostCrypto:webcrypto,deadline:Date.now()+10000,...options});
  const ctx=vm.createContext({URL,URLSearchParams,TextEncoder,TextDecoder,btoa,atob,crypto:webcrypto,__pakpostAsyncBridge:operations.call,...(packages?{__pakpostLibrarySources:packages.manifest,__pakpostLibrarySource:name=>packages.sources[name]}:{})});
  try{return parseScriptOutput(await vm.runInContext(buildScript(code,input).source,ctx,{timeout:1500}));}finally{operations.close();}
}
test('lazy pinned module loader returns a cached real export shape, rejects registry versions and keeps bridge off globalThis',async()=>{
  const p={manifest:{moment:'2.30.1'},sources:{moment:'var __pakpostPackage={version:"fixture",utc:()=>"UTC"};'}};
  const r=await guest(`const m=require('moment');pm.variables.set('same',m===pm.require('npm:moment@2.30.1'));pm.variables.set('value',m.utc());pm.variables.set('hidden',typeof globalThis.__pakpostLibrarySource);for(const key of ['npm:moment@2.0.0','jsr:foo@1','node:fs']){try{pm.require(key);throw Error('allowed')}catch(e){if(e.message==='allowed')throw e;}}`,{}, {},p);
  assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.deepEqual(r.localVariables,{same:'true',value:'UTC',hidden:'undefined'});
});
test('vault operations are scoped, permission-gated and not serialized',async()=>{
  const vault=createSessionVault();vault.set('sid','synthetic');assert.deepEqual(vault.names(),['sid']);assert.equal(JSON.stringify(vault),'{}');let allowed=true;const api=createScriptVault(vault,()=>allowed);
  const r=await guest(`const v=await pm.vault.get('sid');pm.variables.set('found',v==='synthetic');await pm.vault.set('test','dummy');await pm.vault.unset('test');`,{}, {vaultOperation:args=>api(args)});
  assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.equal(r.localVariables.found,'true');assert.deepEqual(vault.names(),['sid']);allowed=false;assert.throws(()=>api(['get','other']),/denied/);assert.throws(()=>api(['get','sid'],()=>false),/unavailable/);assert.throws(()=>vault.set('__proto__','x'),/Invalid/);vault.clear();assert.deepEqual(vault.names(),[]);
  let current=true;const session=createNetworkSession({mode:'browser',scope:'workspace',workspaceId:'a',isCurrent:()=>current});session.vault.set('one','a');assert.equal(session.vaultAccess({scope:'workspace',workspaceId:'a'}).get('one'),'a');assert.throws(()=>session.vaultAccess({scope:'workspace',workspaceId:'b'}).get('one'),/unavailable/);current=false;assert.throws(()=>session.vaultAccess({scope:'workspace',workspaceId:'a'}).get('one'),/unavailable/);
});
test('saved request runs real collection/request scripts, resolves overrides, uses existing command transport, keeps child writes isolated',async()=>{
  const target={id:'child',method:'POST',name:'Child',url:'https://example.test/token',format:'application/json',body:'{"value":"{{test}}"}',rows:[],params:[],formFields:[],preScript:`pm.request.headers.upsert({key:'X-Child',value:pm.variables.get('test')});`,postScript:`pm.environment.set('private','child-only');pm.test('ok',()=>pm.expect(pm.response.code).to.equal(200));`};
  const calls=[];let approved=true;
  const sandbox=async (code,phase,env,request,response,local,collection,data,info,legacyHelpers,options)=>{const r=await guest(code,{phase,variables:env,request,response,localVariables:local,collectionVariables:collection,iterationData:data,iterationInfo:info,legacyHelpers,globalVariables:options?.globalVariables,dynamicValues:options?.dynamicValues});return {...r,error:r.scriptFault?.message||null};};
  const execute=createSavedScriptRequestExecutor({load:async id=>id==='child'?target:undefined,sandbox,send:async cmd=>{calls.push(cmd);return {statusCode:200,headers:{},body:'{"accessToken":"dummy"}',elapsedMs:1};},approve:()=>approved,currentId:'parent',collectionPre:`pm.request.headers.upsert({key:'X-Collection',value:'yes'});`});
  const result=await guest(`const result=await pm.execution.runRequest('child',{variables:{test:'override'}});pm.variables.set('token',result.json().accessToken);pm.variables.set('isolated',pm.environment.get('private')===undefined);`,{}, {runRequest:input=>execute(input)});
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));assert.equal(result.localVariables.token,'dummy');assert.equal(result.localVariables.isolated,'true');assert.equal(calls[0].headers['X-Child'],'override');assert.equal(calls[0].headers['X-Collection'],'yes');assert.equal(calls[0].body,'{"value":"override"}');
  approved=false;await assert.rejects(execute({id:'child',overrides:{test:'x'}}),/not authorized/);await assert.rejects(execute({id:'parent'}),/different/);await assert.rejects(execute({id:'../evil'}),/different/);assert.equal(calls.length,1);
});
test('cross-origin policy requires separate approval, rejects invalid URLs and caches per-origin decisions',()=>{
  const prompts=[];const policy=scriptHttpOriginPolicy('https://a.test',origin=>{prompts.push(origin);return origin==='https://b.test';});
  assert.equal(policy({url:'https://a.test/echo'}).url,'https://a.test/echo');assert.equal(policy({url:'https://b.test/echo'}).url,'https://b.test/echo');policy({url:'https://b.test/again'});assert.throws(()=>policy({url:'https://c.test'}),/approved/);assert.throws(()=>policy({url:'https://c.test'}),/approved/);assert.throws(()=>policy({url:'https://u:p@a.test'}),/destination/);assert.deepEqual(prompts,['https://b.test','https://c.test']);
});
test('expanded dynamic variables stay stable between resolver and sandbox and use reserved domains',async()=>{
  const scope=dynamicVariableScope({});const dynamic=dynamicScriptValues(scope);assert.match(dynamic.$randomDomainName,/\.example\.test$/);assert.match(dynamic.$randomHexColor,/^#[0-9a-f]{6}$/);assert.equal(resolveVars('{{$randomUrl}}',scope).value,dynamic.$randomUrl);const r=await guest(`pm.variables.set('value',pm.variables.replaceIn('{{$randomUrl}}'));`,{dynamicValues:dynamic});assert.equal(r.localVariables.value,dynamic.$randomUrl);
});
