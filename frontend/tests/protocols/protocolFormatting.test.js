import test from 'node:test';
import assert from 'node:assert/strict';
import {formatProtocolSource} from '../../src/features/protocols/protocolFormatting.js';
import {toggleLineComment} from '../../src/features/requests/services/commentEditing.js';

test('protocol JSON formatting preserves templates, duplicate keys and exact number tokens',async()=>{
  const original='{"id":12345678901234567890,"id":2,"arg":{{value}},"text":"a  b"}';
  const formatted=await formatProtocolSource(original,'json');
  assert.equal(formatted,'{\n  "id": 12345678901234567890,\n  "id": 2,\n  "arg": {{value}},\n  "text": "a  b"\n}');
  await assert.rejects(formatProtocolSource('{oops','json'));
  await assert.rejects(formatProtocolSource(original,'json',original.length));
  await assert.rejects(formatProtocolSource('0a01ff','hex'));
});
test('GraphQL parser formats operations and rejects invalid syntax',async()=>{
  const query='query GetUser{user{id name}}';
  assert.equal(await formatProtocolSource(query,'graphql'),'query GetUser {\n  user {\n    id\n    name\n  }\n}\n');
  assert.match(await formatProtocolSource('subscription S{ping}','graphql'),/subscription S \{\n  ping\n\}/);
  await assert.rejects(formatProtocolSource('query {','graphql'));
  await assert.rejects(formatProtocolSource(query,'graphql',query.length));
});
test('GraphQL uses hash line comments and restores commented source',()=>{
  for(const [text,expected] of [['  user { id }',{from:2,insert:'# '}],['  # user { id }',{from:2,to:4,insert:''}]]){
    let changes;const line={number:1,from:0,text};const view={state:{selection:{ranges:[{from:0,to:0}]},doc:{lineAt:()=>line,line:()=>line}},dispatch:tx=>{changes=tx.changes;}};
    assert.equal(toggleLineComment(view,'graphql'),true);assert.deepEqual(changes,[expected]);
  }
});
