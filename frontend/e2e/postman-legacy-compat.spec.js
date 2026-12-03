import {test,expect} from '@playwright/test';
import {readdirSync} from 'node:fs';

test('legacy CryptoJS AES and Buffer helpers survive isolated pre and post phases',async({page})=>{
  const dev=process.env.PAKPOST_E2E_DEV==='1';
  const workers=dev?[]:readdirSync(new URL('../dist/assets/',import.meta.url)).filter(x=>/^sandbox\.worker-.*\.js$/.test(x));
  if(!dev)expect(workers).toHaveLength(1);
  await page.goto('/');
  const result=await page.evaluate(async({workerFile,dev})=>{
    // Exercise the actual application's worker constructor in Vite dev mode.
    const runSandbox=dev?(await import('/src/features/requests/services/runScript.js')).runSandbox:null;
    const base={variables:{APP_ENCRYPT_KEY:'synthetic-test-key'},collectionVariables:{},localVariables:{},request:{method:'POST',url:{path:['test']},headers:{},body:{mode:'raw',raw:'{"hello":1}'}},response:null,iterationData:{},iterationInfo:{}};
    const run=(code,phase,extra={})=>{
      if(runSandbox){
        const input={...base,...extra};
        return runSandbox(code,phase,input.variables,input.request,input.response,input.localVariables,input.collectionVariables,input.iterationData,input.iterationInfo,input.legacyHelpers||{});
      }
      return new Promise((resolve,reject)=>{
      const worker=new Worker('/assets/'+workerFile,{type:'module'});
      const timeout=setTimeout(()=>{worker.terminate();reject(Error('Sandbox timed out'));},12000);
      worker.onmessage=({data})=>{clearTimeout(timeout);worker.terminate();data.ok?resolve(data.data):reject(Error(data.error));};
      worker.onerror=()=>{clearTimeout(timeout);worker.terminate();reject(Error('Worker error'));};
      worker.postMessage({...base,id:phase,code,phase,...extra});
      });
    };
    // Boot QuickJS before exercising CryptoJS. No HTTP transport is involved.
    const smoke=await run("pm.environment.set('boot',String(6*7));",'pre');
    if(smoke.error)throw Error('QuickJS startup: '+smoke.error);
    if(smoke.environmentVariables.boot!=='42')throw Error('QuickJS startup returned unexpected result');
    const pre=await run(`
      Object.prototype.encrypt=(plain)=>{
        const salt=CryptoJS.lib.WordArray.random(64),iv=CryptoJS.lib.WordArray.random(16);
        const key=CryptoJS.PBKDF2(pm.environment.get('APP_ENCRYPT_KEY'),salt,{keySize:8,iterations:2145,hasher:CryptoJS.algo.SHA512});
        const cipher=CryptoJS.AES.encrypt(plain,key,{iv}).ciphertext;
        return CryptoJS.enc.Base64.stringify(salt.clone().concat(iv).concat(cipher));
      };
      Object.prototype.decrypt=(value)=>{
        const bytes=Buffer.from(value,'base64');
        const salt=CryptoJS.enc.Hex.parse(bytes.slice(0,64).toString('hex'));
        const iv=CryptoJS.enc.Hex.parse(bytes.slice(64,80).toString('hex'));
        const ciphertext=CryptoJS.enc.Hex.parse(bytes.slice(80).toString('hex'));
        const key=CryptoJS.PBKDF2(pm.environment.get('APP_ENCRYPT_KEY'),salt,{keySize:8,iterations:2145,hasher:CryptoJS.algo.SHA512});
        return CryptoJS.AES.decrypt({ciphertext},key,{iv}).toString(CryptoJS.enc.Utf8);
      };
      payload=''+pm.request.body;
      postman.setEnvironmentVariable('body',payload);
      pm.environment.set('cipher',_.encrypt('synthetic message'));
    `,'pre');
    if(pre.error)throw Error(pre.error);
    const post=await run(`
      pm.environment.set('plain',require('lodash').decrypt(pm.environment.get('cipher')));
      pm.test('Legacy login response',function(){
        var res=JSON.parse(responseBody);
        pm.environment.set('TOKEN',res.token);
        pm.expect(responseBody).to.equal(pm.response.text());
      });
    `,'post',{variables:pre.environmentVariables,legacyHelpers:pre.legacyHelpers,response:{statusCode:200,body:JSON.stringify({token:'synthetic-token'})}});
    if(post.error)throw Error(post.error);
    return {plain:post.environmentVariables.plain,body:pre.environmentVariables.body,token:post.environmentVariables.TOKEN,tests:post.tests};
  },{workerFile:workers[0]||'',dev});
  expect(result).toEqual({plain:'synthetic message',body:'{"hello":1}',token:'synthetic-token',tests:[{name:'Legacy login response',passed:true}]});
});
