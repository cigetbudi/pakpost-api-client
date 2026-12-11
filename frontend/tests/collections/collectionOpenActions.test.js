import test from 'node:test';
import assert from 'node:assert/strict';
import {createCollectionActions} from '../../src/features/collections/controllers/createCollectionActions.js';
import {createCollectionOpenActions} from '../../src/features/collections/controllers/createCollectionOpenActions.js';

test('opening a previously bound request focuses its tab instead of duplicating it',()=>{
  const focused=[];const added=[];
  const actions=createCollectionOpenActions({
    openTabs:[{id:'t1',name:'Original'}],
    findBoundTab:()=>({id:'t1'}), selectTab:id=>focused.push(id),
    addTab:(...args)=>added.push(args),
  });
  actions.openBoundRequest({id:'req'}, {scope:'local',requestId:'req'});
  assert.deepEqual(focused,['t1']);
  assert.deepEqual(added,[]);
});

test('workspace example opens a dedicated read-only tab without touching endpoint drafts',()=>{
  const opened=[];
  const actions=createCollectionActions({selectedWs:'workspace-1',openExampleTab:target=>opened.push(target),
    exampleToResult:()=>({statusCode:201,body:'Created'}),
    addTab:()=>assert.fail('must not open endpoint'),setResult:()=>assert.fail('must not replace endpoint response')});
  actions.openWorkspaceExample({id:'request-1',name:'Create',revision:4},'collection-1',{id:'example-1',name:'Created'});
  assert.equal(opened.length,1);
  assert.equal(opened[0].kind,'example');
  assert.equal(opened[0].workspaceId,'workspace-1');
  assert.equal(opened[0].requestId,'request-1');
  assert.equal(opened[0].result.statusCode,201);
});
