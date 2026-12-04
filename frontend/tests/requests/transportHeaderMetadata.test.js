import test from 'node:test';
import assert from 'node:assert/strict';
import {estimatedBodyLength,targetAuthority,completeEffectiveHeaders} from '../../src/features/requests/services/transportHeaderMetadata.js';
import {generatedHeaderPreview} from '../../src/features/requests/services/generatedHeaders.js';
const find=(rows,key)=>rows.find(h=>h.key===key);
const preview=changes=>generatedHeaderPreview({method:'POST',format:'application/json',url:'https://{{DOMAIN}}:8443/private?token=private-token',body:'{"text":"é😀"}',variables:{DOMAIN:'example.test'},...changes}).generated;
test('preview resolves only authority; UTF8 body bytes differ from JS characters',()=>{
 const p=preview();assert.equal(find(p,'Host').value,'example.test:8443');assert.equal(find(p,'Content-Length').value,String(Buffer.byteLength('{"text":"é😀"}')));
 assert.match(find(p,'Host').description,/Estimated/);assert.doesNotMatch(JSON.stringify(p),/private|private-token|é😀/);
 assert.equal(targetAuthority('https://u:p@example.test'),null);assert.equal(targetAuthority('file:///tmp/file'),null);
 assert.equal(targetAuthority('https://[::1]:8080/path'),'[::1]:8080');
});
test('unresolved templates and unknown multipart sizes remain Auto, GET has no length',()=>{
 assert.equal(find(preview({variables:{},body:'{{BODY}}'}),'Host').value,'Auto');
 assert.equal(find(preview({body:'{{BODY}}'}),'Content-Length').value,'Auto');
 assert.equal(find(preview({format:'multipart/form-data'}),'Content-Length').value,'Auto');
 assert.equal(find(preview({method:'GET'}),'Content-Length'),undefined);
});
test('form encoding, base64 and invalid binary lengths',()=>{
 assert.equal(estimatedBodyLength({method:'POST',bodyMode:'urlencoded',formFields:[{key:'a',value:'é x'}]}),Buffer.byteLength('a=%C3%A9+x'));
 assert.equal(estimatedBodyLength({method:'POST',bodyMode:'binary',fileBase64:'AQIDBA=='}),4);
 assert.equal(estimatedBodyLength({method:'POST',bodyMode:'binary',fileBase64:'!!=='}),null);
 assert.equal(estimatedBodyLength({method:'POST',bodyMode:'multipart'}),null);
 assert.equal(estimatedBodyLength({method:'HEAD',bodyMode:'raw',body:'abc'}),null);
});
test('effective estimates use final command, never response echo; native prepared values take precedence',()=>{
 const explicit=[{key:'Authorization',value:'••••••••',source:'Authorization',masked:true}];
 const command={url:'https://example.test/final',method:'POST',bodyMode:'raw',body:'abc'};
 const response={headers:{Host:'forged'},preparedTransportHeaders:{'content-length':'17','content-type':'multipart/form-data; boundary=abc123','authorization':'secret','x-test':'secret'}};
 const native=completeEffectiveHeaders(explicit,command,response,'native');
 assert.equal(find(native,'Content-Length').value,'17');assert.equal(find(native,'Content-Length').source,'Native prepared');
 assert.equal(find(native,'Content-Type').value,'multipart/form-data; boundary=abc123');assert.equal(find(native,'Host').value,'example.test');
 assert.equal(find(native,'Host').source,'Estimated');assert.doesNotMatch(JSON.stringify(native),/forged|secret/);assert.equal(explicit.length,1);
 const browser=completeEffectiveHeaders(explicit,command,response,'browser');assert.equal(find(browser,'Content-Length').value,'3');assert.equal(find(browser,'Content-Length').source,'Estimated');assert.equal(find(browser,'Content-Type'),undefined);
});
test('explicit headers win; invalid native metadata ignored',()=>{
 const explicit=[{key:'content-length',value:'7',source:'Configured',masked:false}];
 const result=completeEffectiveHeaders(explicit,{method:'POST',bodyMode:'raw',body:'abcd',url:'https://example.test'},{preparedTransportHeaders:{'content-length':'4','content-type':'multipart/form-data; boundary=bad\nsecret','user-agent':'bad\nsecret'}},'native');
 assert.equal(result.filter(h=>h.key.toLowerCase()==='content-length').length,1);assert.equal(result[0].value,'7');assert.equal(find(result,'Content-Type'),undefined);assert.equal(find(result,'User-Agent'),undefined);
});
