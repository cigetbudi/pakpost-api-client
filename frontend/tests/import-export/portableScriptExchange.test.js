import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImportText} from '../../src/features/import-export/services/importExport.js';
import {exportCollectionByFormat} from '../../src/features/import-export/services/exportFormats.js';
import {prepareCollectionImport} from '../../src/features/import-export/services/smartCollectionImport.js';
import {createSmartExport} from '../../src/features/import-export/services/smartExport.js';
import {toLocalCollection} from '../../src/features/collections/services/localCollections.js';
import {importedRequestPayload} from '../../src/features/import-export/services/storageScope.js';
const pre='bru.setEnvVar("a","root")', folder='bru.setEnvVar("b","folder")', req='bru.setEnvVar("c","request")';
const post='test("ok",()=>expect(res.status).to.equal(200))';
const bruno={name:'Bruno',brunoConfig:{type:'collection'},root:{request:{script:{req:pre}}},items:[{type:'folder',name:'Group',root:{request:{script:{req:folder}}},items:[{type:'http',name:'Same',request:{method:'GET',url:'https://example.test',script:{req},tests:post}},{type:'http',name:'Same',request:{method:'GET',url:'https://example.test',script:{req:'throw Error("never execute during import")'}}}]}]};
const insomnia={__export_format:4,resources:[{_id:'w',_type:'workspace',name:'Insomnia',preRequestScript:'console.log("root")'},{_id:'f',_type:'request_group',parentId:'w',name:'Folder',preRequestScript:'console.log("folder")'},{_id:'r',_type:'request',parentId:'f',name:'Request',method:'GET',url:'https://example.test',preRequestScript:'insomnia.environment.set("x","1")',afterResponseScript:'insomnia.test("ok",()=>insomnia.expect(insomnia.response.code).to.equal(200))'}]};
const parse=doc=>parseImportText(JSON.stringify(doc));
for(const [format,doc] of [['bruno',bruno],['insomnia',insomnia]]){
 test(`${format}: scoped scripts survive local and cloud payload preparation, export and re-import`,()=>{
  const parsed=parse(doc),c=parsed.collections[0],local=toLocalCollection(c);
  assert.ok(c.preScript);assert.equal(local.preScript,c.preScript);assert.match(c.requests[0].preScript,/folder/);
  const request=c.requests[0];assert.equal(importedRequestPayload(request).preRequestScript,request.preScript);
  assert.equal(importedRequestPayload(request).postResponseScript,request.postScript);
  const exported=exportCollectionByFormat(c.requests,{format,name:c.name,localCollection:c});
  const restored=parse(exported).collections[0];assert.equal(restored.preScript,c.preScript);
  assert.deepEqual(restored.requests.map(r=>[r.preScript,r.postScript]),c.requests.map(r=>[r.preScript,r.postScript]));
 });
 test(`${format}: smart ZIP preserves scripts and environment batch`,async()=>{
  const c=parse(doc).collections[0];const {filename,blob}=createSmartExport({format,collections:[c],environments:[{name:'Env',variables:[{key:'baseUrl',value:'https://example.test'}]}]});
  const result=await prepareCollectionImport([{name:filename,size:blob.size,arrayBuffer:()=>blob.arrayBuffer()}],'local',{allowEnvironments:true});
  assert.equal(result.totalCollections,1);assert.equal(result.totalEnvironments,1);
  assert.equal(result.parsed.collections[0].preScript,c.preScript);assert.equal(result.parsed.requests[0].preScript,c.requests[0].preScript);
  assert.equal(result.parsed.requests[0].postScript,c.requests[0].postScript);
 });
}
test('Bruno duplicate names/URLs retain distinct scripts without heuristics',()=>{
 const result=parse(bruno);assert.ok(result.requests[0].preScript.includes(req));assert.match(result.requests[1].preScript,/never execute during import/);assert.ok(!result.requests[0].preScript.includes('never execute'));
});
test('Bruno respects maxRequests and rejects oversized or non-text script data',()=>{
 assert.throws(()=>parseImportText(JSON.stringify(bruno),{maxRequests:1}),/maximum 1 requests/);
 const bad=structuredClone(bruno);bad.items[0].items[0].request.script.req='x'.repeat(64001);assert.throws(()=>parse(bad),/64000/);
 bad.items[0].items[0].request.script.req={source:'x'};assert.throws(()=>parse(bad),/expected text/);
});
