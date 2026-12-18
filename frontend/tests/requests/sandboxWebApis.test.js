import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash,createHmac,webcrypto} from 'node:crypto';
import {installSandboxWebApis,createWebUtilityBridge} from '../../src/features/requests/services/sandboxWebApis.js';
import {installSandboxRandom} from '../../src/features/requests/services/sandboxRandom.js';
import {settleSandboxPromise} from '../../src/features/requests/services/sandboxPromise.js';
import {parseScriptOutput} from '../../src/features/requests/services/sandboxLimits.js';
import {composeCollectionScript} from '../../src/features/collections/services/collectionScripts.js';
import {scriptDiagnostic} from '../../src/features/requests/services/scriptDiagnostics.js';
import {joinPortableScripts} from '../../src/features/import-export/services/portableScriptSource.js';

import {buildScript,signingScript,checkSignature,legacySigningScript,checkLegacySignature} from './sandboxWebApis.fixture.js';

// Node VM adapter for testing guest code without the external WASM dependency.
// The separate integration test uses the actual bundled CryptoJS + QuickJS.
function context(){
  const guest=vm.createContext({});
  const handle=value=>({value,dispose(){}});
  const adapter={global:guest,newFunction:(_name,fn)=>handle(raw=>fn(handle(raw)).value),newNumber:handle,newString:handle,typeof:h=>typeof h.value,getString:h=>h.value,setProp:(obj,key,h)=>{obj[key]=h.value;},evalCode:code=>({value:handle(vm.runInContext(code,guest))}),dump:h=>h.value};
  installSandboxWebApis(adapter,Date.now()+10000);
  installSandboxRandom(adapter,webcrypto);
  const toWords=buffer=>({words:Array.from({length:Math.ceil(buffer.length/4)},(_,i)=>{let n=0;for(let j=0;j<4;j++)n|=(buffer[i*4+j]??0)<<(24-j*8);return n;}),sigBytes:buffer.length});
  const fromWords=w=>typeof w==='string'?Buffer.from(w,'utf8'):Buffer.from(Array.from({length:w.sigBytes},(_,i)=>(w.words[i>>>2]>>>(24-(i%4)*8))&255));
  const crypto={lib:{WordArray:{create:(words,sigBytes)=>({words,sigBytes})}},enc:{Base64:{stringify:w=>fromWords(w).toString('base64')}}};
  for(const hash of ['sha1','sha256','sha384','sha512']){
    crypto[hash.toUpperCase()]=w=>toWords(createHash(hash).update(fromWords(w)).digest());
    crypto['Hmac'+hash.toUpperCase()]=(w,key)=>toWords(createHmac(hash,fromWords(key)).update(fromWords(w)).digest());
  }
  guest.CryptoJS=crypto;
  return guest;
}
async function run(code,input){return parseScriptOutput(await vm.runInContext(buildScript(code,input).source,context(),{timeout:1000}));}
test('actual guest wrapper runs the reported HMAC script with native-style API',async()=>checkSignature(await run(signingScript)));
test('collection and request async scripts share variables, helpers, ordering and header overrides',async()=>{
  const {code}=composeCollectionScript(signingScript,`const copied=await Promise.resolve(pm.environment.get('signature'));pm.variables.set('copied',copied);pm.request.headers.upsert({key:'X-Copy',value:copied});`);
  const result=await run(code);checkSignature(result);assert.equal(result.localVariables.copied,result.environmentVariables.signature);assert.equal(result.requestHeaderOverrides['X-Copy'],result.environmentVariables.signature);
});
test('imported merged hooks await ancestor scripts in order',async()=>{
  const result=await run(joinPortableScripts('const n=await Promise.resolve(1);pm.variables.set("n",n);','const n=await Promise.resolve(Number(pm.variables.get("n"))+1);pm.variables.set("n",n);'));
  assert.equal(result.scriptFault,null);assert.equal(result.localVariables.n,'2');
});
test('async post-response assertions settle in registration order and preserve scope',async()=>{
  const result=await run(`pm.test('async good',async()=>{await Promise.resolve();pm.environment.set('saved',pm.response.json().id);pm.expect(200).to.equal(pm.response.code)});pm.test('sync',()=>{});pm.test('async bad',async()=>{await Promise.resolve();throw Error('failed')});test('portable',async()=>{await Promise.resolve()});`,{phase:'post',response:{statusCode:200,body:'{"id":123}'}});
  assert.equal(result.scriptFault,null);assert.equal(result.environmentVariables.saved,'123');assert.deepEqual(result.tests.map(t=>[t.name,t.passed]),[['async good',true],['sync',true],['async bad',false],['portable',true]]);assert.equal(result.tests[2].error,'failed');
});
test('awaited rejection is a script diagnostic, not success',async()=>{
  const result=await run('await Promise.reject(new Error("synthetic rejected"));pm.variables.set("unreachable",true);');
  assert.equal(result.scriptFault.message,'synthetic rejected');assert.equal(result.localVariables.unreachable,undefined);
});
test('URL, live URLSearchParams, UTF-8, Base64 and secure UUID',async()=>{
  const code=`const u=new URL('../a%20b?x=1&x=2#z','https://example.test/api/v1/');const p=u.searchParams;p.append('hello','café +');p.set('x','3');pm.variables.set('href',u.href);pm.variables.set('path',u.pathname);u.search='?new=a+b';pm.variables.set('live',p.get('new'));const bytes=new TextEncoder().encode('café 🔑');pm.variables.set('decoded',new TextDecoder().decode(bytes));pm.variables.set('base64',btoa(String.fromCharCode(...bytes)));pm.variables.set('base64round',new TextDecoder().decode(Uint8Array.from(atob(pm.variables.get('base64')),c=>c.charCodeAt(0))));const d=new Uint8Array(4);pm.variables.set('into',JSON.stringify(new TextEncoder().encodeInto('a🔑',d)));pm.variables.set('uuid',crypto.randomUUID());`;
  const result=await run(code);assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));const v=result.localVariables;
  const u=new URL('../a%20b?x=1&x=2#z','https://example.test/api/v1/');u.searchParams.append('hello','café +');u.searchParams.set('x','3');assert.equal(v.href,u.href);assert.equal(v.path,u.pathname);assert.equal(v.live,'a b');assert.equal(v.decoded,'café 🔑');assert.equal(v.base64,Buffer.from('café 🔑').toString('base64'));assert.equal(v.base64round,v.decoded);assert.equal(v.into,'{"read":1,"written":1}');assert.match(v.uuid,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test('digest and HMAC verify with typed-array offsets and nonextractable key policy',async()=>{
  const result=await run(`const b=new Uint8Array([99,1,2,3,99]);const bytes=b.subarray(1,4);for(const hash of ['SHA-1','SHA-256','SHA-384','SHA-512']){const digest=await crypto.subtle.digest(hash,bytes);pm.variables.set(hash,btoa(String.fromCharCode(...new Uint8Array(digest))));}const k=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);const sig=await crypto.subtle.sign('HMAC',k,bytes);pm.variables.set('verified',await crypto.subtle.verify('HMAC',k,sig,bytes));pm.variables.set('wrong',await crypto.subtle.verify('HMAC',k,sig,new Uint8Array([4])));try{await crypto.subtle.exportKey('raw',k)}catch(e){pm.variables.set('exportError',e.name);}try{await crypto.subtle.digest('MD5',bytes)}catch(e){pm.variables.set('unsupported',e.name);}`);
  assert.equal(result.scriptFault,null);for(const hash of ['SHA-1','SHA-256','SHA-384','SHA-512'])assert.equal(result.localVariables[hash],createHash(hash.replace('-','').toLowerCase()).update(Buffer.from([1,2,3])).digest('base64'));
  assert.equal(result.localVariables.verified,'true');assert.equal(result.localVariables.wrong,'false');assert.equal(result.localVariables.exportError,'InvalidAccessError');assert.equal(result.localVariables.unsupported,'NotSupportedError');
});
test('web utility bridge is bounded and rejects arbitrary operations',()=>{
  const bridge=createWebUtilityBridge(Date.now()+10000);
  assert.match(JSON.parse(bridge(JSON.stringify(['fetch','https://example.test']))).error,/Unsupported/);
  assert.match(JSON.parse(bridge('x'.repeat(4*1024*1024+1))).error,/quota/);
  assert.match(JSON.parse(createWebUtilityBridge(Date.now()-1)('["btoa","a"]')).error,/quota/);
});
test('sandbox does not expose network, filesystem or bridge globals',async()=>{
  const result=await run(`pm.variables.set('globals',[typeof fetch,typeof process,typeof XMLHttpRequest,typeof WebSocket,typeof __pakpostWebUtility,typeof __pakpostRandomWord].join(','));try{require('fs')}catch(e){pm.variables.set('denied',true);}`);
  assert.equal(result.scriptFault,null);assert.equal(result.localVariables.globals,Array(6).fill('undefined').join(','));assert.equal(result.localVariables.denied,'true');
});
test('promise runner drains jobs, rejects unresolved and bounds job count',()=>{
  const h={dispose(){this.disposed=true;},dup(){return this;}};
  let steps=0;const state={getPromiseState:()=>steps?{type:'fulfilled',value:'done'}:{type:'pending'}};
  assert.deepEqual(settleSandboxPromise(state,{executePendingJobs(){steps++;return {value:1};}},h,Infinity),{value:'done'});assert.ok(h.disposed);
  assert.throws(()=>settleSandboxPromise({getPromiseState:()=>({type:'pending'})},{executePendingJobs:()=>({value:0})},h,Infinity),/did not settle/);
  assert.throws(()=>settleSandboxPromise({getPromiseState:()=>({type:'pending'})},{executePendingJobs:n=>({value:n})},h,Infinity),/job limit/);
  assert.throws(()=>settleSandboxPromise(state,{},h,Date.now()-1),/timed out/);
  assert.deepEqual(settleSandboxPromise({getPromiseState:()=>({type:'rejected',error:'failure'})},{},h,Infinity),{error:'failure'});
});
test('async wrapper syntax error retains source line mapping',()=>{
  const {source,sourceStartLine}=buildScript('const x=1;\nawait ;');
  assert.throws(()=>new vm.Script(source),/Unexpected token/);
  const issue=scriptDiagnostic({name:'SyntaxError',message:'unexpected token',stack:`at pakpost-script.js:${sourceStartLine+1}:7`},{code:'const x=1;\nawait ;',sourceStartLine});assert.equal(issue.line,2);
});

test('legacy Postman request and global CryptoJS run the original HMAC script',async()=>{
  checkLegacySignature(await run(legacySigningScript));
});
test('legacy request view resolves live scopes and preserves raw body whitespace',async()=>{
  const {code}=composeCollectionScript(`pm.variables.set('amount','456');pm.environment.set('baseUrl','https://example.test');`,legacySigningScript);
  checkLegacySignature(await run(code),'POST','{"amount":456,"note":"café"}');
  const result=await run(`pm.variables.set('x','abc');pm.variables.set('raw',request.data);pm.variables.set('url',request.url);pm.variables.set('method',request.method);pm.variables.set('header',request.headers['X-Test']);`,{request:{method:'post',url:{raw:'https://example.test/a?x={{x}}'},body:{mode:'raw',raw:' { "v": "<<x>>" }\n'},headers:{'X-Test':'{{x}}'}}});
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));
  assert.equal(result.localVariables.raw,' { "v": "abc" }\n');assert.equal(result.localVariables.url,'https://example.test/a?x=abc');assert.equal(result.localVariables.method,'POST');assert.equal(result.localVariables.header,'abc');
});
test('legacy GET has no data and post-response reads the actual sent body',async()=>{
  checkLegacySignature(await run(legacySigningScript,{request:{method:'GET',url:{raw:'https://example.test/api/withdrawal?debug=1'},body:null,headers:{}}}),'GET','');
  const result=await run(`pm.variables.set('raw',request.data);pm.variables.set('url',request.url);`,{phase:'post',request:{method:'POST',url:'https://example.test/api/withdrawal',body:'{"literal":"{{amount}}"}',headers:{}},response:{statusCode:200,body:'{}'}});
  assert.equal(result.scriptFault,null);assert.equal(result.localVariables.raw,'{"literal":"{{amount}}"}');assert.equal(result.localVariables.url,'https://example.test/api/withdrawal');
});

