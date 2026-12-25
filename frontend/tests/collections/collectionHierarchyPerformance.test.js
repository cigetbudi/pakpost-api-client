import test from 'node:test';
import assert from 'node:assert/strict';
import { arrangeCollections, visibleCollectionNodes } from '../../src/features/collections/services/collectionHierarchy.js';

const ids = nodes => nodes.map(({collection,depth})=>[collection.id,depth]);
test('numeric and case-insensitive ordering remains stable in large sibling groups',()=>{
  const items=Array.from({length:200},(_,i)=>({id:String(i),name:`Request ${200-i}`,sortOrder:i}));
  assert.deepEqual(ids(visibleCollectionNodes(items,{sort:'name-asc'})),ids([...items].reverse().map(collection=>({collection,depth:0}))));
  assert.deepEqual(ids(visibleCollectionNodes(items,{sort:'name-desc'})),ids(items.map(collection=>({collection,depth:0}))));
  const tied=[{id:'a',name:'É'},{id:'b',name:'e'},{id:'c',name:'E'}];
  assert.deepEqual(ids(visibleCollectionNodes(tied,{sort:'name-asc'})),[['a',0],['b',0],['c',0]]);
});
test('hidden descendants are not treated as disconnected; cycles and orphans remain visible',()=>{
  const items=[{id:'root',name:'Root'},{id:'hidden',name:'Hidden',parentCollectionId:'root'},{id:'orphan',name:'Orphan',parentCollectionId:'missing'},{id:'a',name:'A',parentCollectionId:'b'},{id:'b',name:'B',parentCollectionId:'a'}];
  assert.deepEqual(ids(visibleCollectionNodes(items,{sort:'name-asc',isOpen:()=>false})),[['orphan',0],['root',0],['a',0],['b',0]]);
  assert.deepEqual(ids(visibleCollectionNodes(items,{sort:'name-asc',search:'hidden',isOpen:()=>false})),[['root',0],['hidden',1]]);
});
test('indexed subtree validation preserves descendant and depth rejection',()=>{
  const items=Array.from({length:12},(_,i)=>({id:String(i),name:`C${i}`,parentCollectionId:i?String(i-1):null}));
  items.push({id:'extra',name:'Extra'});
  assert.throws(()=>arrangeCollections(items,'0','11','inside'),/descendants/);
  assert.throws(()=>arrangeCollections(items,'extra','11','inside'),/limit/);
  const moved=arrangeCollections(items,'11','extra','inside');
  assert.equal(moved.find(x=>x.id==='11').parentCollectionId,'extra');
  assert.equal(items.find(x=>x.id==='11').parentCollectionId,'10');
});
