import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash,webcrypto} from 'node:crypto';
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core';
import releaseVariant from '@jitl/quickjs-singlefile-browser-release-sync';
import {installSandboxRandom} from '../../src/features/requests/services/sandboxRandom.js';
import {installSandboxWebApis} from '../../src/features/requests/services/sandboxWebApis.js';
import {settleSandboxPromise} from '../../src/features/requests/services/sandboxPromise.js';
import {parseScriptOutput} from '../../src/features/requests/services/sandboxLimits.js';
import {composeCollectionScript} from '../../src/features/collections/services/collectionScripts.js';
import {buildScript,signingScript,checkSignature,legacySigningScript,checkLegacySignature} from './sandboxWebApis.fixture.js';

const require=createRequire(import.meta.url);
const library=readFileSync(require.resolve('crypto-js/crypto-js.js'),'utf8');
const QuickJS=await newQuickJSWASMModuleFromVariant(releaseVariant);
function execute(code,input,limit=3500){
  const runtime=QuickJS.newRuntime();
  runtime.setMemoryLimit(48*1024*1024);runtime.setMaxStackSize(1024*1024);
  const deadline=Date.now()+3500;let activeDeadline=deadline;
  runtime.setInterruptHandler(()=>Date.now()>activeDeadline);
  const ctx=runtime.newContext();
  const unwrap=result=>{
    if(result.error){try{throw Error(JSON.stringify(ctx.dump(result.error)));}finally{result.error.dispose();}}
    return result.value;
  };
  try{
    installSandboxWebApis(ctx,deadline);installSandboxRandom(ctx,webcrypto);
    unwrap(ctx.evalCode(library,'crypto-js.js')).dispose();
    activeDeadline=Date.now()+limit;
    const {source}=buildScript(code,input);
    const promise=unwrap(ctx.evalCode(source,'pakpost-script.js'));
    const result=unwrap(settleSandboxPromise(ctx,runtime,promise,activeDeadline));
    try{return parseScriptOutput(ctx.getString(result));}finally{result.dispose();}
  }finally{ctx.dispose();runtime.dispose();}
}
test('QuickJS WASM runs original-style HMAC pre-request and awaits request-level headers',()=>{
  const {code}=composeCollectionScript(signingScript,`const value=await Promise.resolve(pm.environment.get('signature'));pm.request.headers.upsert({key:'X-Copy',value});`);
  const output=execute(code);checkSignature(output);assert.equal(output.requestHeaderOverrides['X-Copy'],output.environmentVariables.signature);
});
test('QuickJS WASM crypto, URL, encoding, and asynchronous post-response assertions',()=>{
  const output=execute(`const url=new URL('/api/v1?q=hi+there','https://example.test');const bytes=new TextEncoder().encode('café 🔑');const hash=await crypto.subtle.digest('SHA-256',bytes);pm.variables.set('digest',btoa(String.fromCharCode(...new Uint8Array(hash))));pm.variables.set('decoded',new TextDecoder().decode(bytes));pm.variables.set('query',url.searchParams.get('q'));pm.test('async ok',async()=>{await Promise.resolve();pm.expect(pm.response.code).to.equal(200);});pm.test('async bad',async()=>{await Promise.resolve();throw Error('failed');});pm.variables.set('isolated',typeof fetch+':'+typeof process+':'+typeof __pakpostWebUtility);`,{phase:'post',response:{statusCode:200,body:'{}'}});
  assert.equal(output.scriptFault,null,JSON.stringify(output.scriptFault));assert.equal(output.localVariables.digest,createHash('sha256').update('café 🔑').digest('base64'));assert.equal(output.localVariables.decoded,'café 🔑');assert.equal(output.localVariables.query,'hi there');assert.equal(output.localVariables.isolated,'undefined:undefined:undefined');assert.deepEqual(output.tests.map(x=>x.passed),[true,false]);
});
test('QuickJS WASM rejects awaited errors and unresolved promises, and stops infinite async jobs',()=>{
  const rejected=execute('await Promise.reject(new Error("expected rejection"));');assert.equal(rejected.scriptFault.message,'expected rejection');
  assert.throws(()=>execute('await new Promise(()=>{});'),/did not settle/);
  assert.throws(()=>execute('await Promise.resolve();while(true){await Promise.resolve();}',{},150),/timed out|job limit|interrupted/i);
  assert.throws(()=>execute('await Promise.resolve();while(true){}',{},150),/timed out|interrupted/i);
});

test('QuickJS WASM runs the original legacy request HMAC script using bundled CryptoJS',()=>{
  checkLegacySignature(execute(legacySigningScript));
  checkLegacySignature(execute(legacySigningScript,{request:{method:'GET',url:{raw:'https://example.test/api/withdrawal?debug=1'},body:null,headers:{}}}),'GET','');
});

test('QuickJS WASM supports the original string signing helper with modern URL object',()=>{
  checkLegacySignature(execute(legacySigningScript.replace("request['url']",'pm.request.url')));
});