test('legacy signing helper also accepts modern URL object without explicit toString',async()=>{
  const code=legacySigningScript.replace("request['url']",'pm.request.url');
  checkLegacySignature(await run(code));
  const result=await run(`const u=pm.request.url;pm.variables.set('baseUrl','https://changed.test');pm.variables.set('matched',u.match(/changed[.]test/)[0]);pm.variables.set('query',u.substring(u.indexOf('?')+1));pm.variables.set('split',u.split('?')[0]);pm.variables.set('raw',u.raw);pm.variables.set('path',u.path.join('/'));pm.variables.set('string',u.toString());pm.variables.set('legacy',request.url);pm.variables.set('enumerable',Object.keys(u).join(','));`);
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));
  assert.deepEqual(result.localVariables,{baseUrl:'https://changed.test',matched:'changed.test',query:'debug=1',split:'https://changed.test/api/withdrawal',raw:'{{baseUrl}}/api/withdrawal?debug=1',path:'api/withdrawal',string:'{{baseUrl}}/api/withdrawal?debug=1',legacy:'https://changed.test/api/withdrawal?debug=1',enumerable:'raw,path'});
});
test('modern URL string helpers do not interpolate the already-sent URL in post phase',async()=>{
  const result=await run(`pm.variables.set('url',pm.request.url.split('?')[0]);pm.variables.set('query',pm.request.url.substring(pm.request.url.indexOf('?')+1));`,{phase:'post',request:{method:'POST',url:{raw:'https://example.test/a?q={{amount}}',path:['a']},headers:{},body:null},response:{statusCode:200,body:'{}'}});
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));assert.equal(result.localVariables.url,'https://example.test/a');assert.equal(result.localVariables.query,'q={{amount}}');
});

