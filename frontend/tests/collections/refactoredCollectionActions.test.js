import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollectionExampleActions } from '../../src/features/collections/controllers/createCollectionExampleActions.js';
import { createWorkspaceCollectionMenuActions } from '../../src/features/collections/controllers/createWorkspaceCollectionMenuActions.js';

test('response example synchronization preserves an unsaved parent request body',()=>{
  const draftsRef={current:{t1:{body:'my unsaved body',method:'POST'}}};
  const rendered=[];
  const actions=createCollectionExampleActions({
    activeTabRef:{current:'t1'},
    openTabs:[{id:'t1',source:{scope:'local',collectionId:'c1',requestId:'r1'}}],
    draftsRef,snapshot:()=>({body:'my unsaved body',method:'POST'}),
    setResponseExamples:examples=>rendered.push(examples),
  });
  const examples=[{id:'e1',name:'Success',statusCode:200}];
  actions.synchronizeSavedExamples('local','', 'c1','r1',examples);
  assert.equal(draftsRef.current.t1.body,'my unsaved body');
  assert.equal(draftsRef.current.t1.method,'POST');
  assert.deepEqual(draftsRef.current.t1.responseExamples,examples);
  assert.deepEqual(rendered,[examples]);
});

test('workspace context-menu new request stays scoped to its collection',async()=>{
  let closed,created;
  const actions=createWorkspaceCollectionMenuActions({
    selectedWs:'w1',setWorkspaceMenu:value=>{closed=value},
    createCollectionDraft:(scope,col)=>{created=[scope,col]},
  });
  await actions.handleWorkspaceMenu('newRequest',{collectionId:'c2'});
  assert.equal(closed,null);
  assert.deepEqual(created,['workspace','c2']);
});

test('workspace draft restores stored request metadata without mutating it',()=>{
  const headers=[{key:'X-Test',value:'some-value'}];
  const meta={headers,params:[],documentation:'example',responseExamples:[],auth:{authType:'none'}};
  const actions=createWorkspaceCollectionMenuActions({
    EMPTY_HEADER:{key:'',value:'',enabled:true},blankDraft:()=>({method:'GET'}),
    decodeStoredHeaders:()=>meta,
  });
  const draft=actions.workspaceDraft({id:'r1',name:'test',headersJson:'{}',formFieldsJson:'[]',contentType:'application/json'});
  assert.equal(draft.id,'r1');
  assert.equal(draft.documentation,'example');
  assert.equal(draft.rows.length,2);
  assert.deepEqual(headers,[{key:'X-Test',value:'some-value'}]);
});

test('Cloud context history opens the clicked request even when an unrelated tab is active',async()=>{
 const calls=[],activeTabRef={current:'untitled'},openTabsRef={current:[]},currentTokenRef={current:'auth'},selectedWorkspaceRef={current:'w1'};
 const source={scope:'workspace',workspaceId:'w1',collectionId:'c2',requestId:'r2'};
 const actions=createWorkspaceCollectionMenuActions({selectedWs:'w1',token:'auth',activeTabRef,openTabsRef,currentTokenRef,selectedWorkspaceRef,setWorkspaceMenu:()=>{},loadSavedRequest:async item=>{calls.push(item);activeTabRef.current='clicked';return true;},openRequestHistory:async(...args)=>calls.push(args)});
 await actions.handleWorkspaceMenu('versionHistory',{collectionId:'c2',requestId:'r2'});
 assert.deepEqual(calls,[{id:'r2',collectionId:'c2',isIndex:true},['clicked',source]]);
 calls.length=0;openTabsRef.current=[{id:'existing',source}];await actions.handleWorkspaceMenu('versionHistory',{collectionId:'c2',requestId:'r2'});
 assert.deepEqual(calls,[['existing',source]]);
});
test('Cloud context history does not open an unrelated tab after workspace switch or failed hydration',async()=>{
 for(const opened of [true,false]){
  const workspace={current:'w1'};let history=0;
  const actions=createWorkspaceCollectionMenuActions({selectedWs:'w1',token:'auth',activeTabRef:{current:'untitled'},openTabsRef:{current:[]},currentTokenRef:{current:'auth'},selectedWorkspaceRef:workspace,setWorkspaceMenu:()=>{},loadSavedRequest:async()=>{if(opened)workspace.current='w2';return opened;},openRequestHistory:()=>history++});
  await actions.handleWorkspaceMenu('versionHistory',{collectionId:'c2',requestId:'r2'});assert.equal(history,0);
 }
});
