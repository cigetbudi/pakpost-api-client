import test from 'node:test';
import assert from 'node:assert/strict';
import {formatJsonLossless} from '../../src/features/requests/services/jsonFormatting.js';
import {formatSource} from '../../src/features/requests/services/requestSourceFormatting.js';

test('beautifier preserves number precision, duplicate keys, escapes and original key order', async()=>{
  const source=String.raw`{"2":9007199254740993123456,"1":1e+09,"1":-0,"escaped":"\u0041\n\"","empty":{},"array":[[],{"s":"a , } [ : b"}]}`;
  const formatted=await formatSource(source,'json');
  assert.match(formatted,/9007199254740993123456/);
  assert.match(formatted,/1e\+09/);
  assert.match(formatted,/"1": -0/);
  assert.equal((formatted.match(/"1"/g)||[]).length,2);
  assert.ok(formatted.indexOf('"2"')<formatted.indexOf('"1"'));
  assert.ok(formatted.includes(String.raw`\u0041\n\"`));
  assert.ok(formatted.includes('a , } [ : b'));
  assert.equal(formatJsonLossless(formatted),formatted);
  assert.deepEqual(JSON.parse(formatted),JSON.parse(source));
});
test('beautifier preserves empty containers and rejects malformed JSON',()=>{
  assert.equal(formatJsonLossless('{ "a": [ ], "b": { } }'),'{\n  "a": [],\n  "b": {}\n}');
  assert.throws(()=>formatJsonLossless('{bad}'));
  assert.throws(()=>formatJsonLossless('{"x":1 // comment\n}'));
});
