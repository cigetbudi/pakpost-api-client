import test from 'node:test';
import assert from 'node:assert/strict';
import {parseExample,writeExample} from '../../src/features/import-export/services/brunoNativeExamples.js';
const sample={name:'Success',description:'Captured response',request:{url:'https://example.invalid/login',method:'POST',body:{mode:'json',json:'{\n  "amount":12345678901234567890\n}'},headers:[{name:'Content-Type',value:'application/json',enabled:true}],params:[{name:'id',value:'42',enabled:false,type:'query'}]},response:{status:200,statusText:'OK',headers:[{name:'Content-Type',value:'application/json',enabled:true}],body:{type:'json',content:'{\n  "ok":true\n}'}}};
test('native example codec round-trips request, response and numeric lexemes without npm private modules',()=>{
  assert.deepEqual(parseExample(writeExample(sample)),sample);
});
test('native example codec preserves legacy marker and empty response',()=>{
  const legacy={...sample,name:'Legacy',description:'PakPost: original request unavailable',request:{...sample.request,body:{mode:'none'}},response:{...sample.response,status:204,statusText:'No Content',body:{type:'text',content:''}}};
  assert.deepEqual(parseExample(writeExample(legacy)),legacy);
});
test('native example codec rejects malformed blocks and unsupported delimiter rather than discarding examples',()=>{
  assert.throws(()=>parseExample('name: bad\nrequest: {\n}'),/malformed/);
  assert.throws(()=>writeExample({...sample,response:{...sample.response,body:{type:'text',content:"contains ''' delimiter"}}}),/malformed/);
});
