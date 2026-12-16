import test from 'node:test';
import assert from 'node:assert/strict';
import {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName} from '../../src/features/import-export/services/exportFormats.js';
import {parseHoppscotchCollection} from '../../src/features/import-export/services/hoppscotchCollectionImport.js';
import {parseEnvironmentDocument} from '../../src/features/environments/services/environmentImport.js';
import {createSmartExport} from '../../src/features/import-export/services/smartExport.js';
const exportCollection=(drafts,options={})=>exportCollectionByFormat(drafts,{format:'hoppscotch',name:'Test',...options});
const request={name:'Check',method:'POST',url:'{{baseUrl}}/api/check?x=1',format:'application/json',body:'{"amount":9007199254740993,"id":"{{id}}"}',rows:[{key:'Authorization',value:'Bearer {{token}}'},{key:'X-Test',value:'test',enabled:false}],params:[{key:'q',value:'{{id}}'},{key:'off',value:'1',enabled:false}],authType:'none'};
test('native request and collection versions, nested folders, templates and disabled rows',()=>{
  const drafts=[{...request,folderPath:['A','B']}];
  const doc=exportCollection(drafts,{localCollection:{name:'Test',requests:drafts,folderPaths:[['Empty']],folderDocs:{'["A"]':'Folder docs'},variables:[{key:'id',value:'123'}]}});
  assert.equal(doc[0].v,12);assert.equal(doc[0].variables[0].initialValue,'123');
  const folder=doc[0].folders.find(f=>f.name==='A');assert.equal(folder.description,'Folder docs');
  assert.ok(doc[0].folders.some(f=>f.name==='Empty'));
  const r=folder.folders[0].requests[0];assert.equal(r.v,'17');assert.equal(r.endpoint,'<<baseUrl>>/api/check');
  assert.deepEqual(r.params.map(({key,value,active})=>[key,value,active]),[['x','1',true],['q','<<id>>',true],['off','1',false]]);
  assert.equal(r.headers[1].active,false);assert.equal(r.body.body,'{"amount":9007199254740993,"id":"<<id>>"}');
  const parsed=parseHoppscotchCollection(doc);assert.equal(parsed.requests[0].url,'{{baseUrl}}/api/check');assert.equal(parsed.requests[0].body,request.body);assert.equal(parsed.collections[0].variables[0].value,'123');
});
test('environment v2 masks secrets and restricted variables even with explicit export permission',()=>{
  const env={id:'env',name:'Dev',variables:[{key:'baseUrl',value:'https://example.test'},{key:'token',value:'private',isSecret:true},{key:'blocked',value:'restricted',isRedacted:true},{key:'alias',value:'{{baseUrl}}'}]};
  const doc=exportEnvironmentByFormat(env,{format:'hoppscotch'});assert.equal(doc.v,2);assert.equal(doc.variables[1].initialValue,'');assert.equal(doc.variables[1].secret,true);assert.equal(doc.variables[3].initialValue,'<<baseUrl>>');
  const unsafe=exportEnvironmentByFormat(env,{format:'hoppscotch',includeSecrets:true});assert.equal(unsafe.variables[1].initialValue,'private');assert.equal(unsafe.variables[2].initialValue,'');
  assert.equal(parseEnvironmentDocument(doc)[0].variables[3].value,'{{baseUrl}}');
  assert.equal(parseEnvironmentDocument({v:12,name:'C',requests:[],folders:[],variables:[]}),null);
});
test('API key location and URL-encoded body round trip; secrets omitted by default',()=>{
  const draft={...request,rows:[],authType:'apiKey',apiKeyName:'X-Key',apiKeyValue:'{{token}}',apiKeyIn:'query',format:'application/x-www-form-urlencoded',formFields:[{key:'q',value:'{{id}}'},{key:'off',value:'no',enabled:false},{key:'password',value:'literal-secret'}]};
  const doc=exportCollection([draft]);const r=doc[0].requests[0];assert.equal(r.auth.addTo,'QUERY_PARAMS');assert.equal(r.auth.value,'<<token>>');assert.doesNotMatch(JSON.stringify(doc),/literal-secret/);assert.match(r.body.body,/q=<<id>>/);
  const parsed=parseHoppscotchCollection(doc).requests[0];assert.equal(parsed.apiKeyIn,'query');assert.equal(parsed.formFields[0].value,'{{id}}');assert.equal(parsed.formFields.some(f=>f.key==='off'),false);
});
test('script and file omissions are documented; captured and legacy examples are retained',()=>{
  const snapshot={method:'POST',url:'https://example.test/original',bodyMode:'raw',body:'{"id":1}',contentType:'application/json',headers:{Authorization:'Bearer private'}};
  const doc=exportCollection([{...request,format:'multipart/form-data',formFields:[{key:'file',fileName:'/private/file.txt',value:'',fileBase64:'private-bytes'}],preScript:'pm.test("check",()=>{})',responseExamples:[{name:'OK',statusCode:200,reasonPhrase:'OK',body:'{"ok":true}',requestSnapshot:snapshot},{name:'Legacy',statusCode:400,body:'old'}]}]);
  const r=doc[0].requests[0];assert.equal(r.preRequestScript,'');assert.match(r.description,/scripts omitted/);assert.match(r.description,/original request unavailable/);assert.equal(r.body.body[0].active,false);assert.equal(r.body.body[0].isFile,true);
  assert.equal(r.responses.OK.originalRequest.endpoint,'https://example.test/original');assert.equal(r.responses.OK.code,200);assert.equal(r.responses.OK.originalRequest.v,'6');assert.equal(r.responses.OK.originalRequest.headers[0].value,'[REDACTED]');assert.doesNotMatch(JSON.stringify(doc),/private-bytes|Bearer private|\/private\/file.txt/);
  assert.deepEqual(Object.keys(r.responses),['OK','Legacy']);assert.equal(r.responses.Legacy.body,'old');assert.equal(r.responses.Legacy.code,400);assert.equal(r.responses.Legacy.originalRequest.name,'PakPost: original request unavailable');assert.equal(r.responses.Legacy.originalRequest.endpoint,'<<baseUrl>>/api/check');assert.deepEqual(r.responses.Legacy.originalRequest.body,{contentType:null,body:null});
  const roundtrip=parseHoppscotchCollection(doc).requests[0].responseExamples;assert.equal(roundtrip[0].requestSnapshot.body,'{"id":1}');assert.equal(roundtrip[1].requestSnapshot,undefined);
});
test('export dispatch filenames and mixed ZIP reuse existing offline export pipeline',()=>{
  assert.equal(exportFileName('Dev','hoppscotch','environment'),'Dev.hoppscotch_environment.json');assert.equal(exportFileName('Test','hoppscotch'),'Test.hoppscotch_collection.json');
  const result=createSmartExport({format:'hoppscotch',collections:[{name:'Test',requests:[request]}],environments:[{name:'Dev',variables:[]}]});assert.equal(result.blob.type,'application/zip');
});
test('Hoppscotch response map keys preserve display names, status codes and duplicate examples',()=>{
  const examples=[{name:'Failed - Unauthorized',statusCode:401,body:'unauthorized'},{name:'Failed - Bad Request',statusCode:400,body:'bad request'},{name:'Success',statusCode:200,body:'{"ok":true}'},{name:'Success',statusCode:201,body:'created'},{name:'Success (2)',statusCode:202,body:'accepted'},{name:'__proto__',statusCode:500,body:'error'}];
  const r=JSON.parse(JSON.stringify(exportCollection([{...request,responseExamples:examples}])))[0].requests[0];
  assert.deepEqual(Object.keys(r.responses),['Failed - Unauthorized','Failed - Bad Request','Success','Success (3)','Success (2)','__proto__ (2)']);
  assert.deepEqual(Object.values(r.responses).map(e=>e.code),[401,400,200,201,202,500]);
  assert.deepEqual(Object.values(r.responses).map(e=>e.body),examples.map(e=>e.body));
  for(const [key,value] of Object.entries(r.responses))assert.equal(key,value.name);
  for(const e of Object.values(r.responses)){assert.deepEqual(e.originalRequest.headers,[]);assert.deepEqual(e.originalRequest.params,[]);assert.equal(e.originalRequest.auth.authType,'none');}
});
