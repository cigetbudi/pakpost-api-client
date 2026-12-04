import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCollectionTree,validateLibrary,MAX_DESKTOP_LOCAL_REQUESTS,safeLocalCollectionsSnapshot} from '../../src/features/collections/services/localCollections.js';
import {applyLocalAction} from '../../src/features/collections/services/localCollectionActions.js';
import {flattenLocalRows} from '../../src/features/collections/services/flatLocalTree.js';
import {flattenCloudRows} from '../../src/features/collections/services/flatCloudTree.js';
import {makeCloudFolderTree} from '../../src/features/collections/services/cloudFolderTree.js';
import {planCloudBulkMove} from '../../src/features/collections/services/cloudBulkMove.js';
import {collectLocalVisibleKeys,localTargetKey,applyLocalBulk} from '../../src/features/collections/services/localBulkSelection.js';
import {requestWindowSegments} from '../../src/features/collections/services/explorerRequestWindow.js';
import {createLatestSnapshotWriter} from '../../src/features/collections/services/latestSnapshotWriter.js';
import {createCollectionMoveActions} from '../../src/features/collections/controllers/createCollectionMoveActions.js';

const library=count=>[{id:'a',name:'A',variables:[],folderDocs:{},requests:Array.from({length:count},(_,i)=>({id:`r${i}`,name:`Request ${i}`,folderPath:[`F${i}`],method:'GET',url:'https://example.test/',responseExamples:[]}))},{id:'b',name:'B',variables:[],folderDocs:{},requests:[]}];
const desktopValidate=rows=>validateLibrary(rows,{maxRequests:MAX_DESKTOP_LOCAL_REQUESTS});

