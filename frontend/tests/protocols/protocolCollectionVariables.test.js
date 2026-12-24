import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newDraft,validateLibrary,upsertTemplate,decodeLibrary,writeLibrary} from '../../src/features/protocols/library.js';
import {editProtocolTree,asRestTree,fromRestTree,mergeProtocolLibraries} from '../../src/features/protocols/collectionAdapter.js';
import {safeCollectionVariables,exportProtocolVariables,resolveProtocolVariables,protocolVariableContext,editProtocolCollectionSession,protocolRequestError} from '../../src/features/protocols/collectionVariables.js';
import {graphqlCommand} from '../../src/features/protocols/transport.js';
import {protocolSettings} from '../../src/features/protocols/requestSettings.js';
import {runProtocolPre,runProtocolPost} from '../../src/features/protocols/protocolScript.js';
const make=p=>{const doc=upsertTemplate({version:1,protocol:p,requests:[],collections:[]},{...newDraft(p),collection:'Demo'},'req');return validateLibrary(p,{...doc,version:4,collections:doc.collections.map(c=>({...c,variables:[{key:'base_url',value:'https://example.test',isSecret:false},{key:'api_token',value:'private-session-value',isSecret:true}]}))});};
test('Cloud collection variables roundtrip, with protected defaults excluded from Local and default export',()=>{
 for(const protocol of ['graphql','websocket','grpc','sse']){
   const doc=make(protocol);assert.equal(doc.collections[0].variables[0].value,'https://example.test');assert.equal(doc.collections[0].variables[1].value,'private-session-value');
   assert.deepEqual(decodeLibrary(protocol,JSON.stringify(doc)),doc);assert.deepEqual(fromRestTree(protocol,asRestTree(doc)),doc);
   assert.throws(()=>writeLibrary({setItem:()=>assert.fail('must not persist a secret locally')},protocol,'guest',doc.requests,doc.collections),/encrypted Cloud Storage/);
   const excluded=exportProtocolVariables(doc);assert.ok(!JSON.stringify(excluded).includes('private-session-value'));assert.equal(excluded.collections[0].variables[1].isSecret,true);
   assert.equal(exportProtocolVariables(doc,true).collections[0].variables[1].value,'private-session-value');assert.equal(exportProtocolVariables(doc,true).version,5);
   const storage={setItem:(_,v)=>assert.deepEqual(JSON.parse(v),excluded)};writeLibrary(storage,protocol,'guest',excluded.requests,excluded.collections);
 }
});
test('collection defaults survive rename, request save, and import with fresh identities',()=>{const doc=make('graphql'),id=doc.collections[0].id;const renamed=editProtocolTree(doc,{action:'renameCollection',collectionId:id,name:'Renamed'},()=> 'new');assert.deepEqual(renamed.collections[0].variables,doc.collections[0].variables);const saved=upsertTemplate(renamed,{...renamed.requests[0],name:'New name'},'req');assert.equal(saved.version,4);assert.deepEqual(saved.collections[0].variables,doc.collections[0].variables);let n=0;const merged=mergeProtocolLibraries(doc,saved,()=>`new-${++n}`);assert.equal(merged.collections.length,2);assert.deepEqual(merged.collections[1].variables,doc.collections[0].variables);});
test('collection and environment scopes resolve independently; environment wins',()=>{const vars=resolveProtocolVariables({base_url:'https://example.test',id:'1',token:'collection'},{id:'2',token:'env'});const d={...newDraft('graphql'),url:'{{base_url}}/graphql',query:'query { ping }',variables:'{"id":"{{id}}"}',token:'{{token}}'};const command=graphqlCommand(d,vars);assert.equal(command.url,'https://example.test/graphql');assert.equal(command.headers.Authorization,'Bearer env');assert.equal(JSON.parse(command.body).variables.id,'2');assert.throws(()=>safeCollectionVariables([{key:'a',value:'x'},{key:'A',value:'y'}]));});
test('script adapter keeps pm.collectionVariables separate from pm.environment',async()=>{const d={...newDraft('graphql'),url:'https://example.test/graphql'};d.settings=JSON.stringify({...protocolSettings(d),preScript:'pre',postScript:'post'});const col={id:'collection'},env={id:'environment'};const run=async(code,phase,variables,request,response,local,collection)=>{assert.deepEqual(variables,env);assert.deepEqual(collection,col);return {environmentVariables:env,collectionVariables:col};};const pre=await runProtocolPre(d,env,undefined,run,col);await runProtocolPost(d,env,graphqlCommand(d,env),{statusCode:200},pre,undefined,run,col);});
test('protocol and REST share tab actions, workspace picker and pane state classes',()=>{const read=f=>readFileSync(new URL('../../src/'+f,import.meta.url),'utf8');const protocol=read('features/protocols/ProtocolWorkbench.jsx');assert.match(protocol,/pp-panes pp-\$\{effectiveSplit\} pp-response-\$\{responseMode\}/);assert.match(protocol,/CollectionVariablesEditor/);assert.match(protocol,/Operation variables/);assert.match(read('features/protocols/ProtocolTabs.jsx'),/WorkbenchTabActions/);assert.match(read('features/requests/components/RequestTabs.jsx'),/WorkbenchTabActions/);assert.match(read('features/protocols/ProtocolExplorer.jsx'),/WorkspacePicker/);assert.match(read('features/collections/components/WorkbenchExplorer.jsx'),/WorkspacePicker/);});

