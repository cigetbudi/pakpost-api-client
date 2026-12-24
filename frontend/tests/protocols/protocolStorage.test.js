import {revisionChanges,requestRevisionChanges,restoreProtocolRequest} from '../../src/features/protocols/versionHistory.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readCloudProtocol,writeCloudProtocol,protocolLibraryPath,listCloudProtocolRevisions,readCloudProtocolRevision} from '../../src/features/protocols/cloudLibrary.js';
import {readDesktopProtocol,writeDesktopProtocol} from '../../src/features/protocols/desktopLibrary.js';
import {newDraft,validateLibrary,libraryKey} from '../../src/features/protocols/library.js';
const ws='aa000000-0000-4000-8000-000000000001';
const fixture=()=>validateLibrary('graphql',{version:1,protocol:'graphql',requests:[{...newDraft('graphql'),id:'req-1',url:'https://example.test/graphql',query:'query { ping }'}]});
test('cloud uses scoped routes and rejects mismatched protocol and revision',async()=>{
  const doc=fixture();const api=async(path,method,body,token)=>{assert.equal(path,`/api/workspaces/${ws}/protocol-libraries/graphql`);assert.equal(token,'session');assert.equal(method,'GET');assert.equal(body,undefined);return {revision:2,document:JSON.stringify(doc)};};
  assert.deepEqual(await readCloudProtocol(api,'session',ws,'graphql'),{revision:2,doc});
  assert.throws(()=>protocolLibraryPath('../admin','graphql'));assert.throws(()=>protocolLibraryPath(ws,'rest'));
  await assert.rejects(readCloudProtocol(async()=>({revision:2,document:JSON.stringify(doc)}),'session',ws,'sse'));
  await assert.rejects(readCloudProtocol(async()=>({revision:-1,document:JSON.stringify(doc)}),'session',ws,'graphql'));
});
test('cloud save validates, strips literal credentials and requires exact next revision',async()=>{
  const doc=fixture();doc.requests[0]={...doc.requests[0],token:'literal-private',headers:'{"X-Key":"literal-private","X-Trace":"{{trace}}"}',response:'private response'};
  const api=async(path,method,body)=>{assert.equal(method,'PUT');assert.equal(body.revision,3);assert.doesNotMatch(body.document,/literal-private|private response/);assert.match(body.document,/trace/);return {revision:4,document:body.document};};
  assert.equal((await writeCloudProtocol(api,'session',ws,'graphql',3,doc)).revision,4);
  await assert.rejects(writeCloudProtocol(async(p,m,b)=>({revision:6,document:b.document}),'session',ws,'graphql',3,doc),/Unexpected Cloud revision/);
});
test('cloud failure is not retried or written locally',async()=>{
  let calls=0;const api=async()=>{calls++;throw Object.assign(Error('Conflict'),{status:409});};
  await assert.rejects(writeCloudProtocol(api,'session',ws,'graphql',1,fixture()),{status:409});assert.equal(calls,1);
});
test('SQLite migrates only when native row is absent and retains the browser backup',async()=>{
  const doc=fixture();const raw=JSON.stringify(doc);const storage={getItem:key=>{assert.equal(key,libraryKey('graphql','guest'));return raw;},setItem:()=>assert.fail('must not overwrite backup'),removeItem:()=>assert.fail('must not delete backup')};
  let saved=null,calls=[];const invoke=async(cmd,args)=>{calls.push(cmd);assert.equal(args.account,'guest');assert.equal(args.protocol,'graphql');if(cmd==='load_local_protocol_library')return saved;assert.equal(args.revision,0);saved={revision:1,document:args.document};return saved;};
  assert.deepEqual(await readDesktopProtocol(storage,'graphql','guest',invoke),{revision:1,doc});assert.deepEqual(await readDesktopProtocol({getItem:()=>assert.fail('existing native data wins')},'graphql','guest',invoke),{revision:1,doc});
  assert.deepEqual(calls,['load_local_protocol_library','save_local_protocol_library','load_local_protocol_library']);
});
test('SQLite failures propagate without fallback and writes require a valid revision',async()=>{
  const storage={getItem:()=>assert.fail('failed native read must not fall back')};await assert.rejects(readDesktopProtocol(storage,'graphql','guest',async()=>{throw Error('SQLite unavailable');}));
  await assert.rejects(writeDesktopProtocol('graphql','guest',-1,fixture(),async()=>assert.fail('invalid revision must not invoke')));
  await assert.rejects(writeDesktopProtocol('graphql','guest',2,fixture(),async(cmd,args)=>({revision:5,document:args.document})),/Unexpected SQLite protocol revision/);
});

