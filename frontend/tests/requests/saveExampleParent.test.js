import test from 'node:test';
import assert from 'node:assert/strict';
import {saveExampleBlockedReason} from '../../src/features/requests/services/responseExampleSavePolicy.js';
import {createResponseExampleSaveActions} from '../../src/features/requests/controllers/createResponseExampleSaveActions.js';

const local={scope:'local',collectionId:'c',requestId:'r'};
const cloud={scope:'workspace',workspaceId:'w',collectionId:'c',requestId:'r'};
const unsaved=[undefined,null,{scope:'local',collectionId:'c',pending:true},
  {...local,pending:true},{scope:'workspace',workspaceId:'w',collectionId:'c'},
  {...cloud,pending:true},{...cloud,workspaceId:''},{...local,requestId:''},
  {...local,collectionId:''},{...local,scope:'unknown'}];

test('saved parent policy rejects untitled and collection-bound drafts',()=>{
  for(const source of unsaved)assert.equal(saveExampleBlockedReason(source),'Save this request to a collection first.');
  assert.equal(saveExampleBlockedReason(local),'');
  assert.equal(saveExampleBlockedReason(cloud),'');
});

function fixture(initialSource,{sandbox=false}={}){
  let source=initialSource;
  const calls=[],draftsRef={current:{}};
  const result={statusCode:200,body:'{}',requestSnapshot:{method:'GET',url:'https://example.test'}};
  const actions=createResponseExampleSaveActions({
    activeSource:()=>source,activeTabRef:{current:'tab'},openTabs:[{id:'tab'}],draftsRef,
    result,exampleName:'OK',responseExamples:[],exampleDescription:'',
    setNotice:value=>calls.push(['notice',value]),setSaveExampleOpen:value=>calls.push(['dialog',value]),
    setExampleName:()=>{},setExampleDescription:()=>{},suggestExampleName:()=> 'OK',
    createResponseExample:(response,{name})=>({name,requestSnapshot:response.requestSnapshot}),
    upsertResponseExample:(examples,example)=>[...examples,example],
    doAction:async fn=>{calls.push(['action']);await fn();return true;},
    applyLocalAction:(_,action)=>{calls.push(['local',action]);return [];},
    setLocalCollections:fn=>fn([]),setResponseExamples:examples=>calls.push(['examples',examples]),
    snapshot:()=>({url:'https://example.test/edited'}),
    isReadOnlyCloudTab:()=>sandbox,canEditCloud:!sandbox,token:'test',selectedWs:'w',selectedCol:'c',
    api:async(path,method)=>{calls.push(['api',method,path]);return method==='GET'?[{id:'r',headersJson:'{}'}]:{id:'r'};},
    decodeStoredHeaders:()=>({}),encodeStoredHeaders:()=> '{}',adoptSavedRevision:()=>{},
    setWorkspaceRequestLists:fn=>fn({}),workspaceCollectionKey:(w,c)=>`${w}:${c}`,setSavedRequests:()=>{},
  });
  return {actions,calls,draftsRef,setSource:value=>{source=value;}};
}

test('both opening and submitting are blocked without a saved parent',async()=>{
  for(const source of unsaved){
    const f=fixture(source);
    f.actions.openSaveExampleDialog();
    let prevented=false;
    await f.actions.saveResponseExample({preventDefault(){prevented=true;}});
    assert.equal(prevented,true);
    assert.equal(f.calls.filter(c=>c[0]==='notice').length,2);
    assert.ok(!f.calls.some(c=>['action','local','api','examples'].includes(c[0])||(c[0]==='dialog'&&c[1]===true)));
    assert.deepEqual(f.draftsRef.current,{});
  }
});

test('saving the parent enables example saving using the existing response',async()=>{
  const f=fixture(undefined);
  f.actions.openSaveExampleDialog();
  f.setSource(local);
  f.actions.openSaveExampleDialog();
  await f.actions.saveResponseExample();
  assert.ok(f.calls.some(c=>c[0]==='dialog'&&c[1]===true));
  const action=f.calls.find(c=>c[0]==='local')[1];
  assert.equal(action.requestId,'r');
  assert.equal(action.responseExamples[0].requestSnapshot.url,'https://example.test');
  assert.equal(f.draftsRef.current.tab.responseExamples.length,1);
});

test('submission rechecks the parent if the dialog was opened while saved',async()=>{
  const f=fixture(local);
  f.actions.openSaveExampleDialog();
  f.setSource({...local,pending:true});
  await f.actions.saveResponseExample();
  assert.ok(!f.calls.some(c=>c[0]==='action'));
  assert.deepEqual(f.draftsRef.current,{});
});

test('saved cloud example persists through the existing API path',async()=>{
  const f=fixture(cloud);
  await f.actions.saveResponseExample();
  assert.deepEqual(f.calls.filter(c=>c[0]==='api').map(c=>c.slice(1)),[
    ['GET','/api/workspaces/w/collections/c/requests'],['PUT','/api/workspaces/w/collections/c/requests/r']]);
});

test('QA sandbox keeps examples in the session and never writes to cloud',async()=>{
  const f=fixture(cloud,{sandbox:true});
  await f.actions.saveResponseExample();
  assert.ok(!f.calls.some(c=>c[0]==='api'||c[0]==='local'));
  assert.equal(f.draftsRef.current.tab.responseExamples.length,1);
  assert.ok(f.calls.some(c=>c[0]==='notice'&&c[1].includes('Cloud is unchanged')));
});
