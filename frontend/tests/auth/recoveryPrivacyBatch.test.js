import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeRecoveryDraft} from '../../src/features/workspace/services/recoveryPrivacy.js';
const base={url:'https://user:literal-pass@example.test/a?custom=literal-key&keep=7#literal-fragment',authType:'apiKey',apiKeyName:'custom',apiKeyValue:'literal-key',basicUsername:'literal-user',basicPassword:'literal-password',bearerToken:'literal-token',rows:[{key:'Authorization',value:'Bearer literal-token'},{key:'X-Token',value:'{{token}}'},{key:'custom',value:'literal-key'}],params:[{key:'custom',value:'literal-key'}],formFields:[{key:'password',value:'literal-password'},{key:'file',fileBase64:'literal-file'}],body:'{"nested":{"password":"literal-password","count":3},"custom":"literal-key"}',result:{body:'literal-response'},prettyResponse:'literal-pretty',scriptLog:['literal-log'],scriptTests:[{error:'literal-error'}],scriptDiagnostic:{message:'literal-diagnostic'},scriptError:'literal-script-error',binaryFile:{name:'sample.bin',base64:'literal-bytes'},preScript:'console.log("authored")'};
test('both recovery stores can share one credential/output scrubber',()=>{
  const safe=sanitizeRecoveryDraft(base);
  assert.doesNotMatch(JSON.stringify(safe),/literal-/);
  assert.equal(safe.url,'https://example.test/a?custom=&keep=7');
  assert.deepEqual(JSON.parse(safe.body),{nested:{password:'',count:3},custom:''});
  assert.equal(safe.rows[1].value,'{{token}}');assert.equal(safe.preScript,base.preScript);assert.equal(safe.result,null);
  assert.equal(base.result.body,'literal-response');assert.equal(base.rows[0].value,'Bearer literal-token');
});
test('unresolved URL templates and non-JSON drafts are preserved without resolving secrets',()=>{
  const safe=sanitizeRecoveryDraft({url:'{{baseUrl}}/a?token=secret&x=2',body:'<xml>authored</xml>',bearerToken:'{{token}}'});
  assert.equal(safe.url,'{{baseUrl}}/a?token=&x=2');assert.equal(safe.body,'<xml>authored</xml>');assert.equal(safe.bearerToken,'{{token}}');
});
test('recovery scrub is idempotent and an empty fallback remains empty',()=>{
  const once=sanitizeRecoveryDraft(base);assert.deepEqual(sanitizeRecoveryDraft(once),once);assert.deepEqual(sanitizeRecoveryDraft({}),{});
});
