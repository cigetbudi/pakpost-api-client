import test from 'node:test';
import assert from 'node:assert/strict';
import {toPostmanUrl} from '../../src/features/requests/services/postmanUrl.js';
import {formatPostmanResponse,postmanExampleLabel,postmanResponseCode,postmanResponseStatus} from '../../src/features/import-export/services/postmanResponseFormat.js';

test('structured URL preserves base variable, duplicate query keys, disabled rows and fragment',()=>{
  const url=toPostmanUrl('{{baseUrl}}/v1/check?q=a&q=b#part',[{key:'token',value:'{{token}}'},{key:'skip',value:'x',enabled:false}]);
  assert.equal(url.raw,'{{baseUrl}}/v1/check?q=a&q=b&token={{token}}#part');
  assert.deepEqual(url.host,['{{baseUrl}}']);assert.deepEqual(url.path,['v1','check']);
  assert.deepEqual(url.query.map(q=>[q.key,q.value]),[['q','a'],['q','b'],['token','{{token}}'],['skip','x']]);
  assert.equal(url.query.at(-1).disabled,true);assert.equal(url.hash,'part');
});
test('literal hosts and ports including IPv6 and templated protocol',()=>{
  const url=toPostmanUrl('https://api.example.test:8443/a/b/');
  assert.equal(url.protocol,'https');assert.deepEqual(url.host,['api','example','test']);assert.equal(url.port,'8443');assert.deepEqual(url.path,['a','b','']);
  const ipv6=toPostmanUrl('http://[::1]:8080/x');assert.deepEqual(ipv6.host,['[::1]']);assert.equal(ipv6.port,'8080');
  assert.deepEqual(toPostmanUrl('{{scheme}}://{{api.host}}/x').host,['{{api.host}}']);
});
test('JSON formatting preserves numeric lexemes, duplicate fields, escapes and strings',()=>{
  const raw=String.raw`{"id":900719925474099312345,"a":1e+20,"a":2,"text":"a, {\"b\"}\n"}`;
  const result=formatPostmanResponse(raw,'application/json');
  assert.equal(result.language,'json');assert.match(result.body,/\n  "id": 900719925474099312345,/);assert.match(result.body,/"a": 1e\+20/);
  assert.equal((result.body.match(/"a":/g)||[]).length,2);assert.deepEqual(JSON.parse(result.body),JSON.parse(raw));
  assert.equal(formatPostmanResponse('{}','application/json').body,'{}');
});
test('non-JSON and invalid JSON retain the original body',()=>{
  assert.deepEqual(formatPostmanResponse('<root/>','application/xml'),{body:'<root/>',language:'xml'});
  assert.deepEqual(formatPostmanResponse('{invalid','application/json'),{body:'{invalid',language:'json'});
  assert.equal(formatPostmanResponse('{"ok":true}','text/plain').language,'json');
});
test('Postman response code remains numeric and export label is stable',()=>{
  assert.equal(postmanResponseCode('422 Unprocessable Entity'),422);assert.equal(postmanResponseCode(undefined,'200 OK'),200);
  assert.equal(postmanResponseCode(undefined,'Unknown'),0);assert.equal(postmanResponseStatus(422,''),'Unprocessable Entity');
  assert.equal(postmanResponseStatus(200,'200 OK'),'OK');assert.equal(postmanExampleLabel(422,'Failed'),'[422] Failed');
  assert.equal(postmanExampleLabel(422,'[422] Failed'),'[422] Failed');assert.equal(postmanExampleLabel(0,'Unknown'),'Unknown');
});
