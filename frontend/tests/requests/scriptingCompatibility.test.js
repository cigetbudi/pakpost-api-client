import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHmac} from 'node:crypto';
import vm from 'node:vm';
import {createAsyncOperations} from '../../src/features/requests/services/sandboxAsyncBridge.js';
import {sandboxNativeCryptoGuest} from '../../src/features/requests/services/sandboxNativeCryptoGuest.js';
import {scriptHttpCommand,scriptHttpResponse} from '../../src/features/requests/services/scriptHttpTransport.js';
import {applyScriptRequest} from '../../src/features/requests/services/applyScriptRequest.js';
import {dynamicScriptValues,dynamicVariableScope} from '../../src/features/requests/services/dynamicVariables.js';
import {resolveVars} from '../../src/features/requests/services/requestVariableResolution.js';
import {buildScript} from './sandboxWebApis.fixture.js';
import {settleSandboxAsyncPromise} from '../../src/features/requests/services/sandboxPromise.js';

function guest(sendRequest){
  const operations=createAsyncOperations({hostCrypto:webcrypto,sendRequest,deadline:Date.now()+10000});
  const ctx=vm.createContext({__pakpostAsyncBridge:operations.call});
  vm.runInContext(`(function(nativeBridge){const getRandomValues=x=>x;${sandboxNativeCryptoGuest};globalThis.crypto={subtle};})(globalThis.__pakpostAsyncBridge);`,ctx);
  return {ctx,operations,async run(code,input){return JSON.parse(await vm.runInContext(buildScript(code,input).source,ctx,{timeout:1000}));}};
}
test('native WebCrypto bridge round trips AES-GCM and AES-CBC, checks HMAC and PBKDF2 known vectors',async()=>{
  const g=guest();try{
    const r=await g.run(`const bytes=new Uint8Array([1,2,3,4]);for(const name of ['AES-GCM','AES-CBC']){const k=await crypto.subtle.generateKey({name,length:128},false,['encrypt','decrypt']);const iv=new Uint8Array(name==='AES-GCM'?12:16);const encrypted=await crypto.subtle.encrypt({name,iv},k,bytes);const plain=await crypto.subtle.decrypt({name,iv},k,encrypted);pm.variables.set(name,Array.from(new Uint8Array(plain)).join(','));}
    const secret=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);const sig=await crypto.subtle.sign('HMAC',secret,bytes);pm.variables.set('hmac',Array.from(new Uint8Array(sig),x=>x.toString(16).padStart(2,'0')).join(''));
    const p=await crypto.subtle.importKey('raw',new Uint8Array([112,97,115,115,119,111,114,100]),'PBKDF2',false,['deriveBits']);const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new Uint8Array([115,97,108,116]),iterations:1},p,256);pm.variables.set('pbkdf2',Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''));`);
    assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.equal(r.localVariables['AES-GCM'],'1,2,3,4');assert.equal(r.localVariables['AES-CBC'],'1,2,3,4');assert.equal(r.localVariables.hmac,createHmac('sha256',Buffer.from([1,2,3,4])).update(Buffer.from([1,2,3,4])).digest('hex'));assert.equal(r.localVariables.pbkdf2,'120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
  }finally{g.operations.close();}
});
test('native bridge RSA and ECDSA sign/verify and HKDF round trip',async()=>{
  const g=guest();try{const r=await g.run(`const bytes=new Uint8Array([1,2,3]);for(const [name,options,signature] of [['RSA-PSS',{modulusLength:1024,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},{name:'RSA-PSS',saltLength:32}],['ECDSA',{namedCurve:'P-256'},{name:'ECDSA',hash:'SHA-256'}]]){const pair=await crypto.subtle.generateKey({name,...options},false,['sign','verify']);const sig=await crypto.subtle.sign(signature,pair.privateKey,bytes);pm.variables.set(name,await crypto.subtle.verify(signature,pair.publicKey,sig,bytes));}const key=await crypto.subtle.importKey('raw',bytes,'HKDF',false,['deriveBits']);const result=await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:bytes,info:bytes},key,128);pm.variables.set('hkdf',result.byteLength);`);assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.deepEqual(r.localVariables,{'RSA-PSS':'true','ECDSA':'true',hkdf:'16'});}finally{g.operations.close();}
});
test('async operations deny unauthorized HTTP, excessive PBKDF2 and unknown capability',async()=>{
  const ops=createAsyncOperations({hostCrypto:webcrypto});
  for(const args of [['http',{url:'https://example.test'}],['crypto','deriveBits',[{name:'PBKDF2',iterations:1000001},null,256]],['fetch','https://example.test']])assert.ok(JSON.parse(await ops.call(JSON.stringify(args))).error);
  ops.close();assert.ok(JSON.parse(await ops.call('["delay",0]')).error);
});
test('callback and await sendRequest, timer and done callback are tracked by guest wrapper',async()=>{
  const calls=[];const g=guest(async request=>{calls.push(request);return {statusCode:200,elapsedMs:1,headers:{},body:'{"id":7}'};});
  try{const r=await g.run(`const r=await pm.sendRequest({url:'{{baseUrl}}/echo',method:'POST',header:{'X-Test':'{{amount}}'},body:{mode:'raw',raw:'{"n":{{amount}}}'}});pm.environment.set('id',r.json().id);pm.sendRequest('{{baseUrl}}/echo',(error,response)=>{if(error)throw error;pm.variables.set('callback',response.code);});pm.test('done',done=>setTimeout(()=>{try{pm.expect(7).to.eql(r.json().id);done();}catch(e){done(e);}},5));let count=0;const timer=setInterval(()=>{if(++count===2){clearInterval(timer);pm.variables.set('timer',count);}},5);`);assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.equal(r.environmentVariables.id,'7');assert.equal(r.localVariables.callback,'200');assert.equal(r.localVariables.timer,'2');assert.equal(r.tests[0].passed,true);assert.equal(calls[0].header['X-Test'],'123');assert.equal(calls[0].body.raw,'{"n":123}');}finally{g.operations.close();}
});
test('script transport rejects cross origin, embedded credentials and transport headers',()=>{
  const origin='https://example.test';assert.throws(()=>scriptHttpCommand({url:'https://other.test'},origin),/approved/);assert.throws(()=>scriptHttpCommand({url:'https://a:b@example.test'},origin),/approved/);assert.throws(()=>scriptHttpCommand({url:origin,header:{Host:'other.test'}},origin),/header/);
  const c=scriptHttpCommand({url:origin+'/echo',method:'POST',header:{'Content-Type':'application/json'},body:{mode:'raw',raw:'{}'}},origin);assert.equal(c.body,'{}');assert.equal(c.contentType,'application/json');assert.equal(c.bodyMode,'raw');
  assert.deepEqual(scriptHttpResponse({statusCode:200,body:'{}',headers:{'Set-Cookie':'secret','X-Ok':'yes'}}).headers,{'X-Ok':'yes'});
});
test('script raw body and header mutations reach actual command; dynamic value stays stable',()=>{
  const vars=dynamicVariableScope({});const values=dynamicScriptValues(vars);const command={bodyMode:'raw',body:'{}',contentType:'application/json',headers:{'X-Old':'1'}};
  applyScriptRequest(command,{requestHeaderRemovals:['x-old'],requestHeaderOverrides:{'X-ID':'{{$guid}}'},requestBodyOverride:'{"id":"{{$guid}}"}'},vars);
  assert.equal(command.headers['X-Old'],undefined);assert.equal(command.headers['X-ID'],values.$guid);assert.equal(JSON.parse(command.body).id,values.$guid);assert.equal(resolveVars('{{$guid}}',vars).value,values.$guid);
});
test('async promise runner waits only while capability work is pending',async()=>{
  let count=0;const handle={dispose(){},dup(){return this;}};
  const result=await settleSandboxAsyncPromise({getPromiseState:()=>count>1?{type:'fulfilled',value:'ok'}:{type:'pending'}},{executePendingJobs:()=>({value:++count===1?0:1})},handle,Date.now()+100,()=>true);
  assert.equal(result.value,'ok');await assert.rejects(settleSandboxAsyncPromise({getPromiseState:()=>({type:'pending'})},{executePendingJobs:()=>({value:0})},handle,Date.now()+100,()=>false),/did not settle/);
});
