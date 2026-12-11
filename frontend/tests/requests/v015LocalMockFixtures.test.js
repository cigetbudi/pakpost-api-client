import test from 'node:test';
import assert from 'node:assert/strict';
import {mockPathFromUrl,localMockCandidates,buildLocalMockConfig} from '../../src/features/requests/services/localMockFixtures.js';
const e={id:'a',name:'Success',statusCode:200,contentType:'application/json',body:'{"ok":true}',headers:{'Set-Cookie':'secret'}};
const req={id:'req',name:'Check limit',method:'POST',url:'{{baseUrl}}/api/limit?test=1',responseExamples:[e,{...e,id:'b',name:'Bad request',statusCode:400,body:'{"error":true}'}]};
const candidates=localMockCandidates({requests:[req]});
const cfg=(extra={})=>buildLocalMockConfig({candidates,selected:{0:'0'},...extra});
test('derives path from absolute or templated base URL; never resolves secrets',()=>{
  assert.equal(mockPathFromUrl('https://api.example.test/a/b?token=secret'),'/a/b');
  assert.equal(mockPathFromUrl('{{baseUrl}}/api/limit?test=1'),'/api/limit');
  assert.equal(mockPathFromUrl('{{baseUrl}}'),'/');
  for(const url of ['https://user:secret@host.test/a','https://host.test/{{id}}','https://{{host}}/a','//evil.test','file:///etc/passwd','{{baseUrl}}/{{id}}'])assert.equal(mockPathFromUrl(url),'');
});
test('only explicit response fields are passed; headers never replayed',()=>{
  assert.deepEqual(cfg(),{port:0,delayMs:0,allowedOrigin:'',routes:[{method:'POST',path:'/api/limit',statusCode:200,contentType:'application/json',body:'{"ok":true}'}]});
  assert.equal(cfg({selected:{0:'1'}}).routes[0].statusCode,400);
  assert.equal(cfg({paths:{0:'/override'}}).routes[0].path,'/override');
  assert.throws(()=>cfg({selected:{}}),/Select at least one/);
});
test('rejects binary, truncated, oversized and invalid status fixtures',()=>{
  const bad=[{...e,isBinary:true},{...e,truncated:true},{...e,body:'é'.repeat(32001)},{...e,statusCode:101},{...e,statusCode:600}];
  assert.deepEqual(localMockCandidates({requests:[{...req,responseExamples:bad}]}),[]);
});
test('HTML and arbitrary content types become plain text; bodyless responses empty',()=>{
  const c=localMockCandidates({requests:[{...req,responseExamples:[{...e,contentType:'text/html',body:'<script>x</script>'},{...e,statusCode:204}]}]});
  assert.equal(c[0].examples[0].contentType,'text/plain; charset=utf-8');assert.equal(c[0].examples[1].body,'');
});
test('strict config validation and exact origin',()=>{
  assert.equal(cfg({port:'9090',delayMs:'100',allowedOrigin:'http://localhost:3000'}).port,9090);
  for(const allowedOrigin of ['*','null','http://localhost:3000/','https://x.test/path','https://u:p@x.test','file:///tmp'])assert.throws(()=>cfg({allowedOrigin}));
  for(const port of ['1','65536','abc','-1'])assert.throws(()=>cfg({port}));
  for(const delayMs of ['2001','-1','1.5',''])assert.throws(()=>cfg({delayMs}));
  for(const path of ['//bad','/a?b=c','/a#b','/a\r\nfoo','/{{id}}'])assert.throws(()=>cfg({paths:{0:path}}));
});
test('duplicate routes and route limit are rejected',()=>{
  const two=localMockCandidates({requests:[req,req]});assert.throws(()=>cfg({candidates:two,selected:{0:'0',1:'0'}}),/Duplicate/);
  const many=localMockCandidates({requests:Array.from({length:33},(_,i)=>({...req,url:`https://api.example.test/${i}`}))});
  assert.throws(()=>cfg({candidates:many,selected:Object.fromEntries(many.map(c=>[c.id,'0']))}),/32/);
});
