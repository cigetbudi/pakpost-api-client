import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scriptUtf8Bytes,boundedScriptJson} from '../../src/features/requests/services/sandboxLimits.js';
import {createLibrarySourceReader,readLibraryAsset,decodeLibrarySource,MAX_LIBRARY_BYTES} from '../../src/features/requests/services/sandboxLibraryCodec.js';
import {patchParse5Preprocessor,parse5GuestBackport} from '../../scripts/parse5-guest-backport.mjs';
import {emitSandboxLibraryRecord} from '../../scripts/sandbox-library-assets.mjs';
import {collectBundleMetrics} from '../../scripts/performance-audit.mjs';

const packed=source=>({size:Buffer.byteLength(source),block:deflateRawSync(source).toString('base64')});
const base='http://127.0.0.1:4174/assets/sandbox.worker-a.js';
const makeAsset=source=>({asset:'/assets/sandbox-lib-moment-Abc123.json',chars:JSON.stringify(source).length});

test('UTF-8 quota counting exactly matches TextEncoder, including surrogate boundaries',()=>{
  const samples=['','plain ASCII\0','café','日本語','😀','\udc00','\ud800','\ud800\ud800\udc00','\u07ff\u0800','abc😀'.repeat(10000)];
  for(const value of samples)assert.equal(scriptUtf8Bytes(value),new TextEncoder().encode(value).length);
  let seed=123;
  for(let i=0;i<100;i++){
    let value='';for(let j=0;j<128;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;value+=String.fromCharCode(seed&65535);}
    assert.equal(scriptUtf8Bytes(value),Buffer.byteLength(value));
  }
  assert.equal(boundedScriptJson('é',4,'input'),'"é"');
  assert.throws(()=>boundedScriptJson('é',3,'input'),/size limit/);
});
test('library reader keeps only the latest decoded source and never loads unknown names',()=>{
  const a=packed('A'.repeat(20000)),b=packed('B'.repeat(20000));let loads=0,now=0;
  const read=createLibrarySourceReader({a,b},'crypto',data=>{loads++;return inflateRawSync(data);},{deadline:10,now:()=>now});
  assert.equal(read('constructor'),undefined);assert.equal(loads,0);
  assert.equal(read('a'),'A'.repeat(20000));assert.equal(read('a'),'A'.repeat(20000));assert.equal(loads,1);
  assert.equal(read('b'),'B'.repeat(20000));assert.equal(read('a'),'A'.repeat(20000));assert.equal(loads,3);
  now=11;assert.equal(read('a'),undefined);
});
test('split catalog emits data only and reads a package on first actual use',()=>{
  const asset=packed('console.log("test")'),emitted=[];
  const expression=emitSandboxLibraryRecord({emitFile(value){emitted.push(value);return 'REF123';}},'@faker-js/faker',asset);
  assert.equal(emitted[0].type,'asset');assert.equal(emitted[0].name,'sandbox-lib--faker-js-faker.json');
  assert.deepEqual(JSON.parse(emitted[0].source),asset);assert.match(expression,/import\.meta\.ROLLUP_FILE_URL_REF123/);
  const calls=[];const reader=createLibrarySourceReader({moment:makeAsset(asset)},'crypto',inflateRawSync,{loadAsset(record){calls.push(record.asset);return asset;}});
  assert.deepEqual(calls,[]);assert.equal(reader('not-installed'),undefined);assert.deepEqual(calls,[]);
  assert.equal(reader('moment'),'console.log("test")');assert.equal(reader('moment'),'console.log("test")');assert.equal(calls.length,1);
  assert.equal(reader('crypto-js'),'crypto');
});
test('split loader permits only generated same-origin asset URLs, no script-provided fetch capability',()=>{
  const source=packed('x'.repeat(100)),record=makeAsset(source),body=JSON.stringify(source),requests=[];
  const createRequest=()=>({status:200,responseURL:new URL(record.asset,base).href,responseText:body,open(...args){requests.push(args);},send(){}});
  assert.deepEqual(readLibraryAsset(record,{base,createRequest}),source);
  assert.deepEqual(requests,[['GET',new URL(record.asset,base).href,false]]);
  for(const asset of ['https://other.test/assets/sandbox-lib-a.json','/api/sandbox-lib-a.json?x=1','/assets/other.json','file:///assets/sandbox-lib-a.json','//user@127.0.0.1:4174/assets/sandbox-lib-a.json'])assert.throws(()=>readLibraryAsset({...record,asset},{base,createRequest}),/asset URL/);
  assert.throws(()=>readLibraryAsset({...record,chars:record.chars+1},{base,createRequest}),/could not be loaded/);
  assert.throws(()=>readLibraryAsset(record,{base,createRequest:()=>({...createRequest(),responseURL:'https://other.test/assets/sandbox-lib-a.json'})}),/could not be loaded/);
  assert.throws(()=>readLibraryAsset(record,{base,createRequest:()=>({...createRequest(),status:404})}),/could not be loaded/);
  assert.throws(()=>decodeLibrarySource('a'.repeat(MAX_LIBRARY_BYTES+1),inflateRawSync),/Invalid/);
});
test('upstream parse5 guard is narrowly backported for ESM and CJS compiled forms',()=>{
  for(const helper of ['isSurrogatePair','(0, unicode_js_1.isSurrogatePair)','unicode_js_1.isSurrogatePair']){
    const source=`class Parser { _processSurrogate(cp){ const nextCp=0; if (${helper}(nextCp)) { return getSurrogatePairCodePoint(cp,nextCp); } return cp; } }`;
    const patched=patchParse5Preprocessor(source);
    assert.ok(patched.includes(`if (!${helper}(cp) && ${helper}(nextCp)) {`));
    assert.throws(()=>patchParse5Preprocessor(patched),/Unexpected/);
  }
  assert.throws(()=>patchParse5Preprocessor('unrelated'),/Unexpected/);
});
test('parse5 build plugin checks exact installed version and fails if no source was patched',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pakpost-parse5-'));let onLoad,onEnd;
  try{
    const root=join(dir,'parse5'),file=join(root,'dist','cjs','tokenizer','preprocessor.js');
    mkdirSync(join(root,'dist','cjs','tokenizer'),{recursive:true});
    writeFileSync(join(root,'package.json'),JSON.stringify({name:'parse5',version:'7.3.0'}));
    writeFileSync(file,'class Parser{_processSurrogate(cp){if ((0, unicode_js_1.isSurrogatePair)(nextCp)) {return getSurrogatePairCodePoint(cp,nextCp)}}}');
    parse5GuestBackport().setup({onLoad(options,handler){assert.ok(options.filter.test(file));onLoad=handler;},onEnd(handler){onEnd=handler;}});
    assert.equal(onEnd({errors:[]}).errors.length,1);
    assert.match(onLoad({path:file}).contents,/!\(0, unicode_js_1.isSurrogatePair\)\(cp\)/);
    assert.equal(onEnd({errors:[]}),undefined);
    writeFileSync(join(root,'package.json'),JSON.stringify({name:'parse5',version:'8.1.1'}));
    assert.throws(()=>onLoad({path:file}),/Review parse5/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('artifact audit reports split package bytes separately rather than hiding transferred data',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pakpost-assets-'));
  try{
    mkdirSync(join(dir,'assets'));writeFileSync(join(dir,'index.html'),'<script type="module" src="/assets/index.js"></script>');
    writeFileSync(join(dir,'assets','index.js'),'console.log(1)');
    writeFileSync(join(dir,'assets','sandbox.worker-a.js'),'console.log(2)');
    const asset=JSON.stringify(packed('abc'.repeat(100)));writeFileSync(join(dir,'assets','sandbox-lib-moment-a.json'),asset);
    const metrics=collectBundleMetrics(dir);assert.equal(metrics.sandboxLibraryAssetFiles,1);assert.equal(metrics.sandboxLibraryAssetBytes,Buffer.byteLength(asset));assert.ok(metrics.sandboxLibraryAssetGzipBytes>0);assert.equal(metrics.jsFiles,2);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
