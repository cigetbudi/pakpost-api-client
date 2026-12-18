import {sandboxSchemaGuest} from './sandboxSchemaGuest.js';
import {portableScriptGuest} from './portableScriptGuest.js';
import {parseScriptOutput,validateScriptInput,SANDBOX_LIMITS} from './sandboxLimits.js';
import {scriptDiagnostic, formatScriptDiagnostic} from './scriptDiagnostics.js';
// Static imports avoid the variant factory's runtime imports inside WebKit workers.
import {QuickJSWASMModule} from 'quickjs-emscripten-core';
import {QuickJSFFI} from '@jitl/quickjs-singlefile-browser-release-sync/ffi';
import loadQuickJSModule from '@jitl/quickjs-singlefile-browser-release-sync/emscripten-module';
import {installSandboxRandom} from './sandboxRandom.js';
import {installSandboxWebApis} from './sandboxWebApis.js';
import {settleSandboxAsyncPromise} from './sandboxPromise.js';
import {createAsyncOperations,installSandboxAsyncBridge} from './sandboxAsyncBridge.js';
// Bundle source data, never execute library code on the worker host.
import sandboxLibrarySources,{versions as sandboxLibraryVersions,cryptoSource} from 'virtual:pakpost-sandbox-libraries';
import {createLibrarySourceReader} from './sandboxLibraryCodec.js';
import {inflateSync} from 'fflate';

