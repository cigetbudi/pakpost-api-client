import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generatedHeaderPreview,uniqueHeaders,setHeader,readGeneratedHeadersPreference,saveGeneratedHeadersPreference} from '../../src/features/requests/services/generatedHeaders.js';
import {buildCommand} from '../../src/features/requests/services/requestCodeGeneration.js';
import {buildRequestCommand,buildRequestPreview} from '../../src/features/requests/services/requestCommand.js';
import {effectiveHeaders} from '../../src/features/requests/services/effectiveHeaders.js';
const row=(key,value,enabled=true)=>({key,value,enabled});
const base={method:'POST',url:'https://example.test',format:'application/json',body:'{}',rows:[],params:[],formFields:[],binaryFile:{name:'',base64:''},auth:{authType:'none'}};
const preview=changes=>generatedHeaderPreview({...base,...changes});
const command=(changes={},vars={})=>buildRequestCommand({...base,...changes},vars);
const mime=rows=>rows.find(r=>r.key==='Content-Type');
test('generated body MIME is reactive and matches dispatch, with no injected transport defaults',()=>{
 for(const format of ['application/json','application/xml','text/plain']){
  const p=preview({format});assert.equal(mime(p.generated).value,format);
  assert.deepEqual(command({format}).headers,{'Content-Type':format});
  assert.equal(buildRequestPreview({...base,format}).headers['Content-Type'],format);
 }
 assert.equal(mime(preview({body:''}).generated),undefined);
 assert.equal(mime(preview({format:'none'}).generated),undefined);
 // Comment stripping retains whitespace to preserve the exact request layout.
 assert.equal(mime(preview({body:'// only a comment'}).generated).value,'application/json');
 assert.doesNotThrow(()=>preview({body:'/* unfinished'}));
});
test('manual Content-Type overrides default case-insensitively and disabled row suppresses default',()=>{
 const rows=[row('content-TYPE','text/plain'),row('Content-Type','text/xml',false)];
 assert.equal(mime(preview({rows}).generated),undefined);
 assert.deepEqual(command({rows}).headers,{'Content-Type':'text/plain'});
 const off=[row('Content-Type','text/xml',false)];
 assert.equal(mime(preview({rows:off}).generated),undefined);
 assert.equal(command({rows:off}).contentType,null);
 assert.equal(buildRequestPreview({...base,rows:off}).contentType,null);
 const variableRows=[row('{{HEADER}}','unused',false)];
 assert.equal(mime(preview({rows:variableRows,variables:{HEADER:'Content-Type'}}).generated),undefined);
 assert.equal(command({rows:variableRows},{HEADER:'Content-Type'}).contentType,null);
});
test('manual rows deduplicate by case and script upsert is shared without mutation of editor rows',()=>{
 const rows=[row('Accept','application/json'),row('accept','text/plain'),row('ACCEPT','ignored',false)];
 assert.deepEqual(command({rows}).headers,{accept:'text/plain','Content-Type':'application/json'});
 assert.equal(preview({rows}).generated.some(r=>r.key==='Accept'),false);
 const h=uniqueHeaders([['X-Test','a'],['x-test','b']]);setHeader(h,'X-TEST','c');
 assert.deepEqual(h,{'X-TEST':'c'});assert.equal(rows[0].value,'application/json');
 const own={};setHeader(own,'__proto__','safe');assert.equal(Object.getPrototypeOf(own),Object.prototype);assert.equal(Object.hasOwn(own,'__proto__'),true);
});
test('authorization remains separate, masked and wins over a manual matching name',()=>{
 const auth={authType:'bearer',bearerToken:'{{TOKEN}}'};const rows=[row('authorization','old')];
 const p=preview({auth,rows});assert.equal(p.authorization[0].value,'Bearer ***');assert.doesNotMatch(JSON.stringify(p),/TOKEN|old/);
 const sent=command({auth,rows},{TOKEN:'secret'});assert.equal(sent.headers.Authorization,'Bearer secret');
 assert.equal(Object.keys(sent.headers).filter(k=>k.toLowerCase()==='authorization').length,1);
 assert.equal(effectiveHeaders(sent,rows,{},auth,{TOKEN:'secret'}).find(r=>r.key==='Authorization').source,'Authorization');
 assert.doesNotMatch(JSON.stringify(effectiveHeaders(sent,rows,{},auth,{})),/Bearer secret/);
});
test('transport hints are conditional, do not guess values and are never sent as headers',()=>{
 const p=preview({format:'multipart/form-data'});
 assert.equal(mime(p.generated).value,'Auto');assert.equal(mime(p.generated).transportManaged,true);
 assert.equal(p.generated.find(r=>r.key==='Content-Length').value,'Auto');
 assert.deepEqual(command({format:'multipart/form-data'}).headers,{});
 const get=preview({method:'GET',format:'none',body:''});assert.equal(get.generated.some(r=>r.key==='Content-Length'),false);
 assert.equal(get.generated.find(r=>r.key==='Host').value,'example.test');
 for(const key of ['Accept','Accept-Encoding','User-Agent'])assert.equal(get.generated.find(r=>r.key===key).value,'Auto');
 assert.equal(get.generated.some(r=>r.key==='Cookie'||r.key==='Postman-Token'),false);
});
test('Show generated is off by default, stored independently and fails safely on denied storage',()=>{
 const map=new Map();const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.equal(readGeneratedHeadersPreference(storage),false);saveGeneratedHeadersPreference(storage,true);assert.equal(readGeneratedHeadersPreference(storage),true);
 saveGeneratedHeadersPreference(storage,false);assert.equal(readGeneratedHeadersPreference(storage),false);
 const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
 assert.equal(readGeneratedHeadersPreference(denied),false);assert.doesNotThrow(()=>saveGeneratedHeadersPreference(denied,true));
});
test('UI keeps generated rows out of editable data and both runtime pipelines share header upsert',()=>{
 const read=path=>readFileSync(new URL('../../src/features/'+path,import.meta.url),'utf8');
 const v=read('requests/components/RequestHeadersView.jsx');assert.match(v,/generatedHeaders=\{showGenerated\?\[\.\.\.authorization,\.\.\.generated\]:authorization\}/);
 assert.match(v,/rows=\{rows\} onChange=\{onChange\}/);assert.match(v,/Auto values are managed/);
 assert.match(read('requests/services/executeWorkbenchRequest.js'),/applyScriptRequest\(/);
 assert.match(read('collections/services/collectionRunnerEngine.js'),/applyScriptRequest\(/);
 assert.match(read('requests/services/applyScriptRequest.js'),/setHeader\(command.headers,key,/);
});
