import test from 'node:test';
import assert from 'node:assert/strict';
import {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName} from '../../src/features/import-export/services/exportFormats.js';
import {parseImportText} from '../../src/features/import-export/services/importExport.js';
import {maskInsomniaJson} from '../../src/features/import-export/services/insomniaCredentials.js';
import {parseInsomniaYaml} from '../../src/features/import-export/services/insomniaV5.js';
const sample={name:'Auth',method:'POST',url:'{{baseUrl}}/auth',format:'application/json',body:'{"username":"dummy-user","password":"dummy-pass","accountNumber":"1234567890123456","amount":10000000000000000001}',folderPath:['Auth'],rows:[],params:[],preScript:'console.log("pre")',responseExamples:[{id:'example1',name:'Success',statusCode:200,reasonPhrase:'OK',contentType:'application/json',headers:{'Content-Type':'application/json','Set-Cookie':'secret-cookie'},body:'{"accessToken":"dummy-token","accountNumber":"1234567890123456"}',requestSnapshot:{method:'POST',url:'{{baseUrl}}/auth',headers:{'Content-Type':'application/json'},bodyMode:'raw',contentType:'application/json',body:'{"username":"old-user","password":"old-pass","amount":1}',formFields:[]}},{id:'example2',name:'Failure',statusCode:400,reasonPhrase:'Bad Request',body:'{"error":"bad"}',contentType:'application/json'}]};
for(const format of ['insomnia','insomnia5'])test(`${format}: native example records round trip, mask credentials and retain business data`,()=>{
  const doc=exportCollectionByFormat([sample],{format,name:'Compatibility'});const serialized=JSON.stringify(doc);
  for(const secret of ['dummy-user','dummy-pass','dummy-token','old-user','old-pass','secret-cookie'])assert.ok(!serialized.includes(secret));
  assert.ok(serialized.includes('10000000000000000001'));assert.ok(serialized.includes('1234567890123456'));
  const imported=parseImportText(serialized),r=imported.requests[0];assert.equal(r.name,'Auth');assert.equal(r.url,sample.url);assert.deepEqual(r.folderPath,['Auth']);assert.equal(r.preScript,sample.preScript);assert.equal(r.format,'application/json');assert.equal(r.responseExamples.length,2);assert.equal(r.responseExamples[0].statusCode,200);assert.equal(r.responseExamples[0].name,'Success');assert.equal(r.responseExamples[0].requestSnapshot.method,'POST');assert.equal(r.responseExamples[1].statusCode,400);assert.equal(r.responseExamples[1].requestSnapshot,undefined);assert.equal(sample.body.includes('dummy-pass'),true);
  if(format==='insomnia5'){assert.equal(doc.type,'collection.insomnia.rest/5.0');assert.equal(doc.schema_version,'5.1');assert.equal(doc.collection[0].children[0].examples[0].response.statusCode,200);assert.match(exportFileName('Test',format),/insomnia_v5\.yaml$/);}else assert.equal(doc.resources.filter(x=>x._type==='example').length,2);
});
test('JSON credentials are masked without reserializing unrelated numeric lexemes or template values',()=>{
  assert.equal(maskInsomniaJson('{"Password":"secret","x":999999999999999999999,"x":2,"access_token":"{{AuthToken}}"}'),'{"Password":"{{REDACTED}}","x":999999999999999999999,"x":2,"access_token":"{{AuthToken}}"}');
  assert.equal(maskInsomniaJson('{"nested":{"UserName":"user"},"amount":3}'),'{"nested":{"UserName":"{{REDACTED}}"},"amount":3}');
});
test('form and auth redaction preserve noncredential values and explicit opt-in',()=>{
  const request={...sample,responseExamples:[],format:'application/x-www-form-urlencoded',formFields:[{key:'Username',value:'test-user'},{key:'Password',value:'test-pass'},{key:'MSISDN',value:'12345'}],authType:'basic',basicUsername:'basic-user',basicPassword:'basic-pass'};
  const doc=exportCollectionByFormat([request],{format:'insomnia5'});const r=doc.collection[0].children[0];assert.equal(r.body.params[0].value,'{{ _.REDACTED }}');assert.equal(r.body.params[2].value,'12345');assert.equal(r.authentication.username,'{{ _.REDACTED }}');
  const permitted=exportCollectionByFormat([request],{format:'insomnia5',includeSecrets:true});assert.equal(permitted.collection[0].children[0].body.params[1].value,'test-pass');
});
test('v5 environment round trip retains confidential flags and masks credential names',()=>{
  const doc=exportEnvironmentByFormat({name:'Dev',variables:[{key:'username',value:'dummy'},{key:'baseUrl',value:'https://example.invalid'},{key:'privateVar',value:'private',isSecret:true}]},{format:'insomnia5'});const rows=parseImportText(JSON.stringify(doc)).environments[0].variables;
  assert.equal(rows.find(x=>x.key==='username').value,'');assert.equal(rows.find(x=>x.key==='username').isSecret,true);assert.equal(rows.find(x=>x.key==='baseUrl').value,'https://example.invalid');assert.equal(rows.find(x=>x.key==='privateVar').isSecret,true);
});
test('native YAML loads HTTP requests; aliases and duplicate keys are refused',()=>{
  const yaml='type: collection.insomnia.rest/5.0\nschema_version: "5.1"\nname: Example\ncollection:\n  - name: Request\n    method: GET\n    url: https://example.invalid\n';
  assert.equal(parseImportText(yaml).requests[0].name,'Request');
  assert.throws(()=>parseInsomniaYaml(yaml+'name: duplicate\n'));
  assert.throws(()=>parseInsomniaYaml('type: collection.insomnia.rest/5.0\nname: &name Example\ncollection: *name\n'));
});