// Exercise the actual QuickJS deferred-promise boundary, not just a Node VM.
test('QuickJS WASM native crypto, timer, HTTP callback and deferred promise lifecycle',async()=>{
  const {createAsyncOperations,installSandboxAsyncBridge}=await import('../../src/features/requests/services/sandboxAsyncBridge.js');
  const {settleSandboxAsyncPromise}=await import('../../src/features/requests/services/sandboxPromise.js');
  const runtime=QuickJS.newRuntime();runtime.setMemoryLimit(48*1024*1024);runtime.setMaxStackSize(1024*1024);
  const deadline=Date.now()+3500;runtime.setInterruptHandler(()=>Date.now()>deadline);
  const ctx=runtime.newContext();let bridge;
  const unwrap=result=>{if(result.error){try{throw Error(JSON.stringify(ctx.dump(result.error)));}finally{result.error.dispose();}}return result.value;};
  try{
    installSandboxWebApis(ctx,deadline);
    bridge=installSandboxAsyncBridge(ctx,createAsyncOperations({hostCrypto:webcrypto,deadline,sendRequest:async()=>({statusCode:200,body:'{"ok":true}',headers:{},elapsedMs:1})}));
    installSandboxRandom(ctx,webcrypto,true);unwrap(ctx.evalCode(library,'crypto-js.js')).dispose();
    const code=signingScript+`\nconst k=await crypto.subtle.generateKey({name:'AES-GCM',length:128},false,['encrypt','decrypt']);const iv=new Uint8Array(12);const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new Uint8Array([1,2]));const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},k,encrypted);pm.variables.set('aes',Array.from(new Uint8Array(plain)).join(','));pm.sendRequest('https://example.test/echo',(err,res)=>{if(err)throw err;pm.variables.set('http',res.code)});setTimeout(()=>pm.variables.set('timer','done'),10);`;
    const h=unwrap(ctx.evalCode(buildScript(code).source,'pakpost-script.js'));
    const result=unwrap(await settleSandboxAsyncPromise(ctx,runtime,h,deadline,bridge.pending));
    try{const data=parseScriptOutput(ctx.getString(result));checkSignature(data);assert.equal(data.localVariables.aes,'1,2');assert.equal(data.localVariables.http,'200');assert.equal(data.localVariables.timer,'done');}finally{result.dispose();}
  }finally{bridge?.close();ctx.dispose();runtime.dispose();}
});

// Phase 2 needs actual WASM as well as the Node fixture: bridge, request mutation,
// crypto-js hash and static visualization output are exercised together.
test('QuickJS WASM Phase 2 cookie bridge, query mutation, Buffer and visualizer',async()=>{
  const {createAsyncOperations,installSandboxAsyncBridge}=await import('../../src/features/requests/services/sandboxAsyncBridge.js');
  const {settleSandboxAsyncPromise}=await import('../../src/features/requests/services/sandboxPromise.js');
  const {createNetworkSession}=await import('../../src/features/requests/services/networkSession.js');
  const {createScriptCookies}=await import('../../src/features/requests/services/scriptCookies.js');
  const network=createNetworkSession({mode:'native',scope:'local'});
  const api=createScriptCookies(network.cookieAccess({scope:'local'}),'https://example.test','https://example.test/api/withdrawal');
  const runtime=QuickJS.newRuntime();runtime.setMemoryLimit(48*1024*1024);runtime.setMaxStackSize(1024*1024);
  const deadline=Date.now()+3500;runtime.setInterruptHandler(()=>Date.now()>deadline);const ctx=runtime.newContext();let bridge;
  const unwrap=result=>{if(result.error){try{throw Error(JSON.stringify(ctx.dump(result.error)));}finally{result.error.dispose();}}return result.value;};
  try{
    installSandboxWebApis(ctx,deadline);bridge=installSandboxAsyncBridge(ctx,createAsyncOperations({hostCrypto:webcrypto,deadline,cookieOperation:api.call}));
    installSandboxRandom(ctx,webcrypto,true);unwrap(ctx.evalCode(library,'crypto-js.js')).dispose();
    const {source}=buildScript(`await pm.cookies.jar().set('example.test','sid','abc');pm.variables.set('cookie',pm.cookies.get('sid'));pm.request.url.query.remove('debug');pm.request.url.query.add({key:'q',value:'hello'});pm.variables.set('sha',require('crypto').createHash('sha256').update(Buffer.from('café')).digest('hex'));pm.visualizer.set('<p>{{name}}</p>',{name:'PakPost'});`,{cookieSnapshot:api.snapshot()});
    const h=unwrap(ctx.evalCode(source,'pakpost-script.js'));const result=unwrap(await settleSandboxAsyncPromise(ctx,runtime,h,deadline,bridge.pending));
    try{const data=parseScriptOutput(ctx.getString(result));assert.equal(data.scriptFault,null,JSON.stringify(data.scriptFault));assert.equal(data.localVariables.cookie,'abc');assert.equal(data.localVariables.sha,createHash('sha256').update('café').digest('hex'));assert.equal(data.requestQueryMutations.length,2);assert.deepEqual(data.visualization,{template:'<p>{{name}}</p>',data:{name:'PakPost'}});}finally{result.dispose();}
  }finally{bridge?.close();ctx.dispose();runtime.dispose();}
});
