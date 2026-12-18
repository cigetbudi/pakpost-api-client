import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionHistoryEntry} from '../../src/features/requests/services/sessionHistory.js';
import {sanitizeLocalHistory} from '../../src/features/requests/services/desktopHistoryRepository.js';
import {captureRequestExample} from '../../src/features/requests/services/requestExampleSnapshot.js';
const command={method:'POST',url:'https://example.test/pay?token=secret-value',headers:{Authorization:'Bearer test-secret','Content-Type':'application/json'},bodyMode:'raw',contentType:'application/json',body:'{"amount":100,"password":"secret-value"}'};
test('history captures actual request and response, not editor draft, and masks known credentials',()=>{
  const entry=createSessionHistoryEntry(command,{statusCode:200,reasonPhrase:'OK',elapsedMs:21,headers:{'Set-Cookie':'session=private-cookie'},body:'{"token":"secret-value","ok":true}',requestSnapshot:captureRequestExample(command)},{});
  assert.equal(JSON.parse(entry.payload.request.body).amount,100);
  assert.equal(JSON.parse(entry.payload.request.body).password,'[REDACTED]');
  assert.equal(entry.payload.response.headers['Set-Cookie'],'[REDACTED]');
  assert.equal(JSON.parse(entry.payload.response.body).token,'[REDACTED]');
  assert.doesNotMatch(JSON.stringify(entry),/test-secret|private-cookie|secret-value/);
  assert.deepEqual(Object.keys(sanitizeLocalHistory([entry])[0]),['method','url','status','elapsed']);
});
test('binary responses and file bytes are never added to history payload',()=>{
  const entry=createSessionHistoryEntry(command,{statusCode:200,elapsedMs:1,isBinary:true,body:'aGVsbG8=',requestSnapshot:captureRequestExample(command)},{});
  assert.equal(entry.payload.response.isBinary,true);assert.equal(entry.payload.response.body,'');
  assert.doesNotMatch(JSON.stringify(entry),/aGVsbG8=/);
});
test('invalid request snapshot does not fall back to an unredacted URL',()=>{
  const entry=createSessionHistoryEntry(command,{statusCode:200,body:'OK'},{});
  assert.equal(entry.payload.request,null);assert.doesNotMatch(entry.url,/secret-value/);
});
