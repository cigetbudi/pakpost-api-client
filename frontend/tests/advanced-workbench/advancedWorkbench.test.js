import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareJson,compareResponses,pointer,renderTemplate,makeCommand,planSuite,runSuite,planWorkflow,runWorkflow,assertion,securityFindings,graphqlSpec,compactResponse} from '../../src/features/advanced-workbench/engine.js';
import {appendMessage,createSseParser,readSse,openSocket} from '../../src/features/advanced-workbench/stream.js';
import {transform,jwtInspection} from '../../src/features/advanced-workbench/toolbox.js';
const req={method:'GET',url:'http://127.0.0.1:18890/echo',headers:{}};
const response=(body='{}',statusCode=200)=>({body,statusCode,headers:{},elapsedMs:10});
test('compare ignores specified pointer only, preserves types and array order, bounds changes',()=>{
  assert.deepEqual(compareJson({b:2,a:1},{a:1,b:2}).changes,[]);
  assert.deepEqual(compareJson({trace:1,a:['1',2]},{trace:2,a:[1,3]},['/trace']).changes.map(x=>x.path),['/a/0','/a/1']);
  assert.equal(compareJson({},Object.fromEntries(Array.from({length:300},(_,i)=>[i,i]))).limited,true);
  assert.deepEqual(pointer({'a/b':{'~':4}},'/a~1b/~0'),{found:true,value:4});
  assert.equal(pointer({},'/constructor').found,false);
});
test('response comparison rejects truncated and binary, case folds header names and supports raw text',()=>{
  assert.throws(()=>compareResponses({...response(),truncated:true},response()),/incomplete/);
  assert.equal(compareResponses(response('a'),response('b')).changes[0].kind,'text changed');
  assert.equal(compareResponses({...response(),headers:{'X-Test':'a'}},{...response(),headers:{'x-test':'a'}},[],true).headerDiff.changes.length,0);
  assert.equal(compareResponses(response(),response('{}',400)).statusEqual,false);
});
test('transport rejects unsafe schemes, embedded credentials, duplicate and restricted headers, unresolved variables',()=>{
  for(const url of ['file:///etc/passwd','http://u:p@host/','http://host/#fragment','{{missing}}'])assert.throws(()=>makeCommand({...req,url}));
  for(const headers of [{Cookie:'x'},{Host:'x'},{'X-A':'x','x-a':'y'},{'X-A':'x\r\ny'}])assert.throws(()=>makeCommand({...req,headers}));
  assert.equal(makeCommand({...req,url:'{{base}}/echo'},{base:'https://example.com'}).url,'https://example.com/echo');
  assert.throws(()=>renderTemplate('{{x}}'.repeat(100),{x:'a'.repeat(10000)}),/limit/);
});
test('no-code rules preserve strict typing and reject invalid inputs before suite dispatch',()=>{
  assert.equal(assertion(response('{"id":1}'),{source:'json',path:'/id',op:'equals',value:'1'}),false);
  assert.equal(assertion(response('{"id":1}'),{source:'json',path:'/id',op:'equals',value:1}),true);
  assert.equal(assertion(response(),{source:'time',op:'lt',value:20}),true);
  assert.throws(()=>planSuite(req,[{source:'json',path:'invalid',op:'exists'}],[{}],{}));
  assert.throws(()=>planSuite(req,[],Array(21).fill({}),{}));
  assert.throws(()=>planSuite({...req,method:'POST',body:'x'.repeat(200000)},[{source:'status',op:'equals',value:200}],Array(20).fill({}),{}),/budget/);
});
test('data-driven suite dispatches sequentially, stores only metadata, supports cancellation',async()=>{
  const commands=planSuite({...req,url:'http://localhost/{{id}}'},[{source:'status',op:'equals',value:200}],[{id:1},{id:2}],{});const seen=[];
  const report=await runSuite(commands,[{source:'status',op:'equals',value:200}],async command=>{seen.push(command.url);return response('{"secret":"do-not-store"}');});
  assert.deepEqual(seen,['http://localhost/1','http://localhost/2']);assert.equal(report.every(r=>r.passed),true);assert.ok(!JSON.stringify(report).includes('do-not-store'));
  const c=new AbortController();c.abort();await assert.rejects(runSuite(commands,[],()=>assert.fail('sent'),c.signal),/Cancelled/);
});
test('workflow extracts values, follows pass/fail branches, keeps destination fixed',async()=>{
  const plan=planWorkflow([{id:'auth',request:req,extract:{id:'/id'},next:'use'},{id:'use',request:{...req,method:'POST',body:'{"id":{{id}}}'},rules:[{source:'status',op:'equals',value:200}],onFail:'fallback',next:''},{id:'fallback',request:req}],{});
  const commands=[];const report=await runWorkflow(plan,{},async c=>{commands.push(c);return commands.length===1?response('{"id":42}'):commands.length===2?response('{}',400):response();});
  assert.deepEqual(report.map(r=>r.node),['auth','use','fallback']);assert.equal(commands[1].body,'{"id":42}');assert.equal(commands[1].url,req.url);
  assert.throws(()=>planWorkflow([{id:'x',request:{...req,url:'{{runtime}}'}}]),/Missing/);
});
test('workflow blocks write retries, unknown branches, caps loops and obeys cancellation',async()=>{
  assert.throws(()=>planWorkflow([{id:'a',request:{...req,method:'POST'},retry:1}]),/Retry/);
  assert.throws(()=>planWorkflow([{id:'a',request:req,next:'missing'}]),/branch/);
  const plan=planWorkflow([{id:'a',request:req,next:'a'}]);let count=0;
  await assert.rejects(runWorkflow(plan,{},async()=>{count++;return response();}),/step limit/);assert.equal(count,30);
  const c=new AbortController();await assert.rejects(runWorkflow(plan,{},async()=>{c.abort();return response();},c.signal),/Cancelled/);
});
test('passive inspector returns observations without sensitive values; response snapshot excludes cookie headers',()=>{
  const r=compactResponse({...response('{"access_token":"SECRET-123"}'),headers:{'Set-Cookie':'PRIVATE','Access-Control-Allow-Origin':'*'}});
  assert.equal(Object.hasOwn(r.headers,'Set-Cookie'),false);const output=JSON.stringify(securityFindings(r,'http://localhost/'));assert.match(output,/access_token/);assert.match(output,/Plain HTTP/);assert.ok(!output.includes('SECRET-123'));
});
test('toolbox UTF8 base64, HMAC known vector, SHA256, JWT expiration (not verification)',async()=>{
  const b64=await transform('base64-encode','Indonésia 😁');assert.equal(await transform('base64-decode',b64),'Indonésia 😁');
  assert.equal(await transform('hmac','The quick brown fox jumps over the lazy dog','key'),'97yD9DBThCSxMpjmqm+xQ+9NWaFJRhdZl0edvC0aPNg=');
  assert.equal(await transform('sha256','abc'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from('{"exp":1}').toString('base64url')+'.abc';assert.match(jwtInspection(token,2000).notes.join(' '),/Expired/);assert.match(jwtInspection(token).notes[0],/NOT verified/);
});
test('GraphQL request builds JSON query variables and operation',()=>{
  const spec=graphqlSpec('https://example.com/graphql','query A($id: ID!) { user(id:$id){id} }',{id:'1'},'A');const command=makeCommand(spec);assert.equal(command.method,'POST');assert.equal(JSON.parse(command.body).variables.id,'1');assert.equal(command.headers['Content-Type'],'application/json');
});
test('SSE parser handles split CRLF, multiline data, comments, event ID and rejects oversized lines',()=>{
  const events=[];const p=createSseParser(e=>events.push(e));p.push(': heartbeat\r');p.push('\nid: 7\r\nevent: update\r\ndata: one\r');p.push('\ndata: two\r\n\r\n');assert.deepEqual(events,[{id:'7',type:'update',data:'one\ntwo',retry:null}]);assert.throws(()=>p.push('x'.repeat(16385)),/limit/);
});
test('stream history stays bounded by count and total characters',()=>{
  let entries=[];for(let i=0;i<150;i++)entries=appendMessage(entries,{text:'x'.repeat(16384),direction:'IN'});assert.equal(entries.length,16);assert.equal(entries.reduce((a,e)=>a+e.text.length,0),262144);
});
test('SSE transport omits cookies, denies redirects and releases stream',async()=>{
  const events=[];const fetcher=async(url,init)=>{assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');assert.equal(init.headers['Last-Event-ID'],'4');return new Response('id: 5\ndata: hello\n\n',{headers:{'Content-Type':'text/event-stream'}});};
  await readSse('http://localhost/events',{lastId:'4',fetcher,onEvent:e=>events.push(e)});assert.equal(events[0].data,'hello');
  await assert.rejects(readSse('http://localhost/events',{fetcher:()=>new Response('invalid'),onEvent:()=>{}}),/text\/event-stream/);
});
test('WebSocket lifecycle closes on oversize and rejects send after close',()=>{
  let ws;class MockSocket{constructor(){ws=this;this.readyState=1;this.bufferedAmount=0;}send(v){this.sent=v;}close(){this.closed=true;}}
  const statuses=[],messages=[];const handle=openSocket('ws://localhost/ws',{Socket:MockSocket,onStatus:s=>statuses.push(s),onMessage:m=>messages.push(m)});ws.onopen();handle.send('ping');assert.equal(ws.sent,'ping');ws.onmessage({data:'pong'});assert.deepEqual(messages,['pong']);ws.onmessage({data:'x'.repeat(16385)});assert.equal(ws.closed,true);assert.throws(()=>handle.send('again'),/not connected/);assert.match(statuses.at(-1),/limit/);
});
test('new module is lazy loaded, scoped, and does not write persistent state',()=>{
  const view=readFileSync(new URL('../../src/app/components/WorkbenchView.jsx',import.meta.url),'utf8');const ui=readFileSync(new URL('../../src/features/advanced-workbench/AdvancedWorkbench.jsx',import.meta.url),'utf8');assert.match(view,/React\.lazy\(\(\)=>import\('\.\.\/\.\.\/features\/advanced-workbench/);assert.match(view,/compareCaptures\.scope===compareScope/);assert.match(ui,/task\.current\?\.abort\(\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage|\/api\/proxy/);
});
test('schema rules use only fixed guest code and no host capabilities',async()=>{
  const {evaluateRulesAsync}=await import('../../src/features/advanced-workbench/engine.js');
  const rule={source:'json',op:'schema',value:{type:'object',description:'";throw new Error(\'x\');//'}};
  const results=await evaluateRulesAsync(response('{"a":1}'),[rule],undefined,async(code,phase,vars,request,body,...rest)=>{assert.match(code,/JSON\.parse\(/);assert.equal(phase,'post');assert.deepEqual(vars,{});assert.deepEqual(request,{});assert.equal(body.body,'{"a":1}');assert.deepEqual(Object.keys(rest.at(-1)),['signal']);return {tests:[{name:'schema-0',passed:true}]};});assert.deepEqual(results,[{index:0,passed:true}]);
});

test('response compare does not round exact decimal tokens or silently collapse duplicate JSON keys',()=>{assert.deepEqual(compareResponses(response('{"id":9007199254740992}'),response('{"id":9007199254740993}')).changes.map(x=>x.path),['/id']);assert.equal(compareResponses(response('{"id":1,"id":2}'),response('{"id":2}')).rawFallback,true);});

test('explicit configuration import validates type, limits and branches, without dispatch',async()=>{const {encodeConfiguration,decodeConfiguration}=await import('../../src/features/advanced-workbench/configuration.js');const draft={method:'GET',url:'http://localhost',headers:'{}',body:''};const rules=[{source:'status',op:'equals',path:'',expected:'200'}];const input={draft,rules,dataRows:'[{}]'};assert.deepEqual(decodeConfiguration(encodeConfiguration('tests',input),'tests'),input);assert.throws(()=>decodeConfiguration(encodeConfiguration('tests',input),'workflow'));const nodes=[{id:'step-1',request:draft,rules,extract:'{}',next:'step-2',onFail:'',retry:0,delay:0}];assert.throws(()=>decodeConfiguration(encodeConfiguration('workflow',{nodes}),'workflow'),/branch/);});
