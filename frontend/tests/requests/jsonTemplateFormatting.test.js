import test from 'node:test';
import assert from 'node:assert/strict';
import {formatSource,syntaxProblem} from '../../src/features/requests/services/requestSourceFormatting.js';
import {maskJsonTemplate} from '../../src/features/requests/services/jsonFormatting.js';

test('request template beautify preserves quoted and bare runtime variables',async()=>{
  const source='{"transactionId":"{{TRX_ID}}","amount":{{AMOUNT}},"accessToken":"{{ACCESS_TOKEN}}","nested":[{{ $randomInt }},<<AMOUNT>>],"precise":9007199254740993123456}';
  const formatted=await formatSource(source,'json',{template:true});
  assert.match(formatted,/"amount": \{\{AMOUNT\}\},\n  "accessToken"/);
  assert.ok(formatted.includes('{{ $randomInt }}'));
  assert.ok(formatted.includes('<<AMOUNT>>'));
  assert.ok(formatted.includes('9007199254740993123456'));
  assert.equal(await formatSource(formatted,'json',{template:true}),formatted);
  assert.equal(syntaxProblem(formatted,'json'),null);
  await assert.rejects(formatSource(source,'json'));
});
test('mask keeps offsets, strings and newlines; invalid templates remain invalid',async()=>{
  const source='{"a":{{\n AMOUNT\n}},"b":"{{AMOUNT}}"}';
  const shadow=maskJsonTemplate(source);
  assert.equal(shadow.length,source.length);
  assert.equal(shadow.split('\n').length,source.split('\n').length);
  assert.deepEqual(JSON.parse(shadow),{a:0,b:'{{AMOUNT}}'});
  for(const bad of ['{"a":{{AMOUNT}} "b":1}','{"a":1{{AMOUNT}}}','{"a":{{AMOUNT}}2}','{"a":{{AMOUNT}} ,}','{"a":{{MISSING}','{ {{KEY}}:1}']){
    assert.ok(syntaxProblem(bad,'json'),bad);
    await assert.rejects(formatSource(bad,'json',{template:true}));
  }
});
