import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImportText,blankDraft} from '../../src/features/import-export/services/importExport.js';
import {exportCollectionByFormat,exportEnvironmentByFormat} from '../../src/features/import-export/services/exportFormats.js';
import {prepareCollectionImport} from '../../src/features/import-export/services/smartCollectionImport.js';
import {createSmartExport} from '../../src/features/import-export/services/smartExport.js';
import {toLocalCollection,makeCollectionTree} from '../../src/features/collections/services/localCollections.js';
const doc={name:'Bruno example',version:'1',brunoConfig:{type:'collection',name:'Bruno example'},items:[{type:'folder',name:'Users',items:[{type:'http',name:'Create',request:{url:'{{host}}/users',method:'POST',body:{mode:'json',json:'{"hello":true}'},headers:[{name:'Accept',value:'application/json',enabled:false}],params:[{name:'page',value:'1',type:'query',enabled:true}],auth:{mode:'bearer',bearer:{token:'{{token}}'}},script:{req:'throw Error("must not run")'}}}]},{type:'folder',name:'Empty',items:[]}],environments:[{name:'Dev',variables:[{name:'host',value:'https://example.test',enabled:true,secret:false}]}]};
const env={id:'e',name:'Dev',variables:[{key:'host',value:'https://example.test',isSecret:false},{key:'token',value:'private',isSecret:true}]};
const file=(name,data)=>{const b=new Blob([JSON.stringify(data)]);return {name,size:b.size,text:()=>b.text(),arrayBuffer:()=>b.arrayBuffer()};};
test('Bruno collection JSON imports folders, body, disabled header, query, auth, environment and preserves scripts without running them',()=>{
 const r=parseImportText(JSON.stringify(doc));assert.equal(r.kind,'bruno');assert.equal(r.requests.length,1);
 const req=r.requests[0];assert.equal(req.body,'{"hello":true}');assert.deepEqual(req.folderPath,['Users']);assert.equal(req.rows[0].enabled,false);assert.equal(req.params[0].key,'page');assert.equal(req.bearerToken,'{{token}}');assert.equal(req.preScript,'throw Error("must not run")');assert.match(r.warnings.join(' '),/review scripts/i);assert.equal(r.environments[0].variables[0].key,'host');
 const local=toLocalCollection(r.collections[0]);assert.ok(makeCollectionTree(local.requests,local.folderDocs).folders.some(f=>f.name==='Empty'));
});
test('unsupported Bruno request kinds and body modes fail without silently dropping items',()=>{
 assert.throws(()=>parseImportText(JSON.stringify({...doc,items:[{type:'graphql',name:'Query'}]})),/Unsupported Bruno item type/);
 const bad=structuredClone(doc);bad.items[0].items[0].request.body.mode='file';assert.throws(()=>parseImportText(JSON.stringify(bad)),/Unsupported Bruno body mode/);
});
test('Bruno JSON round trip retains request metadata and redacts known secrets',()=>{
 const input=parseImportText(JSON.stringify(doc));const req={...input.requests[0],bearerToken:'private',rows:[{key:'Authorization',value:'Bearer secret'}]};
 const exported=exportCollectionByFormat([req],{name:'Test',format:'bruno',localCollection:input.collections[0]});
 const parsed=parseImportText(JSON.stringify(exported));assert.equal(parsed.requests[0].bearerToken,'{{REDACTED}}');assert.equal(parsed.requests[0].rows[0].value,'{{REDACTED}}');assert.deepEqual(parsed.requests[0].folderPath,['Users']);
 const e=exportEnvironmentByFormat(env,{format:'bruno'});const result=parseImportText(JSON.stringify(e));assert.equal(result.environments[0].variables[1].value,'');assert.equal(result.environments[0].variables[1].isSecret,true);
});
test('smart exchange imports mixed collection/environment files but retains collection-only guard',async()=>{
 const environment=exportEnvironmentByFormat(env,{format:'bruno'});
 const files=[file('c.json',doc),file('e.json',environment)];
 const r=await prepareCollectionImport(files,'local',{allowEnvironments:true});assert.equal(r.totalCollections,1);assert.equal(r.totalRequests,1);assert.equal(r.totalEnvironments,2);
 await assert.rejects(prepareCollectionImport([files[1]],'local'),/No HTTP collections/);
});
test('selected collection and environment export as one ZIP that can be imported again',async()=>{
 const c={name:'Test',requests:[{...blankDraft(),name:'Health',url:'https://example.test/health'}]};
 const {filename,blob}=createSmartExport({collections:[c],environments:[env],format:'bruno'});assert.equal(filename,'pakpost-mixed-export.zip');
 const r=await prepareCollectionImport([{name:filename,size:blob.size,arrayBuffer:()=>blob.arrayBuffer()}],'local',{allowEnvironments:true});assert.equal(r.totalRequests,1);assert.equal(r.totalCollections,1);assert.equal(r.totalEnvironments,1);assert.equal(r.parsed.environments[0].variables[1].value,'');
});
test('session restores alone and cannot be combined with other import files',async()=>{
 const session=file('session.json',{format:'pakpost-workbench-session',version:1,requests:[{url:'https://example.test'}],environments:[]});
 assert.equal((await prepareCollectionImport([session],'local',{allowEnvironments:true,allowSession:true})).parsed.kind,'pakpost');
 await assert.rejects(prepareCollectionImport([session,file('bruno.json',doc)],'local',{allowEnvironments:true,allowSession:true}),/separately/);
});