test('shared variable context updates on collection moves and masks restricted environment overrides',()=>{
 const source={name:'Source',variables:[{key:'base_url'},{key:'secret_token',isSecret:true},{key:'empty'}]};
 const destination={name:'Destination',variables:[]};
 const values={base_url:'https://example.test',secret_token:'private',empty:''};
 const context=protocolVariableContext(source,values,null,{});
 assert.equal(context.variables.base_url,values.base_url);
 assert.equal(context.variables.empty,'');
 assert.equal(context.definitions.find(r=>r.key==='secret_token').isSecret,true);
 const restricted=protocolVariableContext(source,values,{name:'Restricted',variables:[{key:'base_url',isRedacted:true}]},{});
 assert.equal(Object.hasOwn(restricted.variables,'base_url'),false);
 assert.equal(restricted.definitions.find(r=>r.key==='base_url').isRedacted,true);
 const moved=protocolVariableContext(destination,{},null,{});
 assert.equal(Object.hasOwn(moved.variables,'base_url'),false);
 assert.throws(()=>graphqlCommand({...newDraft('graphql'),url:'{{base_url}}/graphql'},moved.variables),/Missing variable: base_url/);
});
test('protocol errors identify missing variable names without exposing payload or credentials',()=>{
 assert.match(protocolRequestError(Error('Missing variable: base_url')),/Unresolved variable: base_url/);
 assert.match(protocolRequestError(Error('Invalid URL')),/Invalid endpoint URL/);
 assert.doesNotMatch(protocolRequestError(Error('Failed URL https://example.test/?token=secret-value')),/secret-value|example.test/);
});

test('protocol operation variables use the shared autocomplete without unsupported dynamic suggestions',async()=>{
 const {bodyVariableCompletions}=await import('../../src/features/requests/services/bodyVariableCompletion.js');
 const complete=(text,variables,definitions=[])=>bodyVariableCompletions(variables,definitions,false)({pos:text.length,state:{selection:{main:{empty:true}},doc:{lineAt:()=>({from:0,text})}}});
 assert.deepEqual(complete('{{ba',{base_url:'https://example.test'}).options.map(o=>o.label),['{{base_url}}']);
 assert.equal(complete('{{$',{base_url:'https://example.test'}),null);
 assert.equal(complete('{{ba',{base_url:'https://example.test'},[{key:'base_url',isRedacted:true}]),null);
});

test('sensitive names auto-mask but no longer discard Cloud saved defaults; restricted values cannot be exported',()=>{
 const rows=safeCollectionVariables([{key:'demo_token',value:'dummy',isSecret:false},{key:'restricted',value:'',isSecret:true,isRedacted:true}]);
 assert.deepEqual(rows,[{key:'demo_token',value:'dummy',isSecret:true},{key:'restricted',value:'',isSecret:true,isRedacted:true}]);
 const doc=validateLibrary('graphql',{...make('graphql'),version:5,collections:make('graphql').collections.map(c=>({...c,variables:rows}))});
 assert.deepEqual(decodeLibrary('graphql',JSON.stringify(doc)),doc);
 assert.deepEqual(exportProtocolVariables(doc,true).collections[0].variables[1],{key:'restricted',value:'',isSecret:true});
 assert.equal(exportProtocolVariables(doc,false).collections[0].variables[0].value,'');
});


test('protocol quick edit labels identify the actual winning scope and protect masked values',async()=>{
 const {variableDescriptors}=await import('../../src/features/environments/services/variableExperience.js');
 const col={name:'Requests',variables:[{key:'host',value:'collection'},{key:'only_collection',value:'old'},{key:'masked',isRedacted:true,isSecret:true}]};
 const env={name:'Dev',variables:[{key:'host',value:'environment'},{key:'blocked',isRedacted:true}]};
 const session={host:'collection',only_collection:'old',masked:'stale-secret',blocked:'fallback'};
 const context=protocolVariableContext(col,session,env,{host:'environment',blocked:'stale-secret'});
 const item=key=>variableDescriptors(`{{${key}}}`,context.variables,context.definitions)[0];
 assert.equal(item('host').scopeLabel,'Environment · Dev');assert.equal(item('host').value,'environment');
 assert.equal(item('only_collection').scopeLabel,'Collection · Requests');assert.equal(item('only_collection').value,'old');
 assert.equal(item('masked').type,'restricted');assert.equal(item('masked').value,null);assert.equal(Object.hasOwn(context.variables,'masked'),false);
 assert.equal(item('blocked').type,'restricted');assert.equal(Object.hasOwn(context.variables,'blocked'),false);
 assert.equal(protocolVariableContext(col,session,env,{}).definitions.find(r=>r.key==='host').scopeKind,'collection');
 const next=editProtocolCollectionSession(col.variables,session,'only_collection','new');
 assert.equal(next.only_collection,'new');assert.equal(session.only_collection,'old');assert.equal(col.variables[1].value,'old');
 assert.throws(()=>editProtocolCollectionSession(col.variables,session,'masked','new'),/Restricted/);
 assert.throws(()=>editProtocolCollectionSession(col.variables,session,'bad key','new'),/Invalid variable name/);
});
