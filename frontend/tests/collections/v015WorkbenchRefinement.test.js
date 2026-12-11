import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateLocalFolder} from '../../src/features/collections/services/duplicateLocalFolder.js';
import {chooseCloudExample,cloudExampleDeleteIds,emptyCloudExamples,removeCloudExamples} from '../../src/features/collections/services/cloudExampleSelection.js';
import {statusTone} from '../../src/features/requests/services/responseExamples.js';
const collection=()=>({id:'col',folderDocs:{'["A"]':'root docs','["A","Empty"]':'empty docs','["A","Nested"]':'nested docs','["A (copy)"]':'existing copy'},requests:[{id:'original',name:'Endpoint',folderPath:['A','Nested'],rows:[{key:'X-Test',value:'one'}],preScript:'pm.test("ok",()=>{});',documentation:'request docs',responseExamples:[{id:'example',name:'Success',headers:{x:'one'},body:'{}',statusCode:200}],result:{statusCode:200}},{id:'other',folderPath:['B']}]});
let counter=0;const id=()=>`new-${++counter}`;
test('folder copy is recursive, preserves empty folders, examples and docs, never overwrites siblings',()=>{
  const original=collection();const before=structuredClone(original);
  const copy=duplicateLocalFolder(original,['A'],id);
  assert.deepEqual(original,before);
  assert.equal(copy.folderDocs['["A (copy 2)"]'],'root docs');
  assert.equal(copy.folderDocs['["A (copy 2)","Empty"]'],'empty docs');
  const request=copy.requests.at(-1);
  assert.deepEqual(request.folderPath,['A (copy 2)','Nested']);
  assert.notEqual(request.id,'original');assert.notEqual(request.responseExamples[0].id,'example');
  assert.equal(request.responseExamples[0].body,'{}');assert.equal(request.documentation,'request docs');assert.equal(request.preScript,original.requests[0].preScript);assert.equal(request.result,null);
  request.rows[0].value='changed';request.responseExamples[0].headers.x='changed';
  assert.deepEqual(original,before);
  const again=duplicateLocalFolder({...original,...copy},['A'],id);
  assert.equal(again.folderDocs['["A (copy 3)","Nested"]'],'nested docs');
});
test('empty folder and invalid source',()=>{
  const original=collection();const copy=duplicateLocalFolder(original,['A','Empty'],id);
  assert.equal(copy.folderDocs['["A","Empty (copy)"]'],'empty docs');
  assert.equal(copy.requests.length,original.requests.length);
  assert.throws(()=>duplicateLocalFolder(original,['missing'],id),/not found/);
  assert.throws(()=>duplicateLocalFolder(original,[],id),/required/);
});
test('Cloud example Ctrl/Cmd toggle and Shift range remain scoped to the parent request',()=>{
  const keys=['a','b','c','d'];
  let group=chooseCloudExample(emptyCloudExamples(),'r1','Request','a',keys);
  group=chooseCloudExample(group,'r1','Request','c',keys,{toggle:true});assert.deepEqual(group.ids,['a','c']);
  group=chooseCloudExample(group,'r1','Request','d',keys,{range:true});assert.deepEqual(group.ids,['c','d']);
  assert.deepEqual(cloudExampleDeleteIds(group,'r1','c'),['c','d']);
  assert.deepEqual(cloudExampleDeleteIds(group,'r1','b'),['b']);
  group=chooseCloudExample(group,'r2','Other','b',keys,{toggle:true});assert.deepEqual(group.ids,['b']);
  group=chooseCloudExample(group,'r2','Other','b',keys,{all:true});assert.deepEqual(group.ids,keys);
});
test('bulk examples reject stale or ambiguous identifiers before mutation',()=>{
  const source=[{id:'a',body:'one'},{id:'b',body:'two'},{id:'c',body:'three'}];
  assert.deepEqual(removeCloudExamples(source,['a','c']),[{id:'b',body:'two'}]);
  assert.equal(source.length,3);
  assert.throws(()=>removeCloudExamples(source,['a','missing']),/missing/);
  assert.throws(()=>removeCloudExamples(source,['a','a']),/distinct/);
  assert.throws(()=>removeCloudExamples([...source,{id:'a'}],['a']),/ambiguous/);
});
test('HTTP status tones are distinct for all five classes and neutral for invalid codes',()=>{
  assert.deepEqual([101,204,302,404,503,0,600,200.5].map(statusTone),['info','good','redirect','client-error','bad','neutral','neutral','neutral']);
});
