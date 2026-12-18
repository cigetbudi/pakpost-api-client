import {sandboxSchemaGuest} from '../../src/features/requests/services/sandboxSchemaGuest.js';
import test from 'node:test';
import {portableScriptGuest} from '../../src/features/requests/services/portableScriptGuest.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseEnvironmentDocument} from '../../src/features/environments/services/environmentImport.js';
import {parsePostmanCollection} from '../../src/features/import-export/services/postmanImport.js';
import {validateScriptInput} from '../../src/features/requests/services/sandboxLimits.js';
import {filterCloudRequests} from '../../src/features/collections/services/cloudRenderBudget.js';
import {selectFolderExport} from '../../src/features/collections/services/folderExport.js';
import {safeExportDraft} from '../../src/features/import-export/services/postmanExport.js';
import {makeCollectionTree} from '../../src/features/collections/services/localCollections.js';
const worker=readFileSync(new URL('../../src/features/requests/services/sandbox.worker.js',import.meta.url),'utf8');
const prefix=worker.split('const prefix=String.raw`')[1].split('`;')[0];
const suffix=worker.split('const suffix=String.raw`')[1].split('`;')[0];
// Exercise the actual guest wrapper, with a separate isolated VM for each phase.
// CryptoJS/WASM itself is covered by the existing integration suite and e2e below.
const run=async(code,input={})=>{
  const data={phase:'pre',variables:{},collectionVariables:{},localVariables:{},request:{method:'POST',body:{mode:'raw',raw:'{"hello":1}'},headers:{}},...input};
  const initial=JSON.stringify(data);
  const p=prefix.replace('${JSON.stringify(initial)}',JSON.stringify(initial)).replace('${portableScriptGuest}',()=>portableScriptGuest).replace('${sandboxSchemaGuest}',()=>sandboxSchemaGuest).replaceAll('${SANDBOX_LIMITS.records}','500').replaceAll('${SANDBOX_LIMITS.line}','8192');
  return JSON.parse(await vm.runInNewContext(p+code+suffix,{}, {timeout:1000}));
};
test('Postman explicit secret flag is preserved and disabled duplicate rows cannot override active values',()=>{
  const [env]=parseEnvironmentDocument({name:'Synthetic',values:[{key:'BASE_URL',value:'https://example.test',enabled:true},{key:'BASE_URL',value:'https://disabled.test',enabled:false},{key:'TOKEN',value:'',secret:true}]});
  assert.deepEqual(env.variables,[{key:'BASE_URL',value:'https://example.test',isSecret:false},{key:'TOKEN',value:'',isSecret:true}]);
});
test('Postman folder events import in ancestor order with separate lexical scopes',async()=>{
  const event=(listen,code)=>({listen,script:{exec:[code]}});
  const [draft]=parsePostmanCollection({info:{name:'Synthetic'},item:[{name:'Outer',event:[event('prerequest','const n=await Promise.resolve(1); postman.setEnvironmentVariable("a",n);')],item:[{name:'Inner',event:[event('prerequest','const n=await Promise.resolve(2); postman.setEnvironmentVariable("b",n);')],item:[{name:'Request',event:[event('prerequest','const n=await Promise.resolve(3); postman.setEnvironmentVariable("c",n);')],request:{method:'POST',url:'https://example.test'}}]}]}]});
  const output=await run(draft.preScript);assert.equal(output.scriptFault,null);assert.deepEqual(output.environmentVariables,{a:'1',b:'2',c:'3'});
});
test('legacy helpers survive only from pre to post of one request; raw body and postman aliases work',async()=>{
  const pre=await run('Object.prototype.encrypt=(x)=>"wrapped:"+x; Object.prototype.decrypt=(x)=>x.slice(8); payload=""+pm.request.body; postman.setEnvironmentVariable("body",payload); pm.environment.set("result",_.encrypt("hello"));');
  assert.equal(pre.scriptFault,null);assert.equal(pre.environmentVariables.body,'{"hello":1}');
  const post=await run('pm.environment.set("decoded",require("lodash").decrypt(pm.environment.get("result")));',{phase:'post',variables:pre.environmentVariables,legacyHelpers:pre.legacyHelpers});
  assert.equal(post.scriptFault,null);assert.equal(post.environmentVariables.decoded,'hello');
  assert.ok((await run('_.decrypt("x")',{phase:'post'})).scriptFault);
  assert.ok((await run('require("fs")')).scriptFault);
  assert.throws(()=>validateScriptInput({code:'',legacyHelpers:{constructor:'()=>1'}}),/Invalid legacy/);
});
test('legacy responseBody alias saves a login token from raw response JSON',async()=>{
  const body=' {"token":"synthetic-token"}\n';
  const result=await run('pm.test("Status code is 200",function(){var res=JSON.parse(responseBody);pm.environment.set("TOKEN",res.token);});pm.test("Raw response",()=>pm.expect(responseBody).to.equal(pm.response.text()));',{phase:'post',response:{statusCode:200,body}});
  assert.equal(result.scriptFault,null);
  assert.equal(result.environmentVariables.TOKEN,'synthetic-token');
  assert.equal(result.tests.length,2);
  assert.ok(result.tests.every(t=>t.passed));
});
test('folder export excludes siblings and keeps nested docs, scripts and paths',()=>{
  const exported=selectFolderExport({name:'Root',preScript:'helper',variables:[],folderDocs:{'["A"]':'A docs','["A","B"]':'B docs','["C"]':'private sibling'},folderPaths:[['A'],['A','B'],['C']],requests:[{name:'one',folderPath:['A','B']},{name:'two',folderPath:['C']}]},['A']);
  assert.equal(exported.documentation,'A docs');assert.equal(exported.preScript,'helper');assert.deepEqual(exported.folderDocs,{'["B"]':'B docs'});assert.deepEqual(exported.folderPaths,[['B']]);assert.deepEqual(exported.requests,[{name:'one',folderPath:['B']}]);
});
test('Local empty folders survive tree creation',()=>{
  const tree=makeCollectionTree([],{ '["A","Empty"]':'' });
  assert.equal(tree.folders[0].folders[0].name,'Empty');
});
test('safe export keeps pure references but never literal credentials',()=>{
  const out=safeExportDraft({bearerToken:'{{TOKEN}}',basicPassword:'fake-literal',rows:[{key:'Authorization',value:'Bearer {{TOKEN}}'},{key:'x-api-key',value:'fake-literal'}]});
  assert.equal(out.bearerToken,'{{TOKEN}}');assert.equal(out.basicPassword,'{{REDACTED}}');assert.equal(out.rows[0].value,'Bearer {{TOKEN}}');assert.equal(out.rows[1].value,'{{REDACTED}}');
});
test('Cloud folder method sort does not mutate input',()=>{
  const rows=[{name:'B',method:'POST'},{name:'A',method:'GET'}];
  assert.deepEqual(filterCloudRequests(rows,'','method').map(x=>x.name),['A','B']);
  assert.equal(rows[0].name,'B');
});

