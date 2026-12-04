import test from 'node:test';
import assert from 'node:assert/strict';
import {reorderRequestGroup,cloudRequestDragDetails,readGroupDragPreview} from '../../src/features/collections/services/groupDrag.js';
import {applyLocalBulk,localGroupDragDetails,canReorderLocalDrag} from '../../src/features/collections/services/localBulkSelection.js';
import {applyLocalAction} from '../../src/features/collections/services/localCollectionActions.js';
import {validateLibrary} from '../../src/features/collections/services/localCollections.js';
import {createExplorerTransfer} from '../../src/features/collections/services/explorerPointerDrag.js';
import {startRequestDrag,endRequestDrag} from '../../src/features/collections/services/requestDrag.js';
import {createCollectionMoveActions} from '../../src/features/collections/controllers/createCollectionMoveActions.js';
const rows=()=>['a','b','c','d','e','f'].map((id,i)=>({id,name:`Request ${id}`,method:'GET',folderPath:i===5?['Other']:['F'],responseExamples:[]}));
const fixture=()=>[{id:'collection',name:'Test',requests:rows(),folderDocs:{'["F"]':'','["Other"]':''},variables:[]}];
const item=requestId=>({type:'request',collectionId:'collection',requestId});
const apply=(library,items,target,placement)=>applyLocalBulk(library,{action:'bulkMove',items,targetCollectionId:'collection',targetFolderPath:['F'],beforeRequestId:target,placement},applyLocalAction,validateLibrary);
test('reorder selected requests as one block in stored order even if clicked in reverse',()=>{
  const library=fixture();
  assert.deepEqual(apply(library,[item('d'),item('b')],'e','after').collections[0].requests.map(r=>r.id),['a','c','e','b','d','f']);
  assert.deepEqual(apply(library,[item('d'),item('b')],'a','before').collections[0].requests.map(r=>r.id),['b','d','a','c','e','f']);
  assert.deepEqual(library[0].requests.map(r=>r.id),['a','b','c','d','e','f']);
});
test('reject selected anchor, stale IDs, mixed folders and mixed item types before mutation',()=>{
  const library=fixture(),before=JSON.stringify(library);
  for(const [items,target] of [[[item('a'),item('b')],'b'],[[item('b'),item('f')],'c'],[[item('b'),item('missing')],'c'],[[{type:'folder',collectionId:'collection',folderPath:['Other']},item('b')],'c']])assert.throws(()=>apply(library,items,target,'before'));
  assert.equal(JSON.stringify(library),before);
});
test('Local drag payload freezes selection and rejects invalid reorder hover',()=>{
  const details=localGroupDragDetails(fixture(),[item('d'),item('b')]);
  assert.equal(details.preview.count,2);
  assert.deepEqual(details.preview.rows.map(r=>r.label),['Request d','Request b']);
  assert.equal(canReorderLocalDrag(details,'collection',['F'],'a'),true);
  assert.equal(canReorderLocalDrag(details,'collection',['F'],'d'),false);
  assert.equal(canReorderLocalDrag(details,'collection',['Other'],'f'),false);
});
test('preview includes virtual items and bounds rendering to four rows',()=>{
  const details=localGroupDragDetails(fixture(),['a','b','c','d','e'].map(item));
  const transfer=createExplorerTransfer();
  startRequestDrag(transfer,'application/x-pakpost-local-request',{...details,collectionId:'collection',requestId:'a'});
  assert.equal(readGroupDragPreview(transfer).count,5);
  assert.equal(readGroupDragPreview(transfer).rows.length,4);
  endRequestDrag();
});
test('Cloud loaded records detect mixed folders and missing selection',()=>{
  const records=new Map([['a',{id:'a',name:'Offscreen A',folderId:'f'}],['b',{id:'b',name:'B',folderId:'f'}],['c',{id:'c',name:'C',folderId:'g'}]]);
  assert.equal(cloudRequestDragDetails(['a','b'],records).sameFolder,true);
  assert.equal(cloudRequestDragDetails(['a','c'],records).sameFolder,false);
  assert.equal(cloudRequestDragDetails(['a','b'],records).preview.rows[0].label,'Offscreen A');
  assert.throws(()=>cloudRequestDragDetails(['a','missing'],records));
});
test('pure group reorder preserves original row identities',()=>{
  const source=rows();const next=reorderRequestGroup(source,['d','b'],'a','before');
  assert.equal(next[0],source[1]);assert.equal(next[1],source[3]);
});
test('Cloud bulk reorder uses one request and never falls back to a single move',async()=>{
  const events=[],calls=[],notices=[];
  const originalWindow=globalThis.window,originalEvent=globalThis.CustomEvent;
  globalThis.window={dispatchEvent:event=>events.push(event)};
  globalThis.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options.detail;}};
  try{
    let fail=false;
    const deps={selectedWs:'ws',token:'auth',canEditCloud:true,currentTokenRef:{current:'auth'},selectedWorkspaceRef:{current:'ws'},
      api:async(...args)=>{calls.push(args);if(fail)throw Error('Unsupported route');},getMessage:e=>e.message,
      setWorkspaceSorted:()=>{},setWorkspaceRequestLists:()=>{},refreshCloudCollection:async()=>{},setNotice:notice=>notices.push(notice)};
    const actions=createCollectionMoveActions(deps);
    await actions.reorderWorkspaceRequest('c',['b','a'],'d','after','f');
    assert.equal(calls.length,1);
    assert.deepEqual(calls[0],['/api/workspaces/ws/collections/c/requests/reorder-items','PATCH',{requestIds:['b','a'],targetRequestId:'d',placement:'after'},'auth']);
    assert.equal(events[0].type,'pakpost:cloud-request-order-saved');
    fail=true;await actions.reorderWorkspaceRequest('c',['b','a'],'d','after','f');
    assert.equal(calls.length,2);assert.equal(notices.at(-1),'Unsupported route');
  }finally{if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;if(originalEvent===undefined)delete globalThis.CustomEvent;else globalThis.CustomEvent=originalEvent;}
});
