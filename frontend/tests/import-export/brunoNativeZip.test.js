import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBrunoNativeArchive,parseBrunoNativeEnvironment,createBrunoNativeEntries} from '../../src/features/import-export/services/brunoNative.js';
import {parseImportText} from '../../src/features/import-export/services/importExport.js';
import {createSmartExport,storedZip} from '../../src/features/import-export/services/smartExport.js';
import {prepareCollectionImport} from '../../src/features/import-export/services/smartCollectionImport.js';
import {readZipDocuments} from '../../src/features/import-export/services/safeZipImport.js';
const doc=(name,text)=>({name,text,size:new TextEncoder().encode(text).length});
const source=[doc('Demo/bruno.json',JSON.stringify({name:'Demo',type:'collection',version:'1'})),doc('Demo/collection.bru','script:pre-request {\n  console.log("root")\n}\n'),doc('Demo/Auth/folder.bru','meta {\n  name: Auth\n  seq: 1\n}\n\nauth {\n  mode: inherit\n}\n'),doc('Demo/Auth/Login.bru',`meta {
  name: Login
  type: http
  seq: 1
}

post {
  url: {{BASE_URL}}/login
  body: json
  auth: bearer
}

headers {
  X-Key: {{MY-KEY}}
  ~X-Disabled: disabled
}

auth:bearer {
  token: {{TOKEN}}
}

body:json {
  {"amount":12345678901234567890,"password":"dummy"}
}

script:post-response {
  console.log("post")
}
`),doc('Demo/environments/Dev.bru','vars {\n  BASE_URL: https://example.invalid\n  ~MY-KEY: ignored\n  MY-KEY: dummy\n  TOKEN: \n  TOKEN: \n}\n')];
test('native archive imports folder identity, body, scripts, environment and aliases',()=>{
  const parsed=parseBrunoNativeArchive(source);
  assert.equal(parsed.collections[0].name,'Demo');assert.deepEqual(parsed.requests[0].folderPath,['Auth']);
  assert.equal(parsed.requests[0].method,'POST');assert.equal(parsed.requests[0].authType,'bearer');
  assert.ok(parsed.requests[0].body.includes('12345678901234567890'));assert.equal(parsed.requests[0].rows[0].value,'{{MY_KEY}}');assert.equal(parsed.requests[0].rows[1].enabled,false);
  assert.ok(parsed.collections[0].preScript.includes('root'));assert.ok(parsed.requests[0].postScript.includes('post'));
  assert.deepEqual(parsed.environments[0].variables.map(v=>v.key),['BASE_URL','MY_KEY','TOKEN']);assert.equal(parsed.environments[0].variables.find(v=>v.key==='MY_KEY').value,'dummy');
});
test('Bruno JSON environment deduplicates identical rows, ignores disabled rows, rejects conflicts',()=>{
  const rows=[{name:'MY-KEY',value:'old',enabled:false},{name:'MY-KEY',value:'new'},{name:'TOKEN',value:''},{name:'TOKEN',value:''}];
  const make=variables=>JSON.stringify({name:'Dev',variables,info:{type:'bruno-environment'}});
  const vars=parseImportText(make(rows)).environments[0].variables;assert.equal(vars.length,2);assert.equal(vars[0].key,'MY_KEY');assert.equal(vars[0].value,'new');
  assert.throws(()=>parseImportText(make([...rows,{name:'TOKEN',value:'conflict'}])),/Conflicting Bruno/);
  assert.throws(()=>parseImportText(make([...rows,{name:'MY_KEY',value:'new'}])),/Conflicting Bruno/);
});
test('native export and import preserve examples, redact credentials and retain business payload',async()=>{
  const imported=parseBrunoNativeArchive(source);const c=imported.collections[0];
  c.requests[0].responseExamples=[{name:'Success',statusCode:200,reasonPhrase:'OK',body:'{"accessToken":"dummy-secret","amount":12345678901234567890}',contentType:'application/json',requestSnapshot:{method:'POST',url:'https://example.invalid/login',headers:{'Content-Type':'application/json'},bodyMode:'raw',body:'{"amount":99}',contentType:'application/json'}},{name:'Legacy',statusCode:400,reasonPhrase:'Bad Request',body:'{"ok":false}',contentType:'application/json'}];
  const result=createSmartExport({collections:[c],environments:imported.environments,format:'bruno-native'});assert.match(result.filename,/\.zip$/);
  const docs=await readZipDocuments(await result.blob.arrayBuffer(),{maxBytes:3*1024*1024});assert.ok(docs.some(d=>d.name==='bruno.json'));assert.ok(docs.some(d=>d.name==='Auth/Login.bru'));
  const parsed=parseBrunoNativeArchive(docs);const r=parsed.requests[0];assert.equal(r.responseExamples.length,2);assert.deepEqual(r.responseExamples.map(e=>e.statusCode),[200,400]);assert.ok(r.responseExamples[0].requestSnapshot.body.includes('99'));assert.equal(r.responseExamples[1].requestSnapshot,undefined);
  assert.ok(r.body.includes('12345678901234567890'));assert.ok(!r.body.includes('"dummy"'));assert.ok(!r.responseExamples[0].body.includes('dummy-secret'));
  const f=new File([result.blob],result.filename);const preview=await prepareCollectionImport([f],'local',{allowEnvironments:true});assert.equal(preview.totalCollections,1);assert.equal(preview.totalRequests,1);assert.equal(preview.totalEnvironments,1);
});
test('native environment file and environment-only ZIP can be imported without a collection',async()=>{
  const env={name:'Dev',variables:[{key:'BASE_URL',value:'https://example.invalid'},{key:'TOKEN',value:'private',isSecret:true}]};
  const single=createSmartExport({environments:[env],format:'bruno-native'});assert.match(single.filename,/\.bru$/);const text=await single.blob.text();assert.ok(!text.includes('private'));assert.equal(parseBrunoNativeEnvironment(text,single.filename).variables.find(v=>v.key==='TOKEN').isSecret,true);
  const multiple=createSmartExport({environments:[env,{...env,name:'Test'}],format:'bruno-native'});assert.match(multiple.filename,/\.zip$/);const preview=await prepareCollectionImport([new File([multiple.blob],multiple.filename)],'local',{allowEnvironments:true});assert.equal(preview.totalEnvironments,2);
});
test('native ZIP rejects traversal and multiple collection roots; legacy generic ZIP cannot use paths',()=>{
  assert.throws(()=>storedZip([{name:'../evil.bru',text:'x'}],{nativePaths:true}),/Invalid/);
  assert.throws(()=>storedZip([{name:'folder/entry.json',text:'{}'}]),/Invalid/);
  assert.throws(()=>parseBrunoNativeArchive([...source,doc('Other/bruno.json','{}')]),/one native Bruno collection/);
});


test('Bruno 4.x request settings are isolated from the legacy grammar without changing scripts or body',()=>{
  const original=parseBrunoNativeArchive(source).requests[0];
  const fixture=source.map(d=>d.name.endsWith('/Login.bru')?doc(d.name,d.text+'\nsettings {\n  encodeUrl: true\n  timeout: 0\n  followRedirects: true\n  maxRedirects: 5\n}\n'):d);
  const parsed=parseBrunoNativeArchive(fixture);
  assert.equal(parsed.requests[0].body,original.body);
  assert.equal(parsed.requests[0].postScript,original.postScript);
  assert.equal(parsed.requests[0].url,original.url);
  assert.ok(parsed.warnings.some(w=>w.includes('request settings')));
  const broken=fixture.map(d=>d.name.endsWith('/Login.bru')?doc(d.name,d.text.replace(/}\n$/,'')):d);
  assert.throws(()=>parseBrunoNativeArchive(broken),/Unclosed Bruno settings block/);
});