let activeHttp=new Map(),httpSequence=0,preparedModule,executing=false;
function initializeQuickJS(){
  // Only WASM initialization is overlapped. No runtime/context or guest code
  // exists until a real, validated execution message arrives.
  if(!preparedModule){
    preparedModule=Promise.resolve().then(async()=>{
      const wasmModule=await loadQuickJSModule();
      wasmModule.type='sync';
      return new QuickJSWASMModule(wasmModule,new QuickJSFFI(wasmModule));
    });
    preparedModule.catch(()=>{}); // preparation failure is reported on execution
  }
  return preparedModule;
}
self.onmessage = async ({data}) => {
  if(data?.kind==='script-http-result'){
    const task=activeHttp.get(data.callId);if(task){activeHttp.delete(data.callId);data.error?task.reject(Error(data.error)):task.resolve(data.response);}return;
  }
  if(data?.kind==='prepare'){if(!executing)initializeQuickJS();return;}
  if(executing)return;
  executing=true;
  const {id, code, phase, variables, collectionVariables, localVariables, request, response, iterationData, iterationInfo, legacyHelpers, globalVariables, dynamicValues, allowScriptHttp, allowScriptCookies, allowSavedRequest, allowScriptVault, cookieSnapshot}=data;
  let runtime, vm, asyncBridge;
  let sourceStartLine=1;
  try {
    validateScriptInput({code,phase,variables,collectionVariables,localVariables,request,response,iterationData,iterationInfo,legacyHelpers,globalVariables,dynamicValues,cookieSnapshot});
    let QuickJS;
    try {
      QuickJS = await initializeQuickJS();
    }
    catch (error) { throw Error('Cannot initialize QuickJS runtime: '+(error?.message||String(error))); }
    runtime = QuickJS.newRuntime();
    runtime.setMemoryLimit(48 * 1024 * 1024);
    runtime.setMaxStackSize(1024 * 1024);
    const deadline = Date.now() + 3500;
    runtime.setInterruptHandler(() => Date.now() > deadline);
    vm = runtime.newContext();

    // Load only an allowlisted, locally installed package. No remote imports or host require().
    installSandboxWebApis(vm,deadline);
    asyncBridge=installSandboxAsyncBridge(vm,createAsyncOperations({deadline,vaultOperation:allowScriptVault?args=>new Promise((resolve,reject)=>{const callId=++httpSequence;activeHttp.set(callId,{resolve,reject});self.postMessage({id,kind:'script-vault',callId,args});}):undefined,cookieOperation:allowScriptCookies?(...args)=>new Promise((resolve,reject)=>{const callId=++httpSequence;activeHttp.set(callId,{resolve,reject});self.postMessage({id,kind:'script-cookie',callId,args});}):undefined,runRequest:allowSavedRequest?request=>new Promise((resolve,reject)=>{const callId=++httpSequence;activeHttp.set(callId,{resolve,reject});self.postMessage({id,kind:'script-saved',callId,request});}):undefined,sendRequest:allowScriptHttp?request=>new Promise((resolve,reject)=>{
      const callId=++httpSequence;activeHttp.set(callId,{resolve,reject});self.postMessage({id,kind:'script-http',callId,request});
    }):undefined}));
    // CryptoJS captures native crypto on first use, not on every script phase.
    installSandboxRandom(vm,globalThis.crypto,!!globalThis.crypto?.subtle);

    // Only the allowlisted bundle text crosses this bridge. Packages are loaded
    // lazily per phase so scripts that do not use them keep their normal cost.
    const readPackage=createLibrarySourceReader(sandboxLibrarySources,cryptoSource,inflateSync,{deadline});
    const packageSource=vm.newFunction('pakpostPackageSource',name=>{
      if(vm.typeof(name)!=='string')return vm.undefined;
      const source=readPackage(vm.getString(name));
      return typeof source==='string'?vm.newString(source):vm.undefined;
    });
    try{vm.setProp(vm.global,'__pakpostLibrarySource',packageSource);}finally{packageSource.dispose();}
    const packages=vm.evalCode('globalThis.__pakpostLibrarySources='+JSON.stringify(Object.fromEntries(Object.keys(sandboxLibrarySources).map(key=>[key,sandboxLibraryVersions[key]||true]))),'pakpost-library-sources.js');
    if(packages.error){const error=vm.dump(packages.error);packages.error.dispose();throw Error('Cannot initialize sandbox packages: '+JSON.stringify(error));}
    packages.value.dispose();

    const initial=JSON.stringify({phase,variables,collectionVariables,localVariables,request,response,iterationData,iterationInfo,legacyHelpers,globalVariables,dynamicValues,cookieSnapshot});
    // Code executes inside QuickJS, not the JS worker's host/global context.
    const prefix=String.raw`(async function(){
      // Legacy Postman scripts may assign implicit globals inside this isolated VM.
      const input=JSON.parse(${JSON.stringify(initial)});
      const __environment=Object.assign(Object.create(null),input.variables||{});
      const __collection=Object.assign(Object.create(null),input.collectionVariables||{});
      const __local=Object.assign(Object.create(null),input.localVariables||{});
      const __globals=Object.assign(Object.create(null),input.globalVariables||{});
      const __data=Object.assign(Object.create(null),input.iterationData||{});
      const __logs=[]; const __tests=[]; const __pendingTests=[];
      const __bridge=globalThis.__pakpostAsyncBridge;
      delete globalThis.__pakpostAsyncBridge;
      const __librarySources=globalThis.__pakpostLibrarySources;
      delete globalThis.__pakpostLibrarySources;
      const __librarySource=globalThis.__pakpostLibrarySource;delete globalThis.__pakpostLibrarySource;
      const __libraryCache=Object.create(null);
      const __loadLibrary=name=>{
        if(Object.hasOwn(__libraryCache,name))return __libraryCache[name];
        if(!__librarySources||!Object.hasOwn(__librarySources,name))throw Error('Package not available in Pakpost: '+name);
        // Direct eval is inside QuickJS; source comes only from the pinned build-time allowlist.
        const source=typeof __librarySource==='function'?__librarySource(name):__librarySources[name];
        if(typeof source!=='string')throw Error('Cannot read sandbox package: '+name);
        const library=eval(source+'\n;__pakpostPackage;');
        if(library===undefined)throw Error('Cannot initialize sandbox package: '+name);
        return __libraryCache[name]=library;
      };
      const __libraryDefault=name=>{const library=__loadLibrary(name);return library.default??library;};
      // Keep real global identity (including aliases and computed access) while
      // avoiding CryptoJS initialization in scripts using only Web Crypto.
      if(__librarySources&&!Object.hasOwn(globalThis,'CryptoJS')){
        const loadCrypto=()=>{
          const source=__librarySource('crypto-js');
          if(typeof source!=='string')throw Error('Cannot read crypto-js');
          delete globalThis.CryptoJS;
          (0,eval)(source);
          if(!globalThis.CryptoJS)throw Error('Cannot initialize crypto-js');
          return globalThis.CryptoJS;
        };
        Object.defineProperty(globalThis,'CryptoJS',{configurable:true,enumerable:true,get:loadCrypto,set:value=>Object.defineProperty(globalThis,'CryptoJS',{value,writable:true,configurable:true,enumerable:true})});
      }
      const __asyncTasks=[];
      const __call=async(op,...args)=>{
        if(typeof __bridge!=='function')throw Error('Async capability unavailable');
        const reply=JSON.parse(await __bridge(JSON.stringify([op,...args])));
        if(reply.error){const error=Error(reply.error.message);error.name=reply.error.name;throw error;}return reply.value;
      };
      const __timers=new Map();let __timerId=0;
      const __schedule=(repeat,fn,ms,...args)=>{
        if(typeof fn!=='function')throw TypeError('Expected timer callback');
        const id=++__timerId;if(id>64)throw Error('Timer quota exceeded');
        const delay=Math.max(0,Number(ms)||0);__timers.set(id,true);
        const task=(async()=>{try{do{await __call('delay',delay);if(!__timers.has(id))break;await fn(...args);}while(repeat&&__timers.has(id));}finally{__timers.delete(id);}})();
        task.catch(()=>{});__asyncTasks.push(task);return id;
      };
      const setTimeout=(fn,ms,...args)=>__schedule(false,fn,ms,...args);
      const setInterval=(fn,ms,...args)=>__schedule(true,fn,ms,...args);
      const clearTimeout=id=>__timers.delete(id),clearInterval=clearTimeout;
      const setImmediate=(fn,...args)=>setTimeout(fn,0,...args),clearImmediate=clearTimeout;
      Object.assign(globalThis,{setTimeout,clearTimeout,setInterval,clearInterval,setImmediate,clearImmediate,queueMicrotask:fn=>Promise.resolve().then(fn)});
      const __record=(list,value)=>{if(list.length>=${SANDBOX_LIMITS.records})throw Error('Script record limit exceeded');list.push(value)};
      const __line=value=>String(value).slice(0,${SANDBOX_LIMITS.line});
      const console={
        log:(...args)=>__record(__logs,__line(args.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' '))),
        warn:(...args)=>__record(__logs,__line('WARN: '+args.join(' '))),
        error:(...args)=>__record(__logs,__line('ERROR: '+args.join(' ')))
      };
      const __request=input.request ? {...input.request,headers:Object.assign(Object.create(null),input.request.headers||{})} : null;
      if(__request&&typeof __request.url==='string'){
        const raw=__request.url;let path=[];try{path=new URL(raw).pathname.split('/').filter(Boolean);}catch{}
        __request.url={raw,path};
      }
      if(__request&&typeof __request.body==='string'&&__request.bodyMode==='raw')__request.body={mode:'raw',raw:__request.body};
      if(__request?.url && typeof __request.url==='object'){
        Object.defineProperty(__request.url,'toString',{value(){return __queryMutations.length||__request.queryParams?.length?__requestUrlText():String(this.raw??'');},enumerable:false});
      }
      if(__request?.body && typeof __request.body==='object' && __request.body.mode==='raw'){
        Object.defineProperty(__request.body,'toString',{value(){return String(this.raw??'');},enumerable:false});
      }
      const __headerOverrides=Object.create(null);
      const __headerRemovals=new Set();
      let __bodyOverride, __nextRequest, __skip=false, __visualization;
      const __queryMutations=[],__formMutations=[];
      const __skipSignal={};
      const __has=(o,k)=>Object.prototype.hasOwnProperty.call(o,String(k));
      const __allVars=()=>({...__globals,...__collection,...__environment,...__data,...__local});
      const __get=(key)=>__has(__local,key)?__local[String(key)]:__has(__data,key)?__data[String(key)]:__has(__environment,key)?__environment[String(key)]:__has(__collection,key)?__collection[String(key)]:__globals[String(key)];
      const __globalScope={
        get:k=>__globals[String(k)],set:(k,v)=>{__globals[String(k)]=String(v)},unset:k=>{delete __globals[String(k)]},
        has:k=>__has(__globals,k),clear:()=>{for(const k of Object.keys(__globals))delete __globals[k]},toObject:()=>({...__globals})
      };
      const __collectionScope={
        get:(k)=>__collection[String(k)],
        set:(k,v)=>{__collection[String(k)]=String(v)},
        unset:(k)=>{delete __collection[String(k)]},
        has:(k)=>__has(__collection,k),
        clear:()=>{for(const k of Object.keys(__collection))delete __collection[k]},
        toObject:()=>({...__collection})
      };
      const __envScope={
        get:(k)=>__environment[String(k)],
        set:(k,v)=>{__environment[String(k)]=String(v)},
        unset:(k)=>{delete __environment[String(k)]},
        has:(k)=>__has(__environment,k),
        clear:()=>{for(const k of Object.keys(__environment))delete __environment[k]},
        toObject:()=>({...__environment})
      };
      const __headerLookup=(key)=>Object.keys(__request?.headers||{}).find(k=>typeof __request.headers[k]!=='function'&&k.toLowerCase()===String(key).toLowerCase());
      const __headerMethods={
        get:(key)=>{const name=__headerLookup(key);return name===undefined?undefined:__request.headers[name];},
        upsert:({key,value})=>{
          if(!__request||input.phase!=='pre')throw Error('Request headers can only be changed before sending');
          if(['get','upsert','add','remove','has','all','toObject'].includes(String(key)))throw Error('Reserved request header name');
          const old=__headerLookup(key);
          if(old)delete __request.headers[old];
          __request.headers[String(key)]=String(value);
          for(const k of Object.keys(__headerOverrides))if(k.toLowerCase()===String(key).toLowerCase())delete __headerOverrides[k];
          __headerOverrides[String(key)]=String(value);
          __headerRemovals.delete(String(key).toLowerCase());
        },
        add:({key,value})=>__headerMethods.upsert({key,value}),
        has:key=>__headerLookup(key)!==undefined,
        all:()=>Object.entries(__request?.headers||{}).filter(([,v])=>typeof v!=='function').map(([key,value])=>({key,value})),
        toObject:()=>Object.fromEntries(__headerMethods.all().map(({key,value})=>[key,value])),
        remove:key=>{
          if(input.phase!=='pre'||!__request)throw Error('Request headers can only be changed before sending');
          const name=pm.variables.replaceIn(String(key)).toLowerCase(),old=__headerLookup(key);if(old!==undefined)delete __request.headers[old];
          for(const k of Object.keys(__headerOverrides))if(k.toLowerCase()===name)delete __headerOverrides[k];
          __headerRemovals.add(name);
        }
      };
      if(__request){
        for(const [key,value] of Object.entries(__headerMethods))Object.defineProperty(__request.headers,key,{value,enumerable:false});
        if(__request.body?.mode==='raw')Object.defineProperty(__request.body,'update',{value(value){
          if(input.phase!=='pre')throw Error('Request body can only be changed before sending');
          const raw=typeof value==='string'?value:value?.mode==='raw'?value.raw:undefined;
          if(typeof raw!=='string')throw Error('Only raw body updates are supported');
          __bodyOverride=raw;this.raw=raw;
        }});
      }
      // Legacy Postman responseBody is the same raw text as pm.response.text().
      // Keep the alias in this guest phase only, never on the worker host.
      const responseBody=String(input.response?.body??'');
      const __status=input.response?.statusCode;
      const __statusName=input.response?.reasonPhrase??input.response?.statusText??({200:'OK',201:'Created',204:'No Content',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',500:'Internal Server Error'}[__status]||'');
      const responseCode=input.response?{code:__status,name:__statusName,detail:__statusName}:undefined;
      const responseTime=input.response?.elapsedMs;
      const responseHeaders=input.response?.headers||{};
      const __responseHeader=k=>Object.entries(responseHeaders).find(([name])=>name.toLowerCase()===String(k).toLowerCase())?.[1];
      const tests=Object.create(null);
      ${sandboxSchemaGuest}
      const __getTv4=()=>__librarySources?__libraryDefault('tv4'):__legacyTv4;
      const tv4=new Proxy({}, {get:(_target,key)=>{const api=__getTv4(),value=api[key];return typeof value==='function'?value.bind(api):value;},set:(_target,key,value)=>{__getTv4()[key]=value;return true;}});
      const __schemaCheck=(value,schema,options={})=>{
        if(!__librarySources){const error=__validateSchema(value,schema);if(error)throw Error(error);return;}
        const Ajv=__libraryDefault('ajv');const ajv=new Ajv({allErrors:true,strict:false,...options,loadSchema:undefined});
        __libraryDefault('ajv-formats')(ajv);
        if(!ajv.validate(schema,value))throw Error(ajv.errorsText(ajv.errors));
      };
      const __setNext=value=>{if(value!==null&&typeof value!=='string')throw TypeError('Expected a request name, ID or null');__nextRequest=value;};
      const __skipRequest=()=>{__skip=true;throw __skipSignal;};
      const __sendRequest=(config,callback)=>{
        const work=(async()=>{
          const req=typeof config==='string'?{url:config}:config;
          if(!req||typeof req!=='object')throw TypeError('Expected request config');
          const raw=typeof req.url==='string'?req.url:req.url?.raw;
          if(typeof raw!=='string')throw TypeError('Expected request URL');
          const interpolate=value=>typeof value==='string'?pm.variables.replaceIn(value):Array.isArray(value)?value.map(interpolate):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[pm.variables.replaceIn(k),interpolate(v)])):value;
          const normalized=interpolate({...req,url:raw});
          const response=await __call('http',normalized);
          return {...response,code:response.statusCode,responseTime:response.elapsedMs,status:response.reasonPhrase??response.statusText??'',
            json:()=>JSON.parse(response.body),text:()=>response.body,
            headers:{...(response.headers||{}),get:key=>Object.entries(response.headers||{}).find(([k])=>k.toLowerCase()===String(key).toLowerCase())?.[1]}};
        })();
        // Callback-style calls are tracked even if the script doesn't await them.
        if(typeof callback==='function'){
          const task=work.then(response=>callback(null,response),error=>callback(error));task.catch(()=>{});__asyncTasks.push(task);return;
        }
        __asyncTasks.push(work.then(()=>{},()=>{}));return work;
      };
      let __cookies=input.cookieSnapshot?.cookies||[];
      const responseCookies=input.cookieSnapshot?.responseCookies||[];
      const __cookieValues=()=>Object.fromEntries([...__cookies].reverse().map(c=>[c.name,c.value]));
      const __cookieJar=Object.fromEntries(['get','getAll','set','unset','clear'].map(method=>[method,(...args)=>{
        const callback=typeof args[args.length-1]==='function'?args.pop():null;
        const work=(async()=>{const result=await __call('cookie',method,...args);__cookies=result.cookies;return result.value;})();
        if(callback){const task=work.then(value=>callback(null,value),error=>callback(error));task.catch(()=>{});__asyncTasks.push(task);return;}
        __asyncTasks.push(work.then(()=>{},()=>{}));return work;
      }]));
      const __runRequest=(id,options={})=>{
        const task=(async()=>{
          if(typeof id!=='string'||!id)throw TypeError('Expected saved request ID');
          const response=await __call('saved',{id,overrides:options.variables||{},environment:__environment,collection:__collection,local:__local,globals:__globals,data:__data});
          if(response===null)return null;
          return {...response,code:response.statusCode,responseTime:response.elapsedMs,status:response.reasonPhrase||'',json:()=>JSON.parse(response.body),text:()=>response.body,headers:{...response.headers,get:key=>Object.entries(response.headers||{}).find(([k])=>k.toLowerCase()===String(key).toLowerCase())?.[1]}};
        })();__asyncTasks.push(task.then(()=>{},()=>{}));return task;
      };
      const __vaultCall=(method,...args)=>{
        const task=__call('vault',method,...args).then(value=>value===null?undefined:value);
        __asyncTasks.push(task.then(()=>{},()=>{}));return task;
      };
      const pm={
        vault:{get:name=>__vaultCall('get',name),set:(name,value)=>__vaultCall('set',name,value),unset:name=>__vaultCall('unset',name)},
        visualizer:{set:(template,data={})=>{if(typeof template!=='string'||template.length>32768)throw Error('Visualizer template exceeds limit');const json=JSON.stringify(data);if(typeof json!=='string'||json.length>131072)throw Error('Visualizer data exceeds limit');__visualization={template,data:JSON.parse(json)};
          if(__librarySources){const html=__libraryDefault('handlebars').compile(template,{noEscape:false})(__visualization.data,{allowProtoMethodsByDefault:false,allowProtoPropertiesByDefault:false});if(html.length>262144)throw Error('Visualizer output limit exceeded');__visualization.renderedHtml=html;}},clear:()=>{__visualization=null;}},
        cookies:{get:key=>{const values=__cookieValues();return __has(values,key)?values[String(key)]:undefined;},has:key=>__has(__cookieValues(),key),toObject:__cookieValues,jar:()=>__cookieJar},
        sendRequest:__sendRequest,
        iterationData:{get:k=>__data[String(k)],has:k=>__has(__data,k),toObject:()=>({...__data})},
        info:{iteration:input.iterationInfo?.iteration??0,iterationCount:input.iterationInfo?.iterationCount??1,eventName:input.phase==='pre'?'prerequest':'test',requestName:input.iterationInfo?.requestName,requestId:input.iterationInfo?.requestId},
        environment:__envScope,
        globals:__globalScope,
        execution:{setNextRequest:__setNext,runRequest:__runRequest,...(input.phase==='pre'?{skipRequest:__skipRequest}:{})},
        collectionVariables:__collectionScope,
        variables:{
          get:__get,
          set:(k,v)=>{__local[String(k)]=String(v)},
          unset:(k)=>{delete __local[String(k)]},
          has:(k)=>__has(__local,k)||__has(__data,k)||__has(__environment,k)||__has(__collection,k)||__has(__globals,k),
          toObject:__allVars,
          replaceIn:(template)=>{
            let text=String(template);
            for(let i=0;i<8;i++){
              const next=text.replace(/\{\{\s*(\$?[A-Za-z_]\w*)\s*\}\}|<<\s*([A-Za-z_]\w*)\s*>>/g,(match,name,angle)=>name?.startsWith("$")?input.dynamicValues?.[name]??match:__get(name||angle)??match);
              if(next===text)break;
              text=next;
            }
            return text;
          }
        },
        request:__request,
        response:input.response?{
          ...input.response,
          code:__status,
          responseTime:input.response.elapsedMs,
          status:__statusName,
          json:()=>JSON.parse(input.response.body),
          text:()=>input.response.body,
          headers:{...(input.response.headers||{}),get:k=>Object.entries(input.response.headers||{}).find(([name])=>name.toLowerCase()===String(k).toLowerCase())?.[1],has:k=>Object.keys(input.response.headers||{}).some(name=>name.toLowerCase()===String(k).toLowerCase())},
          to:{have:{status:n=>{if(typeof n==='string'?__statusName!==n:__status!==n)throw Error('Expected status '+n+', received '+__status)},
            header:(name,...value)=>{const actual=__responseHeader(name);if(actual===undefined||(value.length&&actual!==value[0]))throw Error('Expected response header '+name)},
            body:(...value)=>{if(value.length?responseBody!==value[0]:!responseBody)throw Error('Expected response body')},
            jsonSchema:(schema,options)=>__schemaCheck(JSON.parse(responseBody),schema,options),
            jsonBody:(...value)=>{const parsed=JSON.parse(responseBody);if(value.length===1&&typeof value[0]==='string')pm.expect(parsed).to.have.property(value[0]);else if(value.length===2)pm.expect(parsed).to.have.property(value[0],value[1]);else if(value.length)pm.expect(parsed).to.eql(value[0]);}
          },be:{get ok(){if(__status!==200)throw Error('Expected status 200');return true;},get success(){if(__status<200||__status>=300)throw Error('Expected successful response');return true;}}}
        }:null,
        test:(name,fn)=>{
          const record={name:__line(name),passed:false};__record(__tests,record);
          const fail=e=>{record.error=__line(e&&e.message||e);};
          try{
            const value=fn.length?new Promise((resolve,reject)=>{const done=error=>error?reject(error):resolve();const result=fn(done);if(result&&typeof result.then==='function')result.catch(reject);}):fn();
            if(value&&typeof value.then==='function'){
              const pending=Promise.resolve(value).then(()=>{record.passed=true;},fail);
              __pendingTests.push(pending);return pending;
            }
            record.passed=true;
          }catch(e){fail(e);}
        },
        expect:(actual)=>{
          const equalDeep=(a,b)=>{
            if(a===b)return true;
            if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
            const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>__has(b,k)&&equalDeep(a[k],b[k]));
          };
          const chain=(value,negated=false,deep=false)=>{
            const check=(pass,message)=>{if(negated?pass:!pass)throw Error((negated?'Unexpected: ':'Expected: ')+message);return chain(value)};
            const same=(a,b)=>deep?equalDeep(a,b):a===b;
            const property=(key,...expected)=>{
              const exists=value!=null&&__has(Object(value),key);
              check(exists&&(!expected.length||same(value[key],expected[0])),'property '+key);
              return chain(exists?value[key]:undefined);
            };
            const lengthOf=n=>check(value!=null&&typeof value.length==='number'&&value.length===n,'length '+n);
            const typeOf=t=>check(t==='array'?Array.isArray(value):t==='null'?value===null:t==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):typeof value===t,'type '+t);
            const range=(n,op)=>check(typeof value==='number'&&typeof n==='number'&&op(value,n),'numeric comparison');
            const api={
              get not(){return chain(value,!negated,deep)},get deep(){return chain(value,negated,true)},
              equal:n=>check(same(value,n),'equal value'),eql:n=>check(equalDeep(value,n),'deep equal value'),
              property,lengthOf,length:lengthOf,a:typeOf,an:typeOf,
              include:n=>check(typeof value==='string'?typeof n==='string'&&value.includes(n):Array.isArray(value)?value.some(x=>same(x,n)):value!==null&&typeof value==='object'&&n!==null&&typeof n==='object'&&!Array.isArray(n)?Object.keys(n).every(k=>__has(value,k)&&same(value[k],n[k])):false,'included value'),
              match:re=>check(typeof value==='string'&&re instanceof RegExp&&re.test(value),'matching pattern'),
              above:n=>range(n,(a,b)=>a>b),below:n=>range(n,(a,b)=>a<b),least:n=>range(n,(a,b)=>a>=b),most:n=>range(n,(a,b)=>a<=b),
              keys:(...names)=>{const expected=Array.isArray(names[0])?names[0]:names;return check(value!=null&&Object.keys(Object(value)).length===expected.length&&expected.every(k=>__has(value,k)),'exact keys')},
              members:items=>check(Array.isArray(value)&&Array.isArray(items)&&value.length===items.length&&items.every((x,i)=>items.slice(0,i+1).filter(y=>same(x,y)).length<=value.filter(y=>same(x,y)).length),'members'),
              closeTo:(n,delta)=>check(typeof value==='number'&&Math.abs(value-n)<=delta,'close to value'),
              oneOf:values=>check(Array.isArray(values)&&values.some(x=>same(x,value)),'one of the expected values'),
              within:(lo,hi)=>check(typeof value==='number'&&typeof lo==='number'&&typeof hi==='number'&&value>=lo&&value<=hi,'value within range'),
              get true(){return check(value===true,'true')},get false(){return check(value===false,'false')},
              get null(){return check(value===null,'null')},get undefined(){return check(value===undefined,'undefined')},
              get ok(){return check(Boolean(value),'truthy value')},get exist(){return check(value!=null,'existing value')},
              get empty(){return check(typeof value==='string'||Array.isArray(value)?value.length===0:value!==null&&typeof value==='object'&&Object.keys(value).length===0,'empty value')}
            };
            for(const word of ['to','be','been','is','that','which','and','has','have','with','at','of','same'])Object.defineProperty(api,word,{get:()=>api});
            return api;
          };
          return chain(actual);
        },
        require:(name)=>{
          if(typeof name!=='string')throw TypeError('Expected package name');
          if(name.startsWith('npm:')){
            const at=name.lastIndexOf('@'),pkg=name.slice(4,at),version=name.slice(at+1);
            if(at<=4||typeof __librarySources?.[pkg]!=='string'||__librarySources[pkg]!==version)throw Error('Package/version is not in the pinned Pakpost allowlist');
            return require(pkg);
          }
          if(name.startsWith('jsr:'))throw Error('Remote package registries are disabled in Pakpost');
          return require(name);
        }
      };
      pm.expect.fail=(message)=>{throw Error(String(message||"Assertion failed"));};
      if(__librarySources){
        pm.expect=(...args)=>__loadLibrary('chai').expect(...args);
        pm.expect.fail=(...args)=>__loadLibrary('chai').expect.fail(...args);
      }
      ${portableScriptGuest}
      // Load the actual Lodash only if a legacy script uses it.
      const _=__librarySources?new Proxy(function(){},{get:(_target,key)=>__libraryDefault('lodash')[key],apply:(_target,self,args)=>Reflect.apply(__libraryDefault('lodash'),self,args)}):{};
      const moment=new Proxy(function(){},{get:(_target,key)=>__libraryDefault('moment')[key],apply:(_target,self,args)=>Reflect.apply(__libraryDefault('moment'),self,args)});
      const cheerio=new Proxy({}, {get:(_target,key)=>__loadLibrary('cheerio')[key]});
      const xml2Json=(value)=>{
        let result,error;__loadLibrary('xml2js').parseString(String(value),{explicitArray:false,async:false},(e,data)=>{error=e;result=data;});
        if(error)throw error;return result;
      };
      const environment=__environment,globals=__globals,data=__data,iteration=pm.info.iteration;
      const postman={setEnvironmentVariable:__envScope.set,getEnvironmentVariable:__envScope.get,
        clearEnvironmentVariable:__envScope.unset,clearEnvironmentVariables:__envScope.clear,
        setGlobalVariable:__globalScope.set,getGlobalVariable:__globalScope.get,clearGlobalVariable:__globalScope.unset,clearGlobalVariables:__globalScope.clear,
        setNextRequest:__setNext};
      // Legacy Postman request is a guest-only view, not the modern URL/body objects.
      // Resolve at read time so collection pre-scripts can set variables before signing.
      const __legacyResolve=value=>{
        let text=String(value??'');
        if(input.phase==='post')return text;
        for(let i=0;i<8;i++){
          const next=text.replace(/\{\{\s*(\$?[A-Za-z_]\w*)\s*\}\}|<<\s*([A-Za-z_]\w*)\s*>>/g,
            (match,curly,angle)=>curly?.startsWith("$")?input.dynamicValues?.[curly]??match:__get(curly||angle)??match);
          if(next===text)break;
          text=next;
        }
        return text;
      };
      const __requestUrlText=()=>{
        const raw=__legacyResolve(__request?.url?.raw??__request?.url);
        if(!__queryMutations.length&&!__request?.queryParams?.length)return raw;
        const parsed=new URL(raw);parsed.search='';for(const {key,value} of __request.url.query.all())parsed.searchParams.append(key,value);return parsed.toString();
      };
      // Keep the modern URL object (raw/path/toString), but accept common string
      // operations used by older signing helpers when passed pm.request.url directly.
      if(__request?.url && typeof __request.url==='object'){
        const __listAPI=(read,mutations)=>{
          const modify=(op,entry)=>{
            if(input.phase!=='pre')throw Error('Request can only be changed before sending');
            if(mutations.length>=100)throw Error('Request mutation quota exceeded');
            const key=String(typeof entry==='string'?entry:entry?.key??'');
            if(!key||entry?.type==='file'||entry?.disabled)throw Error('Expected enabled text parameter');
            mutations.push({op,key,...(op==='remove'?{}:{value:String(entry?.value??'')})});
          };
          const current=()=>{let list=read();for(const op of mutations){const key=__legacyResolve(op.key);const entry={key,value:__legacyResolve(op.value)};if(op.op==='remove')list=list.filter(x=>x.key!==key);else if(op.op==='upsert'){const i=list.findIndex(x=>x.key===key);list=list.filter(x=>x.key!==key);list.splice(i<0?list.length:i,0,entry);}else list.push(entry);}return list;};
          return {all:()=>current().map(x=>({...x})),get:key=>current().find(x=>x.key===key)?.value,has:key=>current().some(x=>x.key===key),toObject:()=>Object.fromEntries(current().map(x=>[x.key,x.value])),add:entry=>modify('add',entry),upsert:entry=>modify('upsert',entry),remove:key=>modify('remove',key)};
        };
        const queryRead=()=>[...Array.from(new URL(__legacyResolve(__request.url.raw)).searchParams,([key,value])=>({key,value})),...(__request.queryParams||[]).map(x=>({key:__legacyResolve(x.key),value:__legacyResolve(x.value)}))];
        const query=__listAPI(queryRead,__queryMutations);
        Object.defineProperty(__request.url,'query',{value:query,enumerable:false});
        if(__request.body&&['multipart','urlencoded'].includes(__request.body.mode)){
          const field=__request.body.mode==='multipart'?'formdata':'urlencoded',rows=__request.body[field]||[];
          __request.body[field]=__listAPI(()=>rows.map(x=>({...x,key:__legacyResolve(x.key),value:__legacyResolve(x.value)})),__formMutations);
        }
        for(const name of ['match','split','indexOf','substring']){
          Object.defineProperty(__request.url,name,{
            value(...args){return String.prototype[name].apply(__requestUrlText(),args)},
            enumerable:false
          });
        }
      }
      const request=__request?{
        get method(){return String(__request.method??'GET').toUpperCase()},
        get url(){return __requestUrlText()},
        get data(){
          const body=__request.body;
          return __legacyResolve(typeof body==='string'?body:body?.mode==='raw'?body.raw:'');
        },
        get headers(){return Object.fromEntries(Object.entries(__request.headers||{})
          .filter(([,value])=>typeof value!=='function').map(([key,value])=>[key,__legacyResolve(value)]))}
      }:null;
      // Guest-owned Buffer subset; no Node runtime, filesystem, or native allocation.
      class __FallbackBuffer extends Uint8Array {
        static from(value,encoding='utf8',length){
          if(typeof value!=='string'){
            if(typeof value==='number')throw TypeError('Buffer.from does not accept a number');
            if(value instanceof ArrayBuffer)return new Buffer(value,typeof encoding==='number'?encoding:0,length);
            if(value?.type==='Buffer'&&Array.isArray(value.data))return new Buffer(value.data);
            return new Buffer(value);
          }
          const enc=String(encoding).toLowerCase();
          if(enc==='utf8'||enc==='utf-8')return new Buffer(new TextEncoder().encode(value));
          if(enc==='hex'){const bytes=[];for(let i=0;i+1<value.length&&/^[0-9a-f]{2}$/i.test(value.slice(i,i+2));i+=2)bytes.push(parseInt(value.slice(i,i+2),16));return new Buffer(bytes);}
          if(enc==='base64'||enc==='base64url'){let text=value.replace(/-/g,'+').replace(/_/g,'/').replace(/[^A-Za-z0-9+/=]/g,'').split('=')[0];if(text.length%4===1)text=text.slice(0,-1);return new Buffer(Array.from(atob(text),c=>c.charCodeAt(0)));}
          if(['ascii','latin1','binary'].includes(enc))return new Buffer(value.split('').map(c=>c.charCodeAt(0)&255));
          throw Error('Unsupported Buffer encoding: '+encoding);
        }
        static alloc(size,fill=0,encoding){if(!Number.isInteger(size)||size<0||size>1048576)throw RangeError('Buffer allocation limit');const b=new Buffer(size);if(typeof fill==='number')b.fill(fill);else {const pattern=Buffer.from(fill,encoding);if(pattern.length)for(let i=0;i<b.length;i++)b[i]=pattern[i%pattern.length];}return b;}
        static isBuffer(value){return value instanceof Buffer;}
        static byteLength(value,encoding){return typeof value==='string'?Buffer.from(value,encoding).length:value.byteLength;}
        static concat(list,totalLength=list.reduce((n,x)=>n+x.length,0)){const result=Buffer.alloc(totalLength);let offset=0;for(const x of list){if(!(x instanceof Uint8Array))throw TypeError('Expected Uint8Array');const part=x.subarray(0,result.length-offset);result.set(part,offset);offset+=part.length;if(offset>=result.length)break;}return result;}
        toString(encoding='utf8',start=0,end=this.length){
          const bytes=this.subarray(Math.max(0,start),Math.max(0,end)),enc=String(encoding).toLowerCase();
          if(enc==='hex')return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
          if(enc==='utf8'||enc==='utf-8')return new TextDecoder().decode(bytes);
          if(enc==='base64'||enc==='base64url'){const text=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));return enc==='base64url'?text.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):text;}
          if(['ascii','latin1','binary'].includes(enc))return Array.from(bytes,b=>String.fromCharCode(enc==='ascii'?b&127:b)).join('');
          throw Error('Unsupported Buffer encoding: '+encoding);
        }
        slice(start,end){return this.subarray(start,end);}
        toJSON(){return {type:'Buffer',data:Array.from(this)};}
        equals(other){return other instanceof Uint8Array&&this.length===other.length&&this.every((x,i)=>x===other[i]);}
        readUInt32BE(offset=0){return new DataView(this.buffer,this.byteOffset,this.byteLength).getUint32(offset,false);}
        readUInt32LE(offset=0){return new DataView(this.buffer,this.byteOffset,this.byteLength).getUint32(offset,true);}
        writeUInt32BE(value,offset=0){if(!Number.isInteger(value)||value<0||value>4294967295)throw RangeError('Value outside uint32');new DataView(this.buffer,this.byteOffset,this.byteLength).setUint32(offset,value,false);return offset+4;}
        writeUInt32LE(value,offset=0){if(!Number.isInteger(value)||value<0||value>4294967295)throw RangeError('Value outside uint32');new DataView(this.buffer,this.byteOffset,this.byteLength).setUint32(offset,value,true);return offset+4;}
      }
      if(__librarySources?.buffer){
        const loadBuffer=()=>{
          const Buffer=__loadLibrary('buffer').Buffer;
          const from=Buffer.from, toString=Buffer.prototype.toString, byteLength=Buffer.byteLength;
          const encoding=e=>typeof e==='string'&&e.toLowerCase()==='base64url'?'base64':e;
          Buffer.from=function(value,enc,...args){return from.call(this,value,encoding(enc),...args);};
          Buffer.byteLength=function(value,enc){return byteLength.call(this,value,encoding(enc));};
          Buffer.prototype.toString=function(enc,...args){const text=toString.call(this,encoding(enc),...args);return typeof enc==='string'&&enc.toLowerCase()==='base64url'?text.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):text;};
          const isEncoding=Buffer.isEncoding;Buffer.isEncoding=e=>e==='base64url'||isEncoding(e);
          const alloc=Buffer.alloc;Buffer.alloc=function(size,...args){if(!Number.isInteger(size)||size<0||size>1048576)throw RangeError('Buffer allocation limit');return alloc.call(this,size,...args);};
          Object.defineProperty(globalThis,'Buffer',{value:Buffer,writable:true,configurable:true,enumerable:true});
          return Buffer;
        };
        Object.defineProperty(globalThis,'Buffer',{configurable:true,enumerable:true,get:loadBuffer,set:value=>Object.defineProperty(globalThis,'Buffer',{value,writable:true,configurable:true,enumerable:true})});
      }else globalThis.Buffer=__FallbackBuffer;
      const __words=bytes=>{const words=[];for(let i=0;i<bytes.length;i++)words[i>>>2]=(words[i>>>2]||0)|(bytes[i]<<(24-(i%4)*8));return CryptoJS.lib.WordArray.create(words,bytes.length);};
      const __fromWords=words=>new Buffer(Array.from({length:words.sigBytes},(_,i)=>(words.words[i>>>2]>>>(24-(i%4)*8))&255));
      const __nodeDigest=(algorithm,key)=>{
        const name=String(algorithm).toUpperCase();if(!['MD5','SHA1','SHA256','SHA384','SHA512'].includes(name))throw Error('Unsupported hash algorithm');
        const fn=globalThis.CryptoJS?.[key===undefined?name:'Hmac'+name];if(typeof fn!=='function')throw Error('Hash algorithm unavailable');
        const secret=key===undefined?undefined:__words(Buffer.from(key));let parts=[],size=0,done=false;
        const state={update(value,encoding){if(done)throw Error('Digest already called');const bytes=Buffer.from(value,encoding);size+=bytes.length;if(size>1048576)throw Error('Hash input limit exceeded');parts.push(bytes);return state;},digest(encoding){if(done)throw Error('Digest already called');done=true;const data=__words(Buffer.concat(parts));parts=[];const output=__fromWords(secret===undefined?fn(data):fn(data,secret));return encoding===undefined?output:output.toString(encoding);}};return state;
      };
      const __nodePbkdf2=(password,salt,iterations,keylen,digest)=>{
        if(!Number.isInteger(iterations)||iterations<1||iterations>100000||!Number.isInteger(keylen)||keylen<1||keylen>8192)throw RangeError('PBKDF2 quota exceeded');
        const hash=CryptoJS.algo[String(digest).toUpperCase()];if(!hash||!['SHA1','SHA256','SHA384','SHA512'].includes(String(digest).toUpperCase()))throw Error('Unsupported PBKDF2 digest');
        const pass=Buffer.from(password),saltBytes=Buffer.from(salt);if(pass.length>65536||saltBytes.length>65536)throw RangeError('PBKDF2 input quota exceeded');
        const words=CryptoJS.PBKDF2(__words(pass),__words(saltBytes),{keySize:Math.ceil(keylen/4),iterations,hasher:hash});return __fromWords(words).subarray(0,keylen);
      };
      const __nodeCrypto={pbkdf2Sync:__nodePbkdf2,pbkdf2:(password,salt,iterations,keylen,digest,callback)=>{
        if(typeof callback!=='function')throw TypeError('PBKDF2 requires a callback');
        const task=(async()=>{await Promise.resolve();let result;try{result=__nodePbkdf2(password,salt,iterations,keylen,digest);}catch(error){return callback(error);}return callback(null,result);})();task.catch(()=>{});__asyncTasks.push(task);
      },createHash:algorithm=>__nodeDigest(algorithm),createHmac:(algorithm,key)=>{if(key===undefined)throw TypeError('HMAC key is required');return __nodeDigest(algorithm,key);},randomBytes:size=>crypto.getRandomValues(Buffer.alloc(size)),randomUUID:()=>crypto.randomUUID(),get webcrypto(){return crypto;},get subtle(){return crypto.subtle;}};
      const require=(name)=>{
        if(name==='lodash')return __librarySources?__libraryDefault('lodash'):_;
        if(typeof name!=='string')throw TypeError('Expected package name');
        if(name.startsWith('node:'))name=name.slice(5);
        if(name==='csv-parse/lib/sync')return __loadLibrary('csv-parse/sync').parse;
        if(__librarySources&&Object.hasOwn(__librarySources,name))return name==='buffer'?{...__loadLibrary(name),Buffer}:__libraryDefault(name);
        if(name==='uuid')return {v4:()=>crypto.randomUUID()};
        if(name==='tv4')return __getTv4();
        if(name==='chai')return {expect};
        if(name==='buffer'||name==='node:buffer')return {Buffer};
        if(name==='crypto'||name==='node:crypto')return __nodeCrypto;
        if(name==='crypto-js') {
          if(!globalThis.CryptoJS)throw Error('crypto-js is not loaded');
          return globalThis.CryptoJS;
        }
        if(name==='pakpost:utils')return {now:()=>Date.now(),pick:(obj,keys)=>Object.fromEntries(keys.filter(k=>k in obj).map(k=>[k,obj[k]]))};
        throw Error('Package not available in Pakpost: '+name);
      };
      const __initialPrototypeKeys=new Set(Object.getOwnPropertyNames(Object.prototype));
      const __functionSource=Function.prototype.toString;
      let __scriptError=null;
      try{
        // Recreate only added helper functions, inside the *new* QuickJS VM.
        // Do not replay pre-request scripts, their side effects or host code.
        for(const [name,source] of Object.entries(input.legacyHelpers||{})){
          if(__initialPrototypeKeys.has(name))throw Error('Reserved legacy helper name');
          const helper=eval('('+source+')');
          if(typeof helper!=='function')throw Error('Invalid legacy helper');
          Object.defineProperty(Object.prototype,name,{value:helper,writable:true,configurable:true,enumerable:false});
        }
        await (async function(){
`;
    sourceStartLine=prefix.split('\n').length;
    const suffix=String.raw`
})();
        if(!__skip){
          for(let i=0,j=0;i<__pendingTests.length||j<__asyncTasks.length;){
            if(j<__asyncTasks.length)await __asyncTasks[j++];
            else await __pendingTests[i++];
          }
          for(const [name,value] of Object.entries(tests))__record(__tests,{name:__line(name),passed:Boolean(value),...(value?{}:{error:'Legacy assertion failed'})});
        }
      }catch(e){if(e!==__skipSignal)__scriptError={name:__line(e?.name||'Error'),message:__line(e?.message||e),stack:__line(e?.stack||'')}}
      const __legacyHelpers=Object.create(null);
      if(input.phase==='pre'&&!__scriptError){
        for(const name of Object.getOwnPropertyNames(Object.prototype)){
          if(__initialPrototypeKeys.has(name))continue;
          const desc=Object.getOwnPropertyDescriptor(Object.prototype,name);
          if(typeof desc?.value==='function')__legacyHelpers[name]=__functionSource.call(desc.value);
        }
      }
      return JSON.stringify({
        legacyHelpers:__legacyHelpers,
        variables:__allVars(),
        environmentVariables:__environment,
        collectionVariables:__collection,
        localVariables:__local,
        requestHeaderOverrides:__headerOverrides,
        requestHeaderRemovals:[...__headerRemovals],requestBodyOverride:__bodyOverride,
        visualization:__visualization,requestQueryMutations:__queryMutations,requestFormMutations:__formMutations,globalVariables:__globals,nextRequest:__nextRequest,skipRequest:__skip,
        logs:__logs,tests:__tests,scriptFault:__scriptError
      });
    })()`;
    const script=prefix+String(code)+suffix;
    let result=vm.evalCode(script,'pakpost-script.js');
    if(!result.error)result=await settleSandboxAsyncPromise(vm,runtime,result.value,deadline,asyncBridge.pending);
    if(result.error){
      const fault=vm.dump(result.error);result.error.dispose();
      const diagnostic=scriptDiagnostic(fault,{phase,code,sourceStartLine});
      self.postMessage({id,ok:true,data:{logs:[],tests:[],error:formatScriptDiagnostic(diagnostic),diagnostic}});
      return;
    }
    let output;
    try {
      if(vm.typeof(result.value)!=='string')throw new Error('Invalid script output.');
      output=vm.getString(result.value);
    } finally {result.value.dispose();}
    const data=parseScriptOutput(output);
    if(data.scriptFault){
      data.diagnostic=scriptDiagnostic(data.scriptFault,{phase,code,sourceStartLine});
      data.error=formatScriptDiagnostic(data.diagnostic);
    } else data.error=null;
    delete data.scriptFault;
    self.postMessage({id,ok:true,data});
  }catch(error){
    // Worker failures (e.g. missing crypto-js) have no reliable script location.
    self.postMessage({id,ok:false,error:error?.message||String(error)});
  }
  finally{asyncBridge?.close();activeHttp.clear();vm?.dispose();runtime?.dispose();}
};
