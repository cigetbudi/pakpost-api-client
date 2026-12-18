import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync,deflateRawSync,gzipSync} from 'node:zlib';
import {packLibrarySource} from '../../scripts/pack-sandbox-library.mjs';
import {decodeLibrarySource,createLibrarySourceReader,MAX_LIBRARY_BYTES} from '../../src/features/requests/services/sandboxLibraryCodec.js';
import {formatResponsePreview,needsDeferredPreview,requestResponseView,MAX_PRETTY_RESPONSE} from '../../src/features/requests/services/requestResponseView.js';
import {startResponsePreview} from '../../src/features/requests/services/responsePreviewTask.js';
import {createCollectionTreeCache} from '../../src/features/collections/services/localCollections.js';

test('packed trusted source round trips unicode, retains small sources and bounds output',()=>{
  const source='// café 日本語 😀\n'.repeat(4000),packed=packLibrarySource(source);
  assert.equal(typeof packed,'object');assert.equal(decodeLibrarySource(packed,inflateRawSync),source);
  assert.ok(gzipSync(JSON.stringify(packed)).length<=gzipSync(JSON.stringify(source)).length*1.08);
  assert.equal(packLibrarySource('x'),'x');
  assert.throws(()=>decodeLibrarySource({...packed,size:MAX_LIBRARY_BYTES+1},inflateRawSync));
  assert.throws(()=>decodeLibrarySource({...packed,size:packed.size+1},inflateRawSync));
});
test('library reader is lazy, caches only catalog keys and rejects expired requests',()=>{
  let count=0,clock=0;const packed={size:24000,block:deflateRawSync('abc'.repeat(8000)).toString('base64')};
  const reader=createLibrarySourceReader({moment:packed},'crypto',data=>{count++;return inflateRawSync(data);},{deadline:10,now:()=>clock,maxReads:5});
  assert.equal(count,0);assert.equal(reader('constructor'),undefined);assert.equal(reader('moment'),'abc'.repeat(8000));assert.equal(reader('moment'),'abc'.repeat(8000));assert.equal(count,1);assert.equal(reader('crypto-js'),'crypto');clock=11;assert.equal(reader('moment'),undefined);
  assert.equal(createLibrarySourceReader({a:'a'},'',inflateRawSync,{maxReads:0})('a'),undefined);
});
test('response preview preserves duplicate keys and exact numbers and bounds expansion',()=>{
  const body='{"id":9007199254740993,"id":7}';const pretty=formatResponsePreview(body);
  assert.match(pretty,/9007199254740993/);assert.equal(pretty.match(/"id"/g).length,2);
  const deep='['.repeat(3000)+'0'+']'.repeat(3000);assert.equal(formatResponsePreview(deep),deep);
  const large=' '.repeat(140000)+body;assert.equal(needsDeferredPreview({body:large},'body',true),true);assert.equal(needsDeferredPreview({body:large,isBinary:true},'body',true),false);
  assert.equal(requestResponseView({body},'analysis',true).responseText,'');assert.equal(requestResponseView({body,isBinary:true},'body',true).responseText,body);
});
test('response worker cancellation and error paths do not publish stale or excessive output',()=>{
  let terminated=0;const worker={terminate(){terminated++;},postMessage(){}};const results=[];
  const stop=startResponsePreview('{}',v=>results.push(v),{createWorker:()=>worker});const late=worker.onmessage;stop();late({data:{text:'late'}});assert.equal(worker.onmessage,null);assert.deepEqual(results,[]);assert.equal(terminated,1);
  startResponsePreview('{}',v=>results.push(v),{createWorker:()=>worker});worker.onmessage({data:{text:'x'.repeat(MAX_PRETTY_RESPONSE+1)}});assert.deepEqual(results,[null]);assert.equal(terminated,2);
});
test('collection cache preserves identity on UI updates and invalidates changed input',()=>{
  const requests=[{id:'a',name:'Alpha',folderPath:[]},{id:'b',name:'Beta',folderPath:[]}],docs={};const cache=createCollectionTreeCache();
  assert.strictEqual(cache(requests,docs),cache(requests,docs));assert.strictEqual(cache(requests,docs,'alpha'),cache(requests,docs,' ALPHA '));assert.notStrictEqual(cache(requests,docs,'beta'),cache(requests,docs,'alpha'));assert.notStrictEqual(cache(requests,docs),cache(requests.slice(),docs));
});
