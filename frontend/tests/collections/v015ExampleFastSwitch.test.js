import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCloudRequestOpenActions} from '../../src/features/collections/controllers/createCloudRequestOpenActions.js';
import {createCollectionOpenActions} from '../../src/features/collections/controllers/createCollectionOpenActions.js';
import {collectionTabId,openCollectionTab} from '../../src/features/collections/services/collectionWorkbenchTabs.js';
function fixture(){
  let tabs=[],activeId=null,fetchCount=0;
  const epoch={current:0},token={current:'session'},workspace={current:'w1'},loaded=[];
  const collectionActions=createCollectionOpenActions({selectedWs:'w1',exampleToResult:x=>({...x}),openExampleTab:target=>{tabs=openCollectionTab(tabs,target);activeId=collectionTabId(target);},addTab:()=>assert.fail('endpoint must not open'),setResult:()=>assert.fail('endpoint result must not change')});
  let resolve;
  const actions=createCloudRequestOpenActions({api:()=>{fetchCount++;return new Promise(r=>{resolve=r;});},cloudOpenEpoch:epoch,currentTokenRef:token,selectedWorkspaceRef:workspace,selectedWs:'w1',selectedCol:'c1',token:'session',openTabs:[],collectionActions,tabActions:{loadSavedRequest:x=>loaded.push(x)},setNotice:()=>{},getMessage:e=>e.message});
  return {actions,token,workspace,loaded,resolve:x=>resolve(x),tabs:()=>tabs,active:()=>tabs.find(t=>t.id===activeId),fetches:()=>fetchCount};
}
const index={id:'r1',collectionId:'c1',name:'Payment',isIndex:true};
const example=(id,amount)=>({id,name:id,statusCode:200,requestSnapshot:{body:JSON.stringify({amount})}});
test('A -> B -> A opens synchronously with zero detail GET and no duplicate tabs',()=>{
  const f=fixture();f.actions.openWorkspaceExample(index,'c1',example('A',100));assert.equal(f.active().target.exampleId,'A');
  f.actions.openWorkspaceExample(index,'c1',example('B',200));assert.equal(f.active().target.exampleId,'B');
  f.actions.openWorkspaceExample(index,'c1',example('A',100));assert.equal(f.active().target.result.requestSnapshot.body,'{"amount":100}');
  assert.equal(f.tabs().length,2);assert.equal(f.fetches(),0);
});
test('updated example in refreshed index replaces old tab snapshot without GET',()=>{
  const f=fixture();f.actions.openWorkspaceExample(index,'c1',example('A',100));f.actions.openWorkspaceExample({...index,revision:2},'c1',example('A',300));
  assert.equal(f.tabs().length,1);assert.equal(f.active().target.result.requestSnapshot.body,'{"amount":300}');assert.equal(f.fetches(),0);
});
test('legacy response-only example still opens without reconstructing request',()=>{
  const f=fixture();f.actions.openWorkspaceExample(index,'c1',{id:'old',name:'Old',statusCode:200,body:'ok'});
  assert.equal(f.active().target.result.requestSnapshot,undefined);assert.equal(f.fetches(),0);
});
test('stale account, workspace and mismatched collection are rejected before activation',()=>{
  const f=fixture();f.token.current='other';f.actions.openWorkspaceExample(index,'c1',example('A',100));f.token.current='session';f.workspace.current='w2';f.actions.openWorkspaceExample(index,'c1',example('A',100));f.workspace.current='w1';f.actions.openWorkspaceExample(index,'c2',example('A',100));assert.equal(f.tabs().length,0);assert.equal(f.fetches(),0);
});
test('in-flight endpoint detail cannot replace an example clicked afterward',async()=>{
  const f=fixture();const pending=f.actions.loadSavedRequest(index);f.actions.openWorkspaceExample(index,'c1',example('A',100));f.resolve({id:'r1',body:'parent'});assert.equal(await pending,false);assert.equal(f.loaded.length,0);assert.equal(f.active().target.exampleId,'A');
});
test('example activation does not clear the current collection tab or animate the example pane',()=>{
  const hook=readFileSync(new URL('../../src/app/hooks/useWorkbenchController.jsx',import.meta.url),'utf8');
  assert.match(hook,/function openLocalExample\(\.\.\.args\) \{ cloudOpenEpoch\.current\+\+; return collectionActions\.openLocalExample/);
  assert.match(hook,/function openWorkspaceExample\(\.\.\.args\) \{\s*\/\/ Keep the current view active[^\n]*\n\s*return cloudRequestOpenActions\.openWorkspaceExample/);
  const panel=readFileSync(new URL('../../src/features/requests/components/ExampleWorkbenchPanel.jsx',import.meta.url),'utf8');assert.ok(!panel.includes('pp-fade-content'));
});