test('desktop supports 10000 requests while browser limit remains 500',()=>{
  const data=library(10000);
  assert.equal(desktopValidate(data),data);
  assert.throws(()=>validateLibrary(data),/Maximum 500/);
  assert.throws(()=>desktopValidate(library(10001)),/Maximum 10000/);
});
test('10000 folders and requests flatten in order; window only mounts viewport and pins',()=>{
  const data=library(10000)[0];
  const expanded=Object.fromEntries(data.requests.map(r=>[`a:${JSON.stringify(r.folderPath)}`,true]));
  const tree=makeCollectionTree(data.requests);
  const rows=flattenLocalRows(tree,'a',expanded);
  assert.equal(rows.length,20000);
  assert.equal(rows[0].kind,'folder');assert.equal(rows.at(-1).id,'r9999');
  const keys=collectLocalVisibleKeys(tree,'a',expanded);
  assert.equal(keys.length,rows.length);
  assert.equal(keys.at(-1),localTargetKey({type:'request',collectionId:'a',requestId:'r9999'}));
  const segments=requestWindowSegments(rows.length,280000,840,28,[0,19999]);
  assert.ok(segments.reduce((n,[a,b])=>n+b-a,0)<=50);
});
test('flat Local layout keeps expanded examples and pending draft in distinct rows',()=>{
  const data=library(1)[0];
  data.requests[0].responseExamples=[{id:'r0',name:'OK',statusCode:200}];
  const rows=flattenLocalRows(makeCollectionTree(data.requests),'a',{'a:["F0"]':true,'examples:a:r0':true},'',[
    {id:'r0',name:'Draft',source:{collectionId:'a',folderPath:['F0']}}
  ]);
  assert.deepEqual(rows.map(r=>r.kind),['folder','draft','request','example']);
  assert.equal(new Set(rows.map(r=>r.windowKey)).size,4);
  assert.deepEqual(rows.map(r=>r.depth),[0,1,1,1]);
  assert.equal(flattenLocalRows(makeCollectionTree(data.requests),'a',{}).length,1);
});
test('bulk move and delete handle 10000 selected requests without mutating input',()=>{
  const data=library(10000);
  const items=data[0].requests.map(r=>({type:'request',collectionId:'a',requestId:r.id}));
  const moved=applyLocalBulk(data,{action:'bulkMove',items,targetCollectionId:'b'},applyLocalAction,desktopValidate).collections;
  assert.equal(moved[0].requests.length,0);assert.equal(moved[1].requests.length,10000);
  assert.equal(moved[1].requests.at(-1).id,'r9999');assert.equal(data[0].requests.length,10000);
  const removed=applyLocalBulk(data,{action:'bulkDelete',items},applyLocalAction,desktopValidate).collections;
  assert.equal(removed[0].requests.length,0);assert.equal(removed[1],data[1]);
});
test('unrelated collection identity survives Local edit; redacted snapshot stays safe',()=>{
  const data=library(2);data[0].requests[0].rows=[{key:'Authorization',value:'Bearer synthetic'}];
  const updated=applyLocalAction(data,{type:'renameRequest',collectionId:'a',requestId:'r0',name:'Renamed'});
  assert.equal(updated[1],data[1]);assert.equal(updated[0].requests[0].name,'Renamed');
  assert.equal(data[0].requests[0].name,'Request 0');
  assert.equal(safeLocalCollectionsSnapshot(updated).collections[0].requests[0].rows[0].value,'{{REDACTED}}');
});
test('flat Cloud loaded index preserves folder ordering, closed branches and request sorting',()=>{
  const tree=makeCloudFolderTree([{id:'a',name:'A'},{id:'b',name:'B',parentFolderId:'a'}],[{id:'x',name:'Z',folderId:'a'},{id:'y',name:'A',folderId:'a'},{id:'z',name:'Root'}]);
  assert.deepEqual(flattenCloudRows(tree,0).map(r=>r.id),['folder:a','request:z']);
  assert.deepEqual(flattenCloudRows(tree,0,{expanded:{a:true},sortByName:true}).map(r=>r.id),['folder:a','folder:b','request:y','request:x','request:z']);
});
test('Cloud folder move deduplicates descendants and refuses missing or cyclic targets',()=>{
  const folders=[{id:'a',version:3},{id:'b',parentFolderId:'a',version:4},{id:'c',version:5}];
  const requests=[{id:'r',folderId:'b'},{id:'s'}];
  const plan=planCloudBulkMove(['folder:a','folder:b','request:r','request:s'],folders,requests);
  assert.deepEqual(plan,{folders:[{id:'a',version:3,parentFolderId:null,subtreeIds:['a','b']}],requestIds:['s']});
  assert.throws(()=>planCloudBulkMove(['folder:missing'],folders,requests),/missing/);
  assert.throws(()=>planCloudBulkMove(['folder:a'],[{id:'a',parentFolderId:'a'}],[]),/ancestry/);
});
test('Cloud mixed move uses server folder version and updates saved and pending tabs, stops on first failure',async()=>{
  const oldWindow=globalThis.window,oldEvent=globalThis.CustomEvent;
  globalThis.window={dispatchEvent(){}};globalThis.CustomEvent=class{};
  try{
    let tabs=[{id:'saved',source:{scope:'workspace',workspaceId:'w',collectionId:'a',requestId:'nested',revision:1}},{id:'draft',source:{scope:'workspace',workspaceId:'w',collectionId:'a',folderId:'child',pending:true}}];
    const calls=[],notices=[];
    const actions=createCollectionMoveActions({api:async(path,method,body)=>{calls.push({path,method,body});if(path.includes('/folders/'))return {movedRequests:[{id:'nested',revision:2}]};throw Error('Conflict');},collections:[{id:'a'},{id:'b'}],selectedWs:'w',token:'t',canEditCloud:true,currentTokenRef:{current:'t'},selectedWorkspaceRef:{current:'w'},setOpenTabs:fn=>{tabs=fn(tabs);},setWorkspaceRequestLists:()=>{},refreshCloudCollection:async()=>{},setNotice:n=>notices.push(n),getMessage:e=>e.message});
    const result=await actions.moveWorkspaceRequests({workspaceId:'w',collectionId:'a',targetCollectionId:'b',selectedFolders:[{id:'f',version:3,subtreeIds:['f','child']}],requestIds:['fail','not-sent']});
    assert.equal(calls.length,2);assert.equal(calls[0].body.version,3);
    assert.deepEqual(result,{moved:1,total:3,complete:false});
    assert.equal(tabs[0].source.revision,2);assert.equal(tabs[0].source.collectionId,'b');assert.equal(tabs[1].source.collectionId,'b');
    assert.match(notices.at(-1),/Moved 1 of 3/);
  }finally{globalThis.window=oldWindow;globalThis.CustomEvent=oldEvent;}
});
test('SQLite write queue drops superseded snapshots, keeps ordering and recovers after rejection',async()=>{
  let release;const wait=new Promise(resolve=>{release=resolve;});const writes=[],errors=[];
  const writer=createLatestSnapshotWriter(async snapshot=>{writes.push(snapshot);if(snapshot===1){await wait;throw Error('disk');}},e=>errors.push(e.message));
  const first=writer.enqueue(1);await Promise.resolve();
  writer.enqueue(2);writer.enqueue(3);release();await first;
  assert.deepEqual(writes,[1,3]);assert.deepEqual(errors,['disk']);
  await writer.enqueue(4);assert.deepEqual(writes,[1,3,4]);
});
