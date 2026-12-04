import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImportText} from '../../src/features/import-export/services/importExport.js';
import {collectionImportLimit,validateImportFileSize} from '../../src/features/import-export/services/importLimits.js';
import {toLocalCollection,validateLibrary} from '../../src/features/collections/services/localCollections.js';
import {createCollectionImportActions} from '../../src/features/collections/controllers/collectionImportActions.js';
import {collectionImportSources,allowedStorageScope} from '../../src/features/import-export/services/storageScope.js';

const postman=count=>JSON.stringify({info:{name:'Stress'},item:Array.from({length:count},(_,i)=>({name:`Endpoint ${i}`,request:{method:'GET',url:`https://example.test/${i}`}}))});
test('Postman Desktop Local import accepts 10000 endpoints, keeps Cloud and browser budgets',()=>{
  const desktop=collectionImportLimit('local',true);
  assert.equal(desktop,10000);
  assert.equal(collectionImportLimit('workspace',true),200);
  assert.equal(collectionImportLimit('local',false),500);
  assert.throws(()=>parseImportText(postman(201),{maxRequests:collectionImportLimit('workspace',true)}),/maximum 200/);
  assert.throws(()=>parseImportText(postman(501),{maxRequests:collectionImportLimit('local',false)}),/maximum 500/);
  const parsed=parseImportText(postman(10000),{maxRequests:desktop});
  assert.equal(parsed.requests.length,10000);
  assert.equal(validateLibrary(parsed.collections.map(c=>toLocalCollection(c)),{maxRequests:desktop})[0].requests.length,10000);
  assert.throws(()=>parseImportText(postman(10001),{maxRequests:desktop}),/maximum 10000/);
  assert.throws(()=>parseImportText(postman(1),{maxRequests:10001}),/Invalid collection import request limit/);
});
test('OpenAPI and Insomnia use destination limits without silently truncating resources',()=>{
  const count=2100;
  const openapi={openapi:'3.1.0',info:{title:'Stress'},paths:Object.fromEntries(Array.from({length:count},(_,i)=>[`/r${i}`,{get:{responses:{}}}]))};
  const insomnia={__export_format:4,resources:[{_id:'w',_type:'workspace',name:'Stress'},...Array.from({length:count},(_,i)=>({_id:`r${i}`,_type:'request',parentId:'w',name:`R${i}`,url:`https://example.test/${i}`,method:'GET'}))]};
  for(const doc of [openapi,insomnia]){
    assert.throws(()=>parseImportText(JSON.stringify(doc),{maxRequests:200}),/Import limit/);
    assert.equal(parseImportText(JSON.stringify(doc),{maxRequests:10000}).requests.length,count);
  }
});
test('Desktop import size differs from Cloud and browser; tab backup stays limited',()=>{
  assert.doesNotThrow(()=>validateImportFileSize(4*1024*1024,'local',true));
  assert.throws(()=>validateImportFileSize(4*1024*1024,'workspace',true),/3 MiB/);
  assert.throws(()=>validateImportFileSize(4*1024*1024,'local',false),/3 MiB/);
  assert.throws(()=>validateImportFileSize(33*1024*1024,'local',true),/32 MiB/);
  assert.throws(()=>parseImportText(JSON.stringify({format:'pakpost-workbench-session',version:1,requests:Array.from({length:201},()=>({}))}),{maxRequests:10000}),/200 requests/);
});
test('controller imports a large Local collection without a Cloud write',async()=>{
  const old=globalThis.window;
  globalThis.window={__TAURI_INTERNALS__:{}};
  try{
    let saved;
    const noop=()=>{};
    const actions=createCollectionImportActions({STORAGE_LOCAL:'local',STORAGE_WORKSPACE:'workspace',allowedStorageScope,collectionImportSources,localCollections:[],toLocalCollection,validateLibrary,setLocalCollections:rows=>saved=rows,token:'test',setStorageScope:noop,setExplorerTab:noop,setSidebarCollapsed:noop,setPage:noop,api:()=>{throw Error('Unexpected network');}});
    const data=parseImportText(postman(1000),{maxRequests:10000});
    await actions.importRequestsAndEnvironments(data,'local');
    assert.equal(saved[0].requests.length,1000);
    await assert.rejects(actions.importRequestsAndEnvironments(data,'workspace'),/maximum 200/);
  }finally{if(old===undefined)delete globalThis.window;else globalThis.window=old;}
});
