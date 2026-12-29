import {test,expect} from '@playwright/test';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// Exercise the actual production worker (not Vite's dev transform or mocked
// guest runtime). No HTTP transport, cloud credentials or script side effects.
const assets=readdirSync(fileURLToPath(new URL('../dist/assets/',import.meta.url)));
const workers=assets.filter(name=>/^sandbox\.worker-[^/]+\.js$/.test(name));
const packages=assets.filter(name=>/^sandbox-lib-[A-Za-z0-9_-]+\.json$/.test(name));
const origin='http://127.0.0.1:4174';

test('production sandbox runs plain and dynamic package scripts',async({page,context})=>{
  expect(workers).toHaveLength(1);
  if(process.env.PAKPOST_EXPECT_SPLIT_LIBRARIES==='1')expect(packages.length).toBeGreaterThanOrEqual(20);
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/api/auth/session')return route.fulfill({status:200,json:{authenticated:false}});
    if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/hubs/'))return route.fulfill({status:404,json:{}});
    return route.continue();
  });
  await page.goto(origin,{waitUntil:'load'});
  const execute=code=>page.evaluate(({path,code})=>new Promise((resolve,reject)=>{
    const worker=new Worker(path,{type:'module'});
    let timer;
    const finish=(error,value)=>{clearTimeout(timer);worker.terminate();if(error)reject(error);else resolve(value);};
    timer=setTimeout(()=>finish(Error('Production sandbox timed out')),12000);
    worker.onerror=event=>finish(Error(event.message||'Production sandbox worker error'));
    worker.onmessageerror=()=>finish(Error('Invalid production sandbox reply'));
    worker.onmessage=({data})=>{if(data?.id==='profile')finish(null,data);};
    worker.postMessage({id:'profile',phase:'pre',code,variables:{},request:null,response:null,localVariables:{},collectionVariables:{},iterationData:{},iterationInfo:{},legacyHelpers:{},globalVariables:{},dynamicValues:{},cookieSnapshot:{}});
  }),{path:'/assets/'+workers[0],code});
  const plain=await execute('pm.variables.set("ok","yes")');
  expect(plain.ok,JSON.stringify(plain)).toBe(true);expect(plain.data.error).toBeNull();expect(plain.data.localVariables.ok).toBe('yes');
  const dynamic=await execute(`const name=['mo','ment'].join('');const m=require(name);pm.variables.set('same',m===require(name));pm.variables.set('date',m.utc('2026-12-18').format('YYYY-MM-DD'));`);
  expect(dynamic.ok,JSON.stringify(dynamic)).toBe(true);expect(dynamic.data.error).toBeNull();expect(dynamic.data.localVariables).toMatchObject({same:'true',date:'2026-12-18'});
  const html=await execute(`const name=['chee','rio'].join('');const $=require(name).load('<a'+String.fromCharCode(0xdc00,0xdc00)+'>ok</a'+String.fromCharCode(0xdc00,0xdc00)+'>');pm.variables.set('text',$('body').text());`);
  expect(html.ok,JSON.stringify(html)).toBe(true);expect(html.data.error).toBeNull();expect(html.data.localVariables.text).toBe('ok');
  const crypto=await execute(`const c=globalThis['Crypto'+'JS'];pm.variables.set('identity',c===require('crypto-js'));pm.variables.set('hash',c.SHA256('abc').toString());`);
  expect(crypto.ok,JSON.stringify(crypto)).toBe(true);expect(crypto.data.error).toBeNull();expect(crypto.data.localVariables).toMatchObject({identity:'true',hash:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'});
  console.log('SANDBOX_BUILD_PROFILE',JSON.stringify({worker:workers[0],externalLibraryAssets:packages.length}));
});
