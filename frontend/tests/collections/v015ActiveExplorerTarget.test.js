import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activeExplorerTarget} from '../../src/features/collections/services/activeExplorerTarget.js';
const target=(tab,settings=null,scope='local',workspace='w1')=>activeExplorerTarget(tab,settings,scope,workspace);
const local={id:'tab-a',source:{scope:'local',collectionId:'a',requestId:'r1'}};
const cloud={id:'tab-b',source:{scope:'workspace',workspaceId:'w1',collectionId:'b',requestId:'r1'}};
const empty={collectionId:null,requestId:null,pendingTabId:null};
test('bound Local request follows active tab; new and detached tabs have no marker',()=>{
  assert.deepEqual(target(local),{collectionId:'a',requestId:'r1',pendingTabId:null});
  assert.deepEqual(target({id:'new'}),empty);assert.deepEqual(target(null),empty);
  assert.deepEqual(target({id:'deleted',source:null}),empty);
  assert.deepEqual(target({id:'partial',source:{scope:'local',collectionId:'a'}}),empty);
});
test('Cloud identity is scoped to workspace and collection, not shared request ID',()=>{
  assert.deepEqual(target(cloud,null,'workspace'),{collectionId:'b',requestId:'r1',pendingTabId:null});
  assert.deepEqual(target(cloud,null,'workspace','w2'),empty);assert.deepEqual(target(cloud),empty);
  assert.deepEqual(target(local,null,'workspace'),empty);
});
test('pending and settings tabs never highlight an unrelated saved endpoint',()=>{
  assert.deepEqual(target({id:'draft',source:{scope:'local',collectionId:'a',pending:true}}),{collectionId:'a',requestId:null,pendingTabId:'draft'});
  assert.deepEqual(target(local,{scope:'local',collectionId:'b'}),{collectionId:'b',requestId:null,pendingTabId:null});
  assert.deepEqual(target(local,{scope:'workspace',workspaceId:'w2',collectionId:'b'},'workspace','w1'),empty);
});
test('active markers are exempt from stationary-hover dismissal and separate from selection',()=>{
  const css=readFileSync(new URL('../../src/styles/features/explorer-keyboard.css',import.meta.url),'utf8');
  assert.match(css,/aria-current="page"[^]*background: var\(--selected/);
  assert.match(css,/data-pp-explorer-dismissed[^]*:not\(\[aria-current="page"\]\):not\(\[data-pp-active-collection="true"\]\)/);
  const read=name=>readFileSync(new URL('../../src/features/collections/components/'+name+'.jsx',import.meta.url),'utf8');
  assert.match(read('LocalCollectionsTree'),/'aria-current':current\?'page':undefined/);
  assert.match(read('WorkbenchExplorer'),/activeCloudTabForCollection\(openTabs,activeRequestTabId/);
});
