import test from 'node:test';
import assert from 'node:assert/strict';
import {planCollectionDeletion,planCollectionMove,collectionGroupDrag} from '../../src/features/collections/services/collectionGroup.js';
import {visibleCollectionNodes} from '../../src/features/collections/services/collectionHierarchy.js';
const collections=[{id:'root',name:'Root',sortOrder:1},{id:'a',name:'A',parentCollectionId:'root',sortOrder:1},{id:'b',name:'B',parentCollectionId:'root',sortOrder:2},{id:'c',name:'C',parentCollectionId:'root',sortOrder:3},{id:'child',name:'Child',parentCollectionId:'a',sortOrder:1},{id:'other',name:'Other',sortOrder:2}];
const order=items=>visibleCollectionNodes(items).map(n=>n.collection.id);
test('collection group reorder preserves visual order and parent even if clicked in reverse',()=>{
 const next=planCollectionMove(collections,['c','a'],'b','after');
 assert.deepEqual(order(next.collections),['root','b','a','child','c','other']);
 assert.equal(next.collections.find(c=>c.id==='a').parentCollectionId,'root');
 assert.deepEqual(order(collections),['root','a','child','b','c','other']);
});
test('group nesting deduplicates descendants and rejects drop into selected subtree',()=>{
 const next=planCollectionMove(collections,['child','a','c'],'other','inside');
 assert.deepEqual(next.steps.map(s=>s.sourceId),['a','c']);
 assert.equal(next.collections.find(c=>c.id==='child').parentCollectionId,'a');
 assert.throws(()=>planCollectionMove(collections,['a','b'],'child','inside'),/selected collection/);
});
test('collection delete refuses implicit cascade and orders children first',()=>{
 assert.throws(()=>planCollectionDeletion(collections,['a']),/Select all subcollections/);
 assert.deepEqual(planCollectionDeletion(collections,['a','child','b']),['child','a','b']);
 assert.throws(()=>planCollectionDeletion(collections,['unknown']),/stale/);
});
test('collection group drag preview carries all selected ids with visual order',()=>{
 const group=collectionGroupDrag(collections,['c','a'],'c');
 assert.deepEqual(group.collectionIds,['a','c']);assert.deepEqual(group.preview.rows.map(r=>r.label),['A','C']);
 assert.deepEqual(collectionGroupDrag(collections,['a','c'],'b').collectionIds,['b']);
});
