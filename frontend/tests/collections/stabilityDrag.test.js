import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorerTransfer,passedDragThreshold} from '../../src/features/collections/services/explorerPointerDrag.js';
import {startRequestDrag,readRequestDrag,endRequestDrag} from '../../src/features/collections/services/requestDrag.js';
import {startFolderDrag,readFolderDrag,endFolderDrag} from '../../src/features/collections/services/folderDrag.js';
import {startCollectionDrag,readCollectionDrag,endCollectionDrag} from '../../src/features/collections/services/collectionHierarchy.js';
import {collectLocalExpansionKeys} from '../../src/features/collections/services/collectionExpansion.js';

test('pointer drag transfer works with existing collection, folder and request handlers',()=>{
  let t=createExplorerTransfer();
  const collection={scope:'local',collectionId:'c'};
  startCollectionDrag(t,collection);assert.deepEqual(readCollectionDrag(t),collection);endCollectionDrag();
  t=createExplorerTransfer();
  const folder={collectionId:'c',folderPath:['one','two']};
  startFolderDrag(t,'application/x-test-folder',folder);assert.deepEqual(readFolderDrag(t,'application/x-test-folder'),folder);endFolderDrag();
  t=createExplorerTransfer();
  const request={collectionId:'c',requestId:'r'};
  startRequestDrag(t,'application/x-test-request',request);assert.deepEqual(readRequestDrag(t,'application/x-test-request'),request);endRequestDrag();
});
test('drag threshold prevents clicks from starting a drag',()=>{
  assert.equal(passedDragThreshold(3,4,0,0),false);
  assert.equal(passedDragThreshold(6,0,0,0),true);
});
test('nested documented folders are included in recursive expansion',()=>{
  const keys=collectLocalExpansionKeys([{id:'c',requests:[],folderDocs:{'["a","b"]':'doc'}}]);
  assert.deepEqual(keys,['collection:c','c:["a"]','c:["a","b"]']);
});
