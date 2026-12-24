import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newDraft,upsertTemplate,validateLibrary,appendProtocolExample,decodeLibrary,writeLibrary,readLibrary} from '../../src/features/protocols/library.js';
import {asRestTree,editProtocolTree,mergeProtocolLibraries} from '../../src/features/protocols/collectionAdapter.js';
let n=0;const uid=()=>`copy-${++n}`;
const initial=p=>upsertTemplate({version:1,protocol:p,requests:[],collections:[]},newDraft(p),'a');
const example={id:'e',name:'Demo response',label:'HTTP 200',statusCode:200,body:'{"data":{"ping":"pong"}}'};
for(const p of ['graphql','websocket','grpc','sse'])test(`${p} examples persist, remain explicit and survive edits and tree operations`,()=>{
  const original=initial(p);assert.equal(original.version,1);assert.throws(()=>appendProtocolExample(original,'missing',example));
  let doc=appendProtocolExample(original,'a',example);assert.equal(doc.version,2);assert.deepEqual(doc.requests[0].responseExamples,[example]);assert.equal(original.requests[0].responseExamples,undefined);
  doc=upsertTemplate(doc,{...doc.requests[0],name:'Edited',responseExamples:[]},'a');assert.deepEqual(doc.requests[0].responseExamples,[example]);
  doc=upsertTemplate(doc,{...newDraft(p),name:'Other'},'b');assert.deepEqual(doc.requests[1].responseExamples,[]);
  const col=doc.collections[0].id;doc=editProtocolTree(doc,{action:'renameExample',collectionId:col,requestId:'a',exampleId:'e',name:'Renamed'},uid);assert.equal(doc.requests[0].responseExamples[0].label,'HTTP 200');assert.equal(doc.requests[0].responseExamples[0].name,'Renamed');
  doc=editProtocolTree(doc,{action:'duplicateRequest',collectionId:col,requestId:'a'},uid);assert.equal(doc.requests.length,3);assert.notEqual(doc.requests[1].responseExamples[0].id,'e');assert.equal(doc.requests[1].responseExamples[0].body,example.body);
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};writeLibrary(storage,p,'guest',doc.requests,doc.collections);assert.deepEqual(readLibrary(storage,p,'guest'),doc);
  const merged=mergeProtocolLibraries(initial(p),doc,uid);assert.equal(merged.version,2);assert.equal(merged.requests.filter(r=>r.responseExamples.length).length,2);
  doc=editProtocolTree(doc,{action:'bulkDelete',items:[{type:'example',collectionId:col,requestId:'a',exampleId:'e'}]},uid);assert.equal(doc.requests.find(r=>r.id==='a').responseExamples.length,0);assert.equal(doc.requests.length,3);
});
test('examples reject unknown fields, duplicate names, invalid status, oversized data, and legacy versions',()=>{
  const doc=initial('graphql');for(const e of [{...example,headers:{Authorization:'literal'}},{...example,statusCode:700},{...example,body:'x'.repeat(64001)},{...example,name:'\ninvalid'}])assert.throws(()=>appendProtocolExample(doc,'a',e));
  const next=appendProtocolExample(doc,'a',example);assert.throws(()=>appendProtocolExample(next,'a',{...example,id:'b'}));assert.throws(()=>validateLibrary('graphql',{...next,version:1}));assert.deepEqual(decodeLibrary('graphql',JSON.stringify(next)),next);
});
test('shared REST editor, modal and focus paths replace protocol textareas and native prompts',()=>{
  const read=name=>readFileSync(new URL(`../../src/features/protocols/${name}`,import.meta.url),'utf8');const work=read('ProtocolWorkbench.jsx'),explorer=read('ProtocolExplorer.jsx');assert.match(work,/TextEditor ariaLabel=\{label\}/);assert.match(work,/nameInput\.current\.select\(\)/);assert.match(work,/splitPercentForKey/);assert.match(work,/Discard & close/);assert.match(read('ProtocolConfirm.jsx'),/createPortal\(<Dialog/);assert.doesNotMatch(work+explorer,/window\.(confirm|prompt|alert)\(/);assert.match(explorer,/className="modal-form"/);
});

test('protocol editor uses the REST immediate value sync and a stable change listener',()=>{
  const work=readFileSync(new URL('../../src/features/protocols/ProtocolWorkbench.jsx',import.meta.url),'utf8');
  const area=work.slice(work.indexOf('function Area('),work.indexOf('function Secret('));
  assert.match(area,/changeRef\.current=onChange/);
  assert.match(area,/useCallback\(value=>changeRef\.current\(value\),\[\]\)/);
  assert.match(area,/onChange=\{change\}[^>]*syncExternalValueImmediately/);
});
