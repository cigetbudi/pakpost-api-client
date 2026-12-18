import test from 'node:test';
import assert from 'node:assert/strict';
import {createAsyncOperations} from '../../src/features/requests/services/sandboxAsyncBridge.js';
import {scriptHttpCommand,scriptHttpResponse} from '../../src/features/requests/services/scriptHttpTransport.js';
import {dynamicVariableScope,dynamicScriptValues,dynamicValue} from '../../src/features/requests/services/dynamicVariables.js';
import {runSandbox} from '../../src/features/requests/services/runScript.js';
const call=(ops,name,...args)=>ops.call(JSON.stringify(['crypto',name,args])).then(JSON.parse);

test('native crypto concurrency is capped before dispatch, and slots are released',async()=>{
  const pending=[];
  const ops=createAsyncOperations({hostCrypto:{subtle:{digest:()=>new Promise(resolve=>pending.push(resolve))}}});
  const requests=Array.from({length:4},()=>call(ops,'digest','SHA-256',{$bytes:'aa'}));
  const denied=await call(ops,'digest','SHA-256',{$bytes:'aa'});
  assert.match(denied.error.message,/Concurrent crypto/);assert.equal(pending.length,4);
  pending.splice(0).forEach(resolve=>resolve(new ArrayBuffer(32)));await Promise.all(requests);
  const next=call(ops,'digest','SHA-256',{$bytes:'bb'});assert.equal(pending.length,1);pending[0](new ArrayBuffer(32));assert.equal((await next).value.$bytes.length,64);ops.close();
});
test('PBKDF2 cost includes derived blocks and cumulative work, not just iterations',async()=>{
  let calls=0;
  const ops=createAsyncOperations({hostCrypto:{subtle:{deriveBits:async()=>{calls++;return new ArrayBuffer(32);}}}});
  const algorithm={name:'PBKDF2',hash:'SHA-256',salt:{$bytes:'00'},iterations:1000000};
  assert.match((await call(ops,'deriveBits',algorithm,null,1024)).error.message,/work quota/);
  assert.ok((await call(ops,'deriveBits',algorithm,null,256)).value);
  assert.ok((await call(ops,'deriveBits',algorithm,null,256)).value);
  assert.match((await call(ops,'deriveBits',algorithm,null,256)).error.message,/work quota/);assert.equal(calls,2);ops.close();
});
test('oversized RSA JWK is rejected before native import',async()=>{
  let calls=0;const ops=createAsyncOperations({hostCrypto:{subtle:{importKey:async()=>{calls++;}}}});
  const r=await call(ops,'importKey','jwk',{kty:'RSA',n:'a'.repeat(684),e:'AQAB'},{name:'RSA-PSS',hash:'SHA-256'},false,['verify']);
  assert.match(r.error.message,/RSA modulus/);assert.equal(calls,0);ops.close();
});
test('oversized raw key material is rejected before native import',async()=>{
  let calls=0;const ops=createAsyncOperations({hostCrypto:{subtle:{importKey:async()=>{calls++;}}}});
  const r=await call(ops,'importKey','raw',{$bytes:'00'.repeat(65537)},{name:'HMAC',hash:'SHA-256'},false,['sign']);
  assert.match(r.error.message,/key input quota/);assert.equal(calls,0);ops.close();
});
test('host async bridge limits outstanding non-crypto operations',async()=>{
  const pending=[];const ops=createAsyncOperations({cookieOperation:()=>new Promise(resolve=>pending.push(resolve))});
  const request=JSON.stringify(['cookie','get','https://example.test','sid']);
  const calls=Array.from({length:32},()=>ops.call(request));
  assert.match(JSON.parse(await ops.call(request)).error.message,/Concurrent async/);assert.equal(pending.length,32);
  pending.forEach(resolve=>resolve(null));await Promise.all(calls);ops.close();
});
test('script HTTP boundaries enforce UTF-8 bytes, total headers, URL length and complete responses',()=>{
  const url='https://example.test/';const origin=new URL(url).origin;
  assert.throws(()=>scriptHttpCommand({url,header:{'Keep-Alive':'timeout=5'}},origin),/header/);
  assert.throws(()=>scriptHttpCommand({url,header:Object.fromEntries(Array.from({length:5},(_,i)=>['X-'+i,'a'.repeat(8000)]))},origin),/header/);
  assert.throws(()=>scriptHttpCommand({url,method:'POST',body:'é'.repeat(600000)},origin),/raw body/);
  assert.throws(()=>scriptHttpCommand({url:url+'a'.repeat(8192)},origin),/Invalid/);
  assert.throws(()=>scriptHttpResponse({body:'{}',truncated:true}),/unavailable/);
  assert.throws(()=>scriptHttpResponse({body:'é'.repeat(600000)}),/unavailable/);
  assert.equal(scriptHttpCommand({url,method:'POST',body:'café'},origin).body,'café');
});
test('dynamic snapshot is cached only within a scope and aliases remain stable',()=>{
  const scope=dynamicVariableScope();const shared=dynamicVariableScope({},scope);const a=dynamicScriptValues(scope);
  assert.equal(a,dynamicScriptValues(shared));assert.ok(Object.isFrozen(a));assert.equal(a.$guid,dynamicValue('$randomUUID',shared));
  assert.notEqual(a,dynamicScriptValues(dynamicVariableScope()));
});
test('cancelled worker cannot invoke a queued cookie mutation',async()=>{
  const original=globalThis.Worker;let instance,calls=0,terminated=0;
  globalThis.Worker=class{constructor(){instance=this;}postMessage(message){if(message.code)this.id=message.id;}terminate(){terminated++;}};
  try{
    const aborter=new AbortController();const result=runSandbox('test','pre',{},null,null,{},{},{},{},{},{signal:aborter.signal,cookieOperation:()=>calls++});
    const rejection=assert.rejects(result,/cancelled/);
    instance.onmessage({data:{id:instance.id,kind:'script-cookie',callId:1,args:['set','https://example.test','sid','test']}});
    aborter.abort();await rejection;await Promise.resolve();assert.equal(calls,0);assert.equal(terminated,1);
  }finally{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}
});
test('worker termination aborts in-flight transport capability',async()=>{
  const original=globalThis.Worker;let instance,operationSignal;
  globalThis.Worker=class{constructor(){instance=this;}postMessage(message){if(message.code)this.id=message.id;}terminate(){}};
  try{
    const aborter=new AbortController();const result=runSandbox('test','pre',{},null,null,{},{},{},{},{},{signal:aborter.signal,sendRequest:(_request,_active,signal)=>{operationSignal=signal;return new Promise(resolve=>signal.addEventListener('abort',()=>resolve({}),{once:true}));}});
    const rejection=assert.rejects(result,/cancelled/);
    instance.onmessage({data:{id:instance.id,kind:'script-http',callId:1,request:{url:'https://example.test'}}});await Promise.resolve();
    assert.ok(operationSignal);assert.equal(operationSignal.aborted,false);aborter.abort();await rejection;assert.equal(operationSignal.aborted,true);
  }finally{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}
});

test('expired phase rejects queued vault and cookie calls before side effects',async()=>{
  const original=globalThis.Worker,now=Date.now;let instance,calls=0;
  globalThis.Worker=class{constructor(){instance=this;}postMessage(message){if(message.code)this.id=message.id;}terminate(){}};
  try{
    const aborter=new AbortController();const result=runSandbox('test','pre',{},null,null,{},{},{},{},{},{signal:aborter.signal,cookieOperation:()=>calls++,vaultOperation:()=>calls++});
    const rejection=assert.rejects(result,/cancelled/);const start=now();Date.now=()=>start+4000;
    instance.onmessage({data:{id:instance.id,kind:'script-cookie',callId:1,args:['set','https://example.test','sid','test']}});
    instance.onmessage({data:{id:instance.id,kind:'script-vault',callId:2,args:['set','sid','test']}});
    await Promise.resolve();await Promise.resolve();assert.equal(calls,0);
    aborter.abort();await rejection;
  }finally{Date.now=now;if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}
});