test('version history uses scoped metadata and exact revision; rejects duplicate or malformed history',async()=>{
  const entries=[{revision:4,current:true,archivedAt:null},{revision:3,current:false,archivedAt:'2026-12-23T00:00:00Z'}];
  const doc=fixture();const path=protocolLibraryPath(ws,'graphql');
  const api=async(url,method,body,token)=>{assert.equal(method,'GET');assert.equal(body,undefined);assert.equal(token,'session');if(url===path+'/revisions')return entries;assert.equal(url,path+'/revisions/3');return {revision:3,document:JSON.stringify(doc)};};
  assert.deepEqual(await listCloudProtocolRevisions(api,'session',ws,'graphql'),entries);
  assert.deepEqual(await readCloudProtocolRevision(api,'session',ws,'graphql',3),{revision:3,doc});
  await assert.rejects(listCloudProtocolRevisions(async()=>[entries[0],entries[0]],'session',ws,'graphql'));
  await assert.rejects(readCloudProtocolRevision(async()=>({revision:4,document:JSON.stringify(doc)}),'session',ws,'graphql',3));
  await assert.rejects(readCloudProtocolRevision(async()=>assert.fail('invalid revision must not dispatch'),'session',ws,'graphql',0));
});

test('restore active request preserves other requests and placement; cross-protocol or missing identities fail',()=>{
  const previous=fixture(),current=validateLibrary('graphql',{...previous,requests:[{...previous.requests[0],name:'Edited',query:'query { other }',folder:'Moved'}, {...previous.requests[0],id:'req-2',name:'Other'}]});
  assert.deepEqual(requestRevisionChanges(current.requests[0],previous.requests[0]),['Request name','Collection / folder','Payload and operation']);
  assert.deepEqual(revisionChanges(current,previous),{added:0,removed:1,changed:1,collectionsChanged:false});
  const next=restoreProtocolRequest(current,previous,'req-1');assert.equal(next.requests[0].query,previous.requests[0].query);assert.equal(next.requests[0].folder,'Moved');assert.deepEqual(next.requests[1],current.requests[1]);assert.equal(current.requests[0].name,'Edited');
  assert.throws(()=>restoreProtocolRequest(current,previous,'req-2'));
  assert.throws(()=>restoreProtocolRequest(current,{...previous,protocol:'sse'},'req-1'));
});

test('Cloud saves use v5 and preserve secret defaults; SQLite rejects them before native invocation',async()=>{
 const base=fixture();const doc=validateLibrary('graphql',{...base,version:4,collections:base.collections.map(c=>({...c,variables:[{key:'api_token',value:'test-only-secret',isSecret:false}]}))});
 const saved=await writeCloudProtocol(async(p,m,b)=>{const sent=JSON.parse(b.document);assert.equal(sent.version,5);assert.equal(sent.collections[0].variables[0].value,'test-only-secret');assert.equal(sent.collections[0].variables[0].isSecret,true);return {revision:1,document:b.document};},'session',ws,'graphql',0,doc);
 assert.equal(saved.doc.collections[0].variables[0].value,'test-only-secret');
 await assert.rejects(writeDesktopProtocol('graphql','guest',0,doc,async()=>assert.fail('must not invoke SQLite')),/encrypted Cloud Storage/);
});
