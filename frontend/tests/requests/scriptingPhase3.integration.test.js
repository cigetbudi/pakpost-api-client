import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {webcrypto,pbkdf2Sync,createHmac} from 'node:crypto';
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core';
import releaseVariant from '@jitl/quickjs-singlefile-browser-release-sync';
import {inflateSync} from 'fflate';
import {packLibrarySource} from '../../scripts/pack-sandbox-library.mjs';
import {createLibrarySourceReader} from '../../src/features/requests/services/sandboxLibraryCodec.js';
import {buildSandboxLibrarySources} from '../../scripts/sandbox-library-bundles.mjs';
import {installSandboxWebApis} from '../../src/features/requests/services/sandboxWebApis.js';
import {installSandboxRandom} from '../../src/features/requests/services/sandboxRandom.js';
import {createAsyncOperations,installSandboxAsyncBridge} from '../../src/features/requests/services/sandboxAsyncBridge.js';
import {settleSandboxAsyncPromise} from '../../src/features/requests/services/sandboxPromise.js';
import {parseScriptOutput} from '../../src/features/requests/services/sandboxLimits.js';
import {buildScript} from './sandboxWebApis.fixture.js';
const require=createRequire(import.meta.url);const cryptoSource=packLibrarySource(readFileSync(require.resolve('crypto-js/crypto-js.js'),'utf8'));
const packages=Object.fromEntries(Object.entries(await buildSandboxLibrarySources()).map(([key,source])=>[key,packLibrarySource(source)]));const manifest=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).dependencies;
const QuickJS=await newQuickJSWASMModuleFromVariant(releaseVariant);
async function execute(code,input={},options={}){
  const runtime=QuickJS.newRuntime();runtime.setMemoryLimit(48*1024*1024);runtime.setMaxStackSize(1024*1024);const deadline=Date.now()+3500;runtime.setInterruptHandler(()=>Date.now()>deadline);const ctx=runtime.newContext();let bridge;
  const unwrap=result=>{if(result.error){try{throw Error(JSON.stringify(ctx.dump(result.error)));}finally{result.error.dispose();}}return result.value;};
  try{
    installSandboxWebApis(ctx,deadline);bridge=installSandboxAsyncBridge(ctx,createAsyncOperations({hostCrypto:webcrypto,deadline,...options}));installSandboxRandom(ctx,webcrypto,true);
    const readPackage=createLibrarySourceReader(packages,cryptoSource,inflateSync,{deadline});
    const handle=ctx.newFunction('packageSource',name=>{const key=ctx.getString(name);options.packageLoads?.push(key);const source=readPackage(key);return typeof source==='string'?ctx.newString(source):ctx.undefined;});try{ctx.setProp(ctx.global,'__pakpostLibrarySource',handle);}finally{handle.dispose();}
    unwrap(ctx.evalCode('globalThis.__pakpostLibrarySources='+JSON.stringify(Object.fromEntries(Object.keys(packages).map(key=>[key,manifest[key]||true]))))).dispose();
    const result=unwrap(await settleSandboxAsyncPromise(ctx,runtime,unwrap(ctx.evalCode(buildScript(code,input).source,'pakpost-script.js')),deadline,bridge.pending));try{const data=parseScriptOutput(ctx.getString(result));assert.equal(data.scriptFault,null,JSON.stringify(data.scriptFault));return data;}finally{result.dispose();}
  }finally{bridge?.close();ctx.dispose();runtime.dispose();}
}
test('real Moment and Lodash package, pinned npm alias, full Chai and UUID run inside QuickJS',async()=>{
  const r=await execute(`const m=require('moment');const lodash=require('lodash');const chai=require('chai');const uuid=require('uuid');pm.variables.set('date',m.utc('2026-12-18T01:02:03Z').add(7,'hours').format('YYYYMMDDHHmmss'));pm.variables.set('legacy',_.get({a:{b:7}},'a.b'));pm.variables.set('cache',pm.require('npm:moment@${manifest.moment}')===m);pm.variables.set('uuid',uuid.validate(uuid.v4()));pm.test('chai',()=>chai.expect({a:{b:7}}).to.have.nested.property('a.b',7));pm.test('pm.expect',()=>pm.expect([1,2,3]).to.include.members([1,3]));`);
  assert.deepEqual(r.localVariables,{date:'20261218080203',legacy:'7',cache:'true',uuid:'true'});assert.ok(r.tests.every(x=>x.passed),JSON.stringify(r.tests));
});
test('real XML2JS, legacy xml2Json, Cheerio and CSV libraries',async()=>{
  const r=await execute(`const xml='<root><id>7</id></root>';const data=await require('xml2js').parseStringPromise(xml,{explicitArray:false});pm.variables.set('xml',data.root.id);pm.variables.set('legacy',xml2Json(xml).root.id);const $=require('cheerio').load('<main><h1>PakPost</h1></main>');pm.variables.set('html',$('main h1').text());pm.variables.set('csv',require('csv-parse/lib/sync')('id,name\\n7,Test',{columns:true})[0].name);`);assert.deepEqual(r.localVariables,{xml:'7',legacy:'7',html:'PakPost',csv:'Test'});
});
test('real Ajv format/conditionals, tv4 and response jsonSchema',async()=>{
  const r=await execute(`const Ajv=require('ajv');const ajv=new Ajv({strict:false});require('ajv-formats')(ajv);const schema={type:'object',properties:{email:{format:'email'},n:{type:'integer'}},required:['email','n'],if:{properties:{n:{minimum:5}}},then:{properties:{email:{pattern:'@example\\\\.test$'}}}};pm.test('schema',()=>pm.response.to.have.jsonSchema(schema));pm.test('format rejects',()=>pm.expect(ajv.validate({type:'string',format:'email'},'bad')).to.equal(false));pm.test('tv4',()=>pm.expect(tv4.validate(7,{type:'integer'})).to.be.true);`,{phase:'post',response:{statusCode:200,body:'{"email":"a@example.test","n":7}'}});assert.ok(r.tests.every(x=>x.passed),JSON.stringify(r.tests));
});
test('full Buffer, Node browser modules and PBKDF2 preserve previous Base64URL behavior',async()=>{
  const r=await execute(`const b=Buffer.alloc(8);b.writeBigUInt64BE(7n);pm.variables.set('big',b.readBigUInt64BE().toString());pm.variables.set('base64url',Buffer.from('ff','hex').toString('base64url'));pm.variables.set('path',require('node:path').join('a','b'));pm.variables.set('key',require('crypto').pbkdf2Sync('password','salt',2,32,'sha256').toString('hex'));`);assert.deepEqual(r.localVariables,{big:'7',base64url:'_w',path:'a/b',key:pbkdf2Sync('password','salt',2,32,'sha256').toString('hex')});
});
test('real Handlebars rendering, Faker and Moment timezone',async()=>{
  const r=await execute(`const m=require('moment-timezone');pm.variables.set('tz',m.tz('2026-12-18T01:02:03Z','Asia/Jakarta').format('HH:mm'));const faker=require('@faker-js/faker').faker;faker.seed(42);pm.variables.set('name',typeof faker.person.firstName());pm.visualizer.set('{{#with row}}<h2>{{name}}</h2>{{#unless disabled}}<p>Enabled</p>{{/unless}}{{/with}}',{row:{name:'<test>',disabled:false}});`);assert.equal(r.localVariables.tz,'08:02');assert.equal(r.localVariables.name,'string');assert.equal(r.visualization.renderedHtml,'<h2>&lt;test&gt;</h2><p>Enabled</p>');
});