test('legacy response globals and assertions share the modern test list',async()=>{
  const r=await run(`tests['legacy status']=responseCode.code===200;tests['legacy header']=responseHeaders['Content-Type']==='application/json';tests['legacy body']=JSON.parse(responseBody).id===7;tests['legacy time']=responseTime===12;pm.test('modern',()=>{pm.response.to.have.header('content-type','application/json');pm.response.to.have.jsonBody('id',7);pm.expect([1,2]).to.have.members([2,1]);pm.expect({x:1}).to.have.keys('x');});`,{phase:'post',response:{statusCode:200,elapsedMs:12,body:'{"id":7}',headers:{'Content-Type':'application/json'}}});
  assert.equal(r.scriptFault,null);assert.equal(r.tests.length,5);assert.ok(r.tests.every(x=>x.passed));
});
test('session global scope is lowest priority and legacy API updates only global values',async()=>{
  const r=await run(`postman.setGlobalVariable('x','global');pm.globals.set('y','second');pm.variables.set('read',pm.variables.get('x'));pm.variables.set('global',postman.getGlobalVariable('x'));pm.environment.set('x','env');pm.variables.set('readEnv',pm.variables.get('x'));pm.variables.set('readY',pm.variables.replaceIn('{{y}}'));`,{collectionVariables:{x:'collection'}});
  assert.equal(r.scriptFault,null);assert.deepEqual(r.globalVariables,{x:'global',y:'second'});assert.equal(r.localVariables.read,'collection');assert.equal(r.localVariables.readEnv,'env');assert.equal(r.localVariables.readY,'second');
});
test('dynamic placeholders and raw body/header mutations are returned to transport',async()=>{
  const r=await run(`pm.request.body.update('{"id":"{{$guid}}"}');pm.request.headers.remove('X-Old');pm.request.headers.upsert({key:'X-New',value:pm.variables.replaceIn('{{$guid}}')});pm.variables.set('q',pm.request.url.query.get('debug'));`,{dynamicValues:{$guid:'test-id'}});
  assert.equal(r.scriptFault,null);assert.equal(r.requestBodyOverride,'{"id":"{{$guid}}"}');assert.deepEqual(r.requestHeaderRemovals,['x-old']);assert.equal(r.requestHeaderOverrides['X-New'],'test-id');assert.equal(r.localVariables.q,'1');
});
test('skip stops composed scripts and legacy setNextRequest emits a runner directive',async()=>{
  const r=await run(composeCollectionScript(`pm.execution.skipRequest();pm.variables.set('unreachable','1');`,`pm.variables.set('requestScript','1');`).code);
  assert.equal(r.scriptFault,null);assert.equal(r.skipRequest,true);assert.deepEqual(r.localVariables,{});
  const next=await run(`postman.setNextRequest('Next');`,{phase:'post'});assert.equal(next.nextRequest,'Next');
});

test('JSON Schema subset validates modern and legacy assertions, rejects unsupported keywords',async()=>{
  const r=await run(`const schema={type:'object',required:['id'],properties:{id:{type:'integer',minimum:1}},additionalProperties:false};pm.test('valid schema',()=>pm.response.to.have.jsonSchema(schema));pm.test('legacy schema',()=>pm.expect(tv4.validate({id:7},schema)).to.equal(true));pm.test('bad schema',()=>pm.response.to.have.jsonSchema({type:'array'}));pm.test('unsupported',()=>pm.response.to.have.jsonSchema({format:'email'}));`,{phase:'post',response:{statusCode:200,body:'{"id":7}'}});
  assert.equal(r.scriptFault,null);assert.deepEqual(r.tests.map(t=>t.passed),[true,true,false,false]);assert.match(r.tests[3].error,/Unsupported JSON Schema keyword/);
});
