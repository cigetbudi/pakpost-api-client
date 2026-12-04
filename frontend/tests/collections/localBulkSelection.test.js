import test from 'node:test';
import assert from 'node:assert/strict';
import {applyLocalBulk,planLocalTargets,localTargetKey,localTargetFromKey,collectLocalVisibleKeys,localSourceAfterBulk,localDeletedExampleIds} from '../../src/features/collections/services/localBulkSelection.js';
import {applyLocalAction} from '../../src/features/collections/services/localCollectionActions.js';
import {validateLibrary,makeCollectionTree} from '../../src/features/collections/services/localCollections.js';
const fixture=()=>[
  {id:'a',name:'A',variables:[],folderDocs:{'["F"]':'docs','["F","Empty"]':'nested docs'},requests:[
    {id:'r1',name:'One',folderPath:['F'],responseExamples:[{id:'e1',name:'Success'},{id:'e2',name:'Failure'}]},
    {id:'r2',name:'Two',folderPath:['F'],responseExamples:[]},
    {id:'r3',name:'Three',folderPath:[],responseExamples:[]},
  ]},
  {id:'b',name:'B',variables:[],folderDocs:{'["Target"]':''},requests:[]},
];
const request=(id,c='a')=>({type:'request',collectionId:c,requestId:id});
const example=id=>({type:'example',collectionId:'a',requestId:'r1',exampleId:id});
const folder={type:'folder',collectionId:'a',folderPath:['F']};
const run=(data,operation)=>applyLocalBulk(data,operation,applyLocalAction,validateLibrary);
test('example keys cannot alias parent requests',()=>{
  assert.notEqual(localTargetKey(example('e1')),localTargetKey(request('r1')));
  assert.deepEqual(localTargetFromKey(localTargetKey(example('e1'))),example('e1'));
});
test('deleting a selected response example never deletes the request',()=>{
  const data=fixture(),result=run(data,{action:'bulkDelete',items:[example('e1')]});
  assert.equal(result.collections[0].requests.length,3);
  assert.deepEqual(result.collections[0].requests[0].responseExamples.map(e=>e.id),['e2']);
  assert.equal(data[0].requests[0].responseExamples.length,2);
  assert.deepEqual([...localDeletedExampleIds({scope:'local',collectionId:'a',requestId:'r1'},result.targets)],['e1']);
});
test('folder covers selected descendants and bulk delete leaves other requests',()=>{
  const data=fixture(),items=[folder,request('r1'),example('e1'),request('r3')];
  assert.equal(planLocalTargets(data,items).length,2);
  const result=run(data,{action:'bulkDelete',items:[folder,request('r1'),example('e1')]});
  assert.deepEqual(result.collections[0].requests.map(r=>r.id),['r3']);
  assert.deepEqual(result.collections[0].folderDocs,{});
  assert.equal(localSourceAfterBulk({scope:'local',collectionId:'a',requestId:'r1'},data,result.targets,{action:'bulkDelete'}),null);
});
test('bulk request move across collections preserves order and examples',()=>{
  const data=fixture(),operation={action:'bulkMove',items:[request('r1'),request('r3')],targetCollectionId:'b',targetFolderPath:['Target']};
  const result=run(data,operation);
  assert.deepEqual(result.collections[0].requests.map(r=>r.id),['r2']);
  assert.deepEqual(result.collections[1].requests.map(r=>r.id),['r1','r3']);
  assert.equal(result.collections[1].requests[0].responseExamples.length,2);
  assert.deepEqual(localSourceAfterBulk({scope:'local',collectionId:'a',requestId:'r1'},data,result.targets,operation),{scope:'local',collectionId:'b',requestId:'r1',folderPath:['Target']});
});
test('moving folder and selected child moves it once, including pending sources',()=>{
  const data=fixture(),operation={action:'bulkMove',items:[folder,request('r1')],targetCollectionId:'b',targetFolderPath:['Target']};
  const result=run(data,operation);
  assert.deepEqual(result.collections[1].requests.map(r=>r.id),['r1','r2']);
  assert.equal(result.collections[1].folderDocs['["Target","F","Empty"]'],'nested docs');
  const pending={scope:'local',collectionId:'a',pending:true,folderPath:['F','Empty']};
  assert.deepEqual(localSourceAfterBulk(pending,data,result.targets,operation).folderPath,['Target','F','Empty']);
});
test('stale target, example move, and cycle fail before mutating original state',()=>{
  const data=fixture(),before=JSON.stringify(data);
  assert.throws(()=>run(data,{action:'bulkDelete',items:[request('r1'),request('missing')]}));
  assert.throws(()=>run(data,{action:'bulkMove',items:[example('e1')],targetCollectionId:'b',targetFolderPath:[]}));
  assert.throws(()=>run(data,{action:'bulkMove',items:[folder],targetCollectionId:'a',targetFolderPath:['F','Empty']}));
  assert.equal(JSON.stringify(data),before);
});
test('visible selection order includes unmounted request rows and examples only when expanded',()=>{
  const data=fixture(),tree=makeCollectionTree(data[0].requests,data[0].folderDocs);
  const keys=collectLocalVisibleKeys(tree,'a',{'a:["F"]':true,'examples:a:r1':true});
  assert.ok(keys.includes(localTargetKey(example('e1'))));
  assert.ok(keys.indexOf(localTargetKey(request('r1')))<keys.indexOf(localTargetKey(example('e1'))));
  assert.ok(!collectLocalVisibleKeys(tree,'a',{}).includes(localTargetKey(request('r1'))));
});
