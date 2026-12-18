import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionVariableKey,readCollectionVariables,writeCollectionVariables,resetCollectionVariables,validateCollectionVariableRows,rebaseCollectionValues} from '../../src/features/collections/services/collectionVariableSession.js';
import {createCollectionVariableActions} from '../../src/features/collections/controllers/collectionVariableActions.js';

const previous={unchanged:'old',updated:'old',overridden:'old',removed:'old',unset:'old'};
const next={unchanged:'old',updated:'new',overridden:'new',unset:'new',secret_key:'synthetic'};
const session={unchanged:'old',updated:'old',overridden:'manual',removed:'old',token:'temporary'};
test('saved defaults sync new and updated keys, preserve overrides, unsets and runtime tokens',()=>{
  assert.deepEqual(rebaseCollectionValues(previous,next,session),{unchanged:'old',updated:'new',overridden:'manual',secret_key:'synthetic',token:'temporary'});
  assert.deepEqual(rebaseCollectionValues({x:'old'},{x:'new'},{x:''}),{x:''});
  assert.deepEqual(rebaseCollectionValues({},{secret_key:'new'},{}),{secret_key:'new'});
});
for(const scope of ['local','workspace'])test(`${scope}: saving defaults updates existing session immediately without Apply session`,async()=>{
  const target={scope,workspaceId:'ws',collectionId:'col'};
  const me={id:'alice'}, key=collectionVariableKey(target,'',me.id);
  const store=new Map([[key,{old:'default',token:'runtime'}]]);
  const original={version:1,variables:[{key:'old',value:'default'}]};
  let published,refreshes=0,local=[{id:'col',...original}];
  const actions=createCollectionVariableActions({
    api:async(path,method,body)=>{assert.equal(method,'PUT');return {...body,version:2};},canWorkspace:()=>true,
    collectionVariableKey,collectionVariablesData:original,collectionVariablesTarget:target,me,token:'dummy',
    sessionCollectionVariables:{current:store},savedCollectionVariablesCache:{current:new Map()},
    validateCollectionVariableRows,writeCollectionVariables,resetCollectionVariables,
    setCollectionVariablesBusy:()=>{},setCollectionVariablesData:v=>{published=v;},
    setLocalCollections:fn=>{local=fn(local);},refreshSessionEnvironment:()=>{refreshes++;},
  });
  await actions.saveCollectionVariableDefaults([{key:'old',value:'changed'},{key:'secret_key',value:'synthetic',isSecret:true}],{preScript:'',postScript:''});
  assert.deepEqual(readCollectionVariables(store,key),{old:'changed',secret_key:'synthetic',token:'runtime'});
  assert.equal(published.variables.length,2);assert.equal(refreshes,1);
});
