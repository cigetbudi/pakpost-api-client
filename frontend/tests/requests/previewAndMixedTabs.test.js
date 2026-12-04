import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizationHeaderPreview} from '../../src/features/requests/services/authorizationHeaderPreview.js';
import {reusablePreview,keepPreview} from '../../src/features/requests/services/previewTabs.js';
import {freshRequest,requestFingerprint,needsCloseConfirmation} from '../../src/features/requests/services/draftLifecycle.js';
import {createRequestTabNavigationActions} from '../../src/features/requests/controllers/createRequestTabNavigationActions.js';
import {createRequestTabManagementActions} from '../../src/features/requests/controllers/createRequestTabManagementActions.js';
import {planMixedTabClose} from '../../src/features/collections/services/mixedTabClose.js';
import {planTabClose} from '../../src/features/requests/services/tabActions.js';
const source=id=>({scope:'local',collectionId:'c',requestId:id});
const make=(id,name='Request',extra={})=>({id,name,savedName:name,source:source(id),preview:true,savedFingerprint:requestFingerprint(freshRequest(name),name),...extra});
test('auth preview masks variable references and literals, preserves empty credentials, excludes query keys',()=>{
 assert.deepEqual(authorizationHeaderPreview({authType:'bearer',bearerToken:'{{TOKEN}}'}),{key:'Authorization',value:'Bearer ***',scheme:'Bearer'});
 assert.equal(authorizationHeaderPreview({authType:'bearer',bearerToken:'raw-secret'}).value,'Bearer ***');
 assert.equal(authorizationHeaderPreview({authType:'bearer',bearerToken:''}).value,'');
 assert.equal(authorizationHeaderPreview({authType:'basic',basicUsername:'raw',basicPassword:'pass'}).value,'Basic ***');
 assert.equal(authorizationHeaderPreview({authType:'apiKey',apiKeyName:'X-Custom',apiKeyValue:'{{KEY}}'}).value,'***');
 assert.equal(authorizationHeaderPreview({authType:'apiKey',apiKeyIn:'query',apiKeyName:'key'}),null);
 assert.equal(authorizationHeaderPreview({authType:'none'}),null);
});
test('preview can be recycled only while untouched, clean and idle',()=>{
 const draft=freshRequest(),t=make('t1');
 assert.equal(reusablePreview([t],'t1',draft),t);
 for(const extra of [{pinned:true},{preview:false},{source:null},{source:{...source('1'),pending:true}},{name:'Renamed'}])assert.equal(reusablePreview([{...t,...extra}],'t1',draft),null);
 assert.equal(reusablePreview([t],'t1',{...draft,body:'edit'}),null);
 assert.equal(reusablePreview([t],'t1',{...draft,result:{statusCode:200}}),null);
 assert.equal(reusablePreview([t],'t1',draft,{busy:true}),null);
 assert.equal(reusablePreview([t],'t1',draft,{conflict:true}),null);
 const kept=keepPreview([t],'t1');assert.equal(kept[0].preview,false);assert.equal(t.preview,true);assert.equal(keepPreview(kept,'t1'),kept);
});
test('navigation replaces untouched preview with a new identity and preserves visual position, then retains interacted tabs',()=>{
 const draft=freshRequest('A');let tabs=[make('t1','A')];const ref={current:tabs},active={current:'t1'},drafts={current:{t1:draft}},orderRef={current:['collection:c','t1']};let live=draft;
 const actions=createRequestTabNavigationActions({openTabs:tabs,openTabsRef:ref,activeTabRef:active,draftsRef:drafts,tabSequence:{current:1},collectionWorkbench:{orderRef},freshRequest,requestFingerprint,EMPTY_HEADER:{key:'',value:''},originalRequestNameRef:{current:''},cancelledRequestNameRef:{current:false},snapshotRef:{current:()=>live},setOpenTabs:fn=>{tabs=fn(tabs);ref.current=tabs;},setActiveTabId:()=>{},restoreDraft:v=>{live=v;},setEditingRequestName:()=>{},setPage:()=>{}});
 actions.addTab(freshRequest('B'),source('B'),{preview:true});
 assert.deepEqual(tabs.map(t=>t.name),['B']);assert.equal(drafts.current.t1,undefined);assert.deepEqual(orderRef.current,['collection:c','t2']);
 tabs=keepPreview(tabs,'t2');ref.current=tabs;
 actions.addTab(freshRequest('C'),source('C'),{preview:true});assert.deepEqual(tabs.map(t=>t.name),['B','C']);
 live={...live,body:'edited'};
 actions.addTab(freshRequest('D'),source('D'),{preview:true});assert.deepEqual(tabs.map(t=>t.name),['B','C','D']);assert.equal(drafts.current.t3.body,'edited');
});
test('mixed close right honors dragged positions, pinned tabs and busy collections',()=>{
 const requests=[{id:'a'},{id:'b',pinned:true},{id:'d'}],collections=[{id:'c'},{id:'e',busy:true}],order=['a','c','b','e','d'];
 const p=planMixedTabClose(requests,collections,order,'c','d','right');assert.deepEqual(p.requestIds,['d']);assert.deepEqual(p.collectionIds,['e']);assert.deepEqual(p.blocked,['e']);
 assert.deepEqual(planMixedTabClose(requests,collections,order,'a','c','others').removedIds,['c','e','d']);
});
test('mixed close confirmation protects dirty collection and request together',()=>{
 let tabs=[make('a','A',{preview:false}),make('b','B',{preview:false})];const drafts={current:{a:freshRequest('A'),b:{...freshRequest('B'),body:'edited'}}};let confirmation=null,closed=null;
 const collection={tabs:[{id:'collection:c',target:{name:'Settings'},dirty:true}],activeId:null,orderRef:{current:['a','collection:c','b']},closeMany:(ids,next)=>{closed={ids,next};}};
 const actions=createRequestTabManagementActions({openTabs:tabs,activeTabRef:{current:'a'},draftsRef:drafts,collectionWorkbench:collection,stashActive:()=>{},setTabMenu:()=>{},setCloseConfirmation:v=>{confirmation=v;},needsCloseConfirmation,planTabClose,setOpenTabs:v=>{tabs=v;},selectTabFromDraft:()=>{}});
 actions.performTabAction('right','a');assert.deepEqual(confirmation.unsaved,['b','collection:c']);assert.equal(confirmation.names['collection:c'],'Settings');assert.equal(closed,null);assert.equal(tabs.length,2);
 actions.performTabAction('right','a',true);assert.deepEqual(tabs.map(t=>t.id),['a']);assert.deepEqual(closed,{ids:['collection:c'],next:null});assert.equal(drafts.current.b,undefined);
});
test('closing all requests from collection menu preserves hidden empty editor fallback',()=>{
 let tabs=[make('a','A',{preview:false})];const drafts={current:{a:freshRequest('A')}};let closed=null,selected=null;
 const collection={tabs:[{id:'collection:c',target:{name:'Settings'}}],activeId:'collection:c',orderRef:{current:['a','collection:c']},closeMany:(ids,next)=>{closed={ids,next};}};
 const actions=createRequestTabManagementActions({openTabs:tabs,activeTabRef:{current:'a'},draftsRef:drafts,collectionWorkbench:collection,stashActive:()=>{},setTabMenu:()=>{},setCloseConfirmation:()=>{},needsCloseConfirmation,planTabClose,freshRequest,requestFingerprint,tabSequence:{current:1},setOpenTabs:v=>{tabs=v;},selectTabFromDraft:id=>{selected=id;}});
 actions.performTabAction('others','collection:c');assert.equal(tabs[0].implicitFallback,true);assert.equal(selected,'t2');assert.deepEqual(closed,{ids:[],next:'collection:c'});assert.equal(drafts.current.a,undefined);
});