test('Bruno native variables, header mutation and response tests use the real guest wrapper',async()=>{
  const pre=await run('bru.setVar("token","synthetic");bru.setCollectionVar("collection","yes");req.setHeader("X-Test",bru.getVar("token"));pm.environment.set("env","ok");');
  assert.equal(pre.scriptFault,null);assert.deepEqual(pre.requestHeaderOverrides,{'X-Test':'synthetic'});
  assert.deepEqual(pre.localVariables,{token:'synthetic'});assert.deepEqual(pre.collectionVariables,{collection:'yes'});
  const post=await run('const {expect}=require("chai");bru.setEnvVar("token",res.getBody().token);test("good",()=>expect(res.status).to.be.oneOf([200,201]));test("bad",()=>expect(res.getStatus()).to.equal(404));',{phase:'post',response:{statusCode:200,headers:{'Content-Type':'application/json'},body:'{"token":"new"}',elapsedMs:12},localVariables:pre.localVariables,collectionVariables:pre.collectionVariables});
  assert.equal(post.scriptFault,null);assert.equal(post.environmentVariables.token,'new');assert.deepEqual(post.tests.map(t=>t.passed),[true,false]);
});
test('Insomnia scope and native assertions share existing request/response pipeline',async()=>{
 const pre=await run('insomnia.environment.set("key","value");insomnia.baseEnvironment.set("base","yes");insomnia.variables.set("local","temporary");insomnia.request.addHeader({key:"X-Test",value:insomnia.environment.replaceIn("{{key}}")});');
 assert.equal(pre.scriptFault,null);assert.deepEqual(pre.requestHeaderOverrides,{'X-Test':'value'});assert.equal(pre.collectionVariables.base,'yes');
 const post=await run('insomnia.environment.set("saved",insomnia.response.json().token);insomnia.test("header",()=>insomnia.expect(insomnia.response.headers.find(x=>x.key==="Content-Type").value).to.equal("application/json"));insomnia.test("async supported",async()=>{});',{phase:'post',response:{statusCode:200,headers:{'Content-Type':'application/json'},body:'{"token":"new"}'},variables:pre.environmentVariables,localVariables:pre.localVariables,collectionVariables:pre.collectionVariables});
 assert.equal(post.scriptFault,null);assert.equal(post.environmentVariables.saved,'new');assert.deepEqual(post.tests.map(t=>t.passed),[true,true]);
});
test('Portable adapter refuses unsupported transport and host access',async()=>{
 for(const code of ['bru.sendRequest("https://example.test")','insomnia.sendRequest("https://example.test")','req.setUrl("https://example.test")','require("fs")'])assert.match((await run(code)).scriptFault.message,/not supported|not available/);
 assert.match((await run('req.setHeader("x","y")',{phase:'post'})).scriptFault.message,/pre-request/);
});
