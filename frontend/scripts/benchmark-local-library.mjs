// Synthetic CPU benchmark, not browser FPS or native SQLite IPC timing.
import {performance} from 'node:perf_hooks';
import {makeCollectionTree,validateLibrary} from '../src/features/collections/services/localCollections.js';
import {flattenLocalRows} from '../src/features/collections/services/flatLocalTree.js';
import {applyLocalBulk} from '../src/features/collections/services/localBulkSelection.js';
import {applyLocalAction} from '../src/features/collections/services/localCollectionActions.js';
import {requestWindowSegments} from '../src/features/collections/services/explorerRequestWindow.js';
const validate=collections=>validateLibrary(collections,{maxRequests:10000});
for(const count of [1000,5000,10000]){
  const requests=Array.from({length:count},(_,i)=>({id:`r${i}`,name:`Request ${i}`,method:'GET',url:`https://example.test/${i}`,folderPath:[`Folder ${i}`],responseExamples:[]}));
  const expanded=Object.fromEntries(requests.map(r=>[`c:${JSON.stringify(r.folderPath)}`,true]));
  const library=[{id:'c',name:'Synthetic',requests,variables:[],folderDocs:{}}];
  let start=performance.now();const tree=makeCollectionTree(requests);const treeMs=performance.now()-start;
  start=performance.now();const rows=flattenLocalRows(tree,'c',expanded);const flattenMs=performance.now()-start;
  start=performance.now();const removed=applyLocalBulk(library,{action:'bulkDelete',items:requests.map(r=>({type:'request',collectionId:'c',requestId:r.id}))},applyLocalAction,validate);const deleteMs=performance.now()-start;
  if(removed.collections[0].requests.length)throw Error('Bulk delete benchmark failed');
  const mounted=requestWindowSegments(rows.length,rows.length*14,840,28,[0,rows.length-1]).reduce((n,[a,b])=>n+b-a,0);
  console.log(JSON.stringify({requests:count,visibleRows:rows.length,windowRows:mounted,treeMs:+treeMs.toFixed(2),flattenMs:+flattenMs.toFixed(2),bulkDeleteMs:+deleteMs.toFixed(2)}));
}