test('packed libraries are decoded on demand with stable global aliases',async()=>{
  const loads=[];await execute('pm.variables.set("ok","yes")',{}, {packageLoads:loads});assert.deepEqual(loads,[]);
  const result=await execute(`const c=globalThis['Crypto'+'JS'];pm.variables.set('crypto',c===require('crypto-js'));const b=globalThis['Buf'+'fer'];pm.variables.set('buffer',b===require('buffer').Buffer);pm.variables.set('hash',c.HmacSHA256('hello','key').toString());pm.variables.set('encoded',b.from('PakPost').toString('base64'));`,{}, {packageLoads:loads});
  assert.deepEqual(result.localVariables,{crypto:'true',buffer:'true',hash:createHmac('sha256','key').update('hello').digest('hex'),encoded:'UGFrUG9zdA=='});
  assert.deepEqual(loads,['crypto-js','buffer']);
});

test('Cheerio guest handles isolated low surrogates without an out-of-range code point',async()=>{
  const r=await execute(`const $=require('cheerio').load('<a'+String.fromCharCode(0xdc00,0xdc00)+'>ok</a'+String.fromCharCode(0xdc00,0xdc00)+'>');pm.variables.set('text',$('body').text());`);
  assert.equal(r.localVariables.text,'ok');
});
