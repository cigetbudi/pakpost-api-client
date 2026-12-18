import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEnvironmentFiles,MAX_ENVIRONMENT_IMPORT_FILE_BYTES} from '../../src/features/environments/services/environmentFileBatch.js';
import {parseEnvironmentDocument,uniqueEnvironmentImports} from '../../src/features/environments/services/environmentImport.js';
import {createEnvironmentActions} from '../../src/features/environments/controllers/environmentActions.js';
import {createCollectionImportActions} from '../../src/features/collections/controllers/collectionImportActions.js';
import {allowedStorageScope} from '../../src/features/import-export/services/storageScope.js';
const file=(name,doc)=>new File([typeof doc==='string'?doc:JSON.stringify(doc)],name);
const pm=(name='Dev')=>({name,values:[{key:'token',value:'private',type:'secret'},{key:'disabled',value:'x',enabled:false}]});
const parser={parseDocument:parseEnvironmentDocument,parseYaml:async()=>{throw Error('secret input');}};
const noop=()=>{};

test('mixed environment files are parsed in order, with malformed and unsupported inputs skipped without leaking values',async()=>{
  const result=await prepareEnvironmentFiles([file('a.json',pm()),file('bad.json','{broken secret input'),file('b.json',{v:2,name:'UAT',variables:[{key:'url',initialValue:'https://example.test',secret:false}]}),file('other.json',{info:{name:'collection'},item:[]})],parser);
  assert.equal(result.accepted,2);assert.deepEqual(result.environments.map(e=>e.name),['Dev','UAT']);
  assert.deepEqual(result.environments[0].variables,[{key:'token',value:'private',isSecret:true}]);
  assert.deepEqual(result.failed.map(x=>x.name),['bad.json','other.json']);assert.doesNotMatch(JSON.stringify(result.failed),/secret input/);
});
test('YAML fallback and one-file imports remain supported',async()=>{
  const result=await prepareEnvironmentFiles([file('env.yaml','name: Dev')],{...parser,parseYaml:async()=>pm()});
  assert.equal(result.accepted,1);assert.equal(result.environments[0].name,'Dev');
});
test('file, aggregate size and environment limits are enforced before persistence',async()=>{
  let reads=0;const large={name:'large.json',size:MAX_ENVIRONMENT_IMPORT_FILE_BYTES+1,text:async()=>{reads++;return '{}';}};
  const result=await prepareEnvironmentFiles([large,file('ok.json',pm())],parser);
  assert.equal(reads,0);assert.equal(result.accepted,1);assert.equal(result.failed[0].reason,'exceeds 3 MB');
  await assert.rejects(prepareEnvironmentFiles(Array(21).fill(file('a.json',pm())),parser),/at most 20/);
  await assert.rejects(prepareEnvironmentFiles(Array(4).fill(large),parser),/12 MB/);
  const session={format:'pakpost-workbench-session',environments:Array.from({length:50},(_,i)=>({name:`env${i}`,variables:[]}))};
  const limited=await prepareEnvironmentFiles([file('session.json',session),file('extra.json',pm())],parser);
  assert.equal(limited.environments.length,50);assert.equal(limited.failed.length,1);
});
test('one Local persistence batch deduplicates existing and selected names and reports skipped files',async()=>{
  let rows=[{id:'old',name:'Dev',variables:[]}],notice='',calls=0;
  const persistence=createCollectionImportActions({STORAGE_LOCAL:'local',STORAGE_WORKSPACE:'workspace',localEnvironments:rows,workspaceFetchEpoch:{current:0},uniqueEnvironmentImports,setLocalEnvironments:fn=>rows=fn(rows),setStorageScope:noop,selectEnvironmentForContext:noop,api:()=>{throw Error('unexpected network');}});
  const actions=createEnvironmentActions({STORAGE_WORKSPACE:'workspace',allowedStorageScope,parseEnvironmentDocument,importPreparedEnvironments:async(...args)=>{calls++;return persistence.importPreparedEnvironments(...args);},setNotice:v=>notice=v,getMessage:e=>e.message});
  await actions.importEnvironmentFile([file('a.json',pm()),file('b.json',pm()),file('bad.json',{})],'workspace');
  assert.equal(calls,1);assert.deepEqual(rows.map(e=>e.name),['Dev','Dev (2)','Dev (3)']);assert.match(notice,/2 environment\(s\) from 2 file\(s\).*Local.*bad.json/);
  await assert.rejects(actions.importEnvironmentFile([file('bad.json',{})],'local'),/bad.json/);assert.equal(calls,1);
});
test('Cloud keeps explicit destination, reports uncertain partial writes, and does not retry or fall back',async()=>{
  let calls=0,notice='';
  const actions=createEnvironmentActions({STORAGE_WORKSPACE:'workspace',allowedStorageScope,token:'test',parseEnvironmentDocument,importPreparedEnvironments:async(envs,dest)=>{calls++;assert.equal(dest,'workspace');assert.equal(envs.length,2);throw Error('Cloud import partially completed (1/2 environments)');},setNotice:v=>notice=v,getMessage:e=>e.message});
  await assert.rejects(actions.importEnvironmentFile([file('a.json',pm()),file('b.json',pm())],'workspace'),/partially completed.*Refresh Cloud before retrying/);
  assert.equal(calls,1);assert.equal(notice,'');
});
