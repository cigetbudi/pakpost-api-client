import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHmac,createHash,webcrypto} from 'node:crypto';
import {buildScript} from './sandboxWebApis.fixture.js';
import {createNetworkSession} from '../../src/features/requests/services/networkSession.js';
import {createScriptCookies} from '../../src/features/requests/services/scriptCookies.js';
import {createAsyncOperations} from '../../src/features/requests/services/sandboxAsyncBridge.js';
import {applyScriptRequest} from '../../src/features/requests/services/applyScriptRequest.js';
import {postmanRequestSnapshot} from '../../src/features/requests/services/postmanCompat.js';
import {parseScriptOutput} from '../../src/features/requests/services/sandboxLimits.js';
import {renderVisualizerTemplate,rememberVisualization,readVisualization} from '../../src/features/requests/services/scriptVisualizer.js';
const words=bytes=>({words:Array.from({length:Math.ceil(bytes.length/4)},(_,i)=>[0,1,2,3].reduce((n,j)=>n|((bytes[i*4+j]||0)<<(24-j*8)),0)),sigBytes:bytes.length});
const bytes=w=>Buffer.from(Array.from({length:w.sigBytes},(_,i)=>(w.words[i>>>2]>>>(24-i%4*8))&255));
const cryptoJs={lib:{WordArray:{create:(words,sigBytes)=>({words,sigBytes})}},SHA256:w=>words(createHash('sha256').update(bytes(w)).digest()),HmacSHA256:(w,k)=>words(createHmac('sha256',bytes(k)).update(bytes(w)).digest())};
async function guest(code,input={},cookieOperation){const ops=createAsyncOperations({cookieOperation,deadline:Date.now()+10000});const ctx=vm.createContext({URL,URLSearchParams,TextEncoder,TextDecoder,btoa,atob,crypto:webcrypto,CryptoJS:cryptoJs,__pakpostAsyncBridge:ops.call});try{return parseScriptOutput(await vm.runInContext(buildScript(code,input).source,ctx,{timeout:1000}));}finally{ops.close();}}
test('script cookie operations use the same scoped jar as transport and accept await and callback',async()=>{
  const network=createNetworkSession({mode:'native',scope:'local'}),access=network.cookieAccess({scope:'local'}),url='https://example.test/api';const api=createScriptCookies(access,new URL(url).origin,url);
  const r=await guest(`const jar=pm.cookies.jar();await jar.set('example.test','sid','abc');pm.variables.set('read',pm.cookies.get('sid'));pm.variables.set('has',pm.cookies.has('sid'));jar.get('example.test','sid',(e,v)=>{if(e)throw e;pm.variables.set('callback',v);});`,{cookieSnapshot:api.snapshot()},api.call);
  assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.deepEqual(r.localVariables,{read:'abc',has:'true',callback:'abc'});
  const command={url,headers:{}};network.prepare(command);assert.equal(command.headers.Cookie,'sid=abc');
  const response=network.receive(command,{headers:{},setCookies:['server=xyz; Path=/; Secure; HttpOnly']},network.prepare(command));
  const post=await guest(`pm.test('response cookie',()=>pm.expect(responseCookies[0].value).to.eql('xyz'));const jar=pm.cookies.jar();pm.variables.set('visible',(await jar.getAll('https://example.test/api',{http:false})).map(x=>x.name).join(','));await jar.unset('example.test','sid');`,{phase:'post',response:{statusCode:200,body:'{}'},cookieSnapshot:api.snapshot(response)},api.call);
  assert.equal(post.scriptFault,null,JSON.stringify(post.scriptFault));assert.equal(post.tests[0].passed,true);assert.equal(post.localVariables.visible,'sid');assert.equal(network.jar.list().some(x=>x.name==='sid'),false);assert.equal(JSON.stringify(response).includes('xyz'),false);
});
test('cookie access denies unapproved origin, stale workspace, insecure overwrite and disabled jar',async()=>{
  let current=true;const n=createNetworkSession({mode:'native',scope:'workspace',workspaceId:'a',isCurrent:()=>current});const access=n.cookieAccess({scope:'workspace',workspaceId:'a'});const api=createScriptCookies(access,'https://a.test','https://a.test/');
  assert.throws(()=>api.call('set','https://evil.test','x','v'),/approved/);assert.throws(()=>api.call('set','https://a.test:444','x','v'),/approved/);assert.throws(()=>api.snapshot({},'https://evil.test/'),/approved/);
  assert.throws(()=>api.call('set','https://a.test','x','a; Secure'),/Invalid/);assert.throws(()=>n.cookieAccess({scope:'workspace',workspaceId:'b'}).list('https://a.test'),/unavailable/);
  const denied=await guest(`await pm.cookies.jar().set('https://a.test','x','y');`);assert.match(denied.scriptFault.message,/not authorized/);
  n.jar.setEnabled(false);assert.throws(()=>api.snapshot(),/unavailable/);n.jar.setEnabled(true);current=false;assert.throws(()=>api.snapshot(),/unavailable/);
});
test('query edits operate on URL and params tab, and preserve duplicate query keys',async()=>{
  const request=postmanRequestSnapshot({method:'GET',url:'https://example.test/api?remove=1&dup=a',params:[{key:'dup',value:'b'},{key:'tab',value:'old'}],format:'none'});
  const r=await guest(`pm.request.url.query.remove('remove');pm.request.url.query.upsert({key:'tab',value:'new'});pm.request.url.query.add({key:'dup',value:'c'});pm.variables.set('url',pm.request.url.toString());`,{request});assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));
  const command=applyScriptRequest({url:'https://example.test/api?remove=1&dup=a&dup=b&tab=old',headers:{},bodyMode:'none'},r,{});
  assert.deepEqual([...new URL(command.url).searchParams],[['dup','a'],['dup','b'],['tab','new'],['dup','c']]);assert.equal(r.localVariables.url,command.url);
});
test('urlencoded and multipart text mutations preserve existing file bytes and reject file mutation',async()=>{
  for(const [format,mode,key] of [['application/x-www-form-urlencoded','urlencoded','urlencoded'],['multipart/form-data','multipart','formdata']]){
    const request=postmanRequestSnapshot({method:'POST',url:'https://example.test',format,formFields:[{key:'amount',value:'1'},{key:'drop',value:'yes'}]});
    const r=await guest(`pm.request.body.${key}.upsert({key:'amount',value:'123'});pm.request.body.${key}.remove('drop');pm.request.body.${key}.add({key:'note',value:'café'});`,{request});assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));
    const file={key:'upload',fileName:'a.txt',base64:'YQ=='};const command=applyScriptRequest({bodyMode:mode,headers:{},formFields:[{key:'amount',value:'1'},{key:'drop',value:'yes'},...(mode==='multipart'?[file]:[])]},r,{});assert.equal(command.formFields.find(x=>x.key==='amount').value,'123');assert.equal(command.formFields.find(x=>x.key==='note').value,'café');assert.equal(command.formFields.some(x=>x.key==='drop'),false);if(mode==='multipart')assert.equal(command.formFields.find(x=>x.key==='upload'),file);
    if(mode==='multipart')assert.throws(()=>applyScriptRequest(command,{requestFormMutations:[{op:'remove',key:'upload'}]},{}),/file fields/);
  }
});
test('Node crypto and Buffer subset match native Node hash and encoding vectors',async()=>{
  const r=await guest(`const c=require('node:crypto');const b=Buffer.concat([Buffer.from('café'),Buffer.from('ff','hex')]);pm.variables.set('hex',b.toString('hex'));pm.variables.set('base64url',b.toString('base64url'));pm.variables.set('decoded',Buffer.from(b.toString('base64url'),'base64url').equals(b));pm.variables.set('hmac',c.createHmac('sha256','secret').update('café').update(Buffer.from('ff','hex')).digest('hex'));pm.variables.set('hash',c.createHash('sha256').update(b).digest('base64'));const n=Buffer.alloc(4);n.writeUInt32BE(1234);pm.variables.set('num',n.readUInt32BE());`);
  assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));const b=Buffer.concat([Buffer.from('café'),Buffer.from('ff','hex')]);assert.equal(r.localVariables.hex,b.toString('hex'));assert.equal(r.localVariables.base64url,b.toString('base64url'));assert.equal(r.localVariables.decoded,'true');assert.equal(r.localVariables.hmac,createHmac('sha256','secret').update(b).digest('hex'));assert.equal(r.localVariables.hash,createHash('sha256').update(b).digest('base64'));assert.equal(r.localVariables.num,'1234');
});
test('visualizer data is session only; bounded template escapes values and handles each/if',async()=>{
  const r=await guest(`pm.visualizer.set('<table>{{#each rows}}<tr><td>{{name}}</td></tr>{{else}}<tr><td>Empty</td></tr>{{/each}}</table>',{rows:[{name:'<img onerror=x>'}]});`,{phase:'post'});assert.equal(r.scriptFault,null,JSON.stringify(r.scriptFault));assert.equal(renderVisualizerTemplate(r.visualization.template,r.visualization.data),'<table><tr><td>&lt;img onerror=x&gt;</td></tr></table>');assert.equal(renderVisualizerTemplate('{{#if ok}}yes{{else}}no{{/if}}',{ok:false}),'no');assert.throws(()=>renderVisualizerTemplate('{{{name}}}',{name:'bad'}));assert.throws(()=>renderVisualizerTemplate('{{#each rows}}x{{/each}}',{rows:Array(501).fill(0)}),/quota/);const response={statusCode:200};rememberVisualization(response,r.visualization);assert.equal(readVisualization(response),r.visualization);assert.equal(JSON.stringify(response),'{"statusCode":200}');assert.equal(readVisualization({...response}),undefined);
});
