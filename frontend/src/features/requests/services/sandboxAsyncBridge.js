// Narrow, per-phase async capability: only delay, WebCrypto and the injected
// request transport. The guest never receives a host object or a raw fetch API.
const MAX_MESSAGE=2*1024*1024;
const fail=(message,name='Error')=>Object.assign(new Error(message),{name});
const algorithms=new Set(['HMAC','SHA-1','SHA-256','SHA-384','SHA-512','AES-CBC','AES-GCM','AES-CTR','RSA-PSS','RSASSA-PKCS1-V1_5','RSA-OAEP','ECDSA','ECDH','PBKDF2','HKDF']);
const ops=new Set(['importKey','exportKey','generateKey','sign','verify','digest','encrypt','decrypt','deriveBits','deriveKey']);
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export function createAsyncOperations({hostCrypto=globalThis.crypto,sendRequest,cookieOperation,runRequest,vaultOperation,deadline=Infinity}={}){
  const keys=new Map();let count=0,cryptoCount=0,httpCount=0,savedCount=0,vaultCount=0,total=0;let closed=false, pendingCrypto=0, pendingCalls=0, cryptoWork=0;
  function check(){if(closed||Date.now()>deadline)throw fail('Script execution timed out.');}
  function decode(value,depth=0){
    if(depth>12)throw fail('Crypto argument nesting exceeded');
    if(Array.isArray(value))return value.map(v=>decode(v,depth+1));
    if(!isRecord(value))return value;
    if(Object.hasOwn(value,'$bytes')){
      const h=value.$bytes;if(typeof h!=='string'||h.length>MAX_MESSAGE||h.length%2||!/^[a-f0-9]*$/i.test(h))throw fail('Invalid crypto bytes');
      const b=new Uint8Array(h.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(h.slice(i*2,i*2+2),16);return b;
    }
    if(Object.hasOwn(value,'$key')){const key=keys.get(value.$key);if(!key)throw fail('Unknown crypto key','InvalidAccessError');return key;}
    const out={};for(const [k,v] of Object.entries(value)){
      if(['__proto__','constructor','prototype'].includes(k))throw fail('Invalid crypto argument');
      out[k]=decode(v,depth+1);
    }return out;
  }
  function checkAlgorithm(value){
    const name=String(typeof value==='string'?value:value?.name).toUpperCase();
    if(!algorithms.has(name))throw fail('Unsupported cryptographic algorithm','NotSupportedError');
    if(value?.hash)checkAlgorithm(value.hash);
    if(value?.iterations!==undefined&&(!Number.isSafeInteger(value.iterations)||value.iterations<1||value.iterations>1000000))throw fail('PBKDF2 iteration quota exceeded');
    if(value?.modulusLength!==undefined&&(!Number.isInteger(value.modulusLength)||value.modulusLength<1024||value.modulusLength>4096))throw fail('RSA modulus quota exceeded');
    if(value?.length!==undefined&&(!Number.isInteger(value.length)||value.length<1||value.length>65536))throw fail('Crypto length quota exceeded');
  }
  function encode(value){
    if(value instanceof ArrayBuffer)return {$bytes:hex(new Uint8Array(value))};
    if(value&&typeof value==='object'&&'extractable' in value&&'algorithm' in value&&'usages' in value&&'type' in value){
      if(keys.size>=64)throw fail('Crypto key quota exceeded');
      const id=keys.size+1;keys.set(id,value);return {$key:id,type:value.type,algorithm:value.algorithm,extractable:value.extractable,usages:value.usages};
    }
    if(value?.publicKey&&value?.privateKey)return {publicKey:encode(value.publicKey),privateKey:encode(value.privateKey)};
    return value;
  }
  const algorithmPositions={importKey:[2],generateKey:[0],sign:[0],verify:[0],digest:[0],encrypt:[0],decrypt:[0],deriveBits:[0],deriveKey:[0,2]};
  // Native crypto runs outside the QuickJS CPU interrupt. Bound both in-flight
  // operations and cumulative expensive work before dispatching to WebCrypto.
  const digestBytes={'SHA-1':20,'SHA-256':32,'SHA-384':48,'SHA-512':64};
  function chargeCrypto(name,values){
    let work=1;
    if(name==='deriveBits'||name==='deriveKey'){
      const algorithm=values[0];
      if(String(algorithm?.name).toUpperCase()==='PBKDF2'){
        const hash=String(algorithm.hash?.name??algorithm.hash).toUpperCase();
        const targetHash=String(values[2]?.hash?.name??values[2]?.hash).toUpperCase();
        const bits=name==='deriveBits'?values[2]:(values[2]?.length??(['SHA-384','SHA-512'].includes(targetHash)?1024:512));
        work=algorithm.iterations*Math.max(1,Math.ceil(bits/(8*(digestBytes[hash]||20))));
      }
    }
    if(name==='generateKey'&&String(values[0]?.name).toUpperCase().startsWith('RSA'))work=500000;
    if(!Number.isSafeInteger(work)||cryptoWork+work>2000000)throw fail('Crypto work quota exceeded');
    cryptoWork+=work;
    for(const value of values){if(value?.algorithm?.modulusLength>4096)throw fail('RSA modulus quota exceeded');}
    if(name==='importKey'){
      const data=values[1];
      if(ArrayBuffer.isView(data)&&data.byteLength>65536)throw fail('Crypto key input quota exceeded');
      if(values[0]==='jwk'&&data?.kty==='RSA'&&(typeof data.n!=='string'||data.n.length>683))throw fail('RSA modulus quota exceeded');
    }
  }
  async function call(raw){
    let admitted=false;
    try{
      check();if(typeof raw!=='string'||raw.length>MAX_MESSAGE||(total+=raw.length)>12*MAX_MESSAGE||++count>256)throw fail('Async capability quota exceeded');
      if(pendingCalls>=32)throw fail('Concurrent async capability quota exceeded');
      pendingCalls++;admitted=true;
      const [op,...args]=JSON.parse(raw);let value;
      if(op==='delay'){
        const ms=args[0];if(!Number.isFinite(ms)||ms<0||ms>2500)throw fail('Timer delay exceeds 2500 ms');
        await new Promise(resolve=>setTimeout(resolve,ms));value=null;
      }else if(op==='http'){
        if(!sendRequest)throw fail('Script HTTP requests are not authorized for this execution');
        if(++httpCount>5)throw fail('Maximum 5 script HTTP requests per phase');
        value=await sendRequest(args[0]);
      }else if(op==='vault'){
        if(!vaultOperation||++vaultCount>20)throw fail('Vault access not authorized or quota exceeded');value=await vaultOperation(args);
      }else if(op==='saved'){
        if(!runRequest||++savedCount>3)throw fail('Saved request not authorized or quota exceeded');value=await runRequest(args[0]);
      }else if(op==='cookie'){
        if(!cookieOperation)throw fail('Script cookie access is not authorized');value=await cookieOperation(...args);
      }else if(op==='crypto'){
        const [name,encoded]=args;if(!ops.has(name)||!Array.isArray(encoded)||++cryptoCount>128||!hostCrypto?.subtle)throw fail('Unsupported crypto operation or quota exceeded');
        const values=decode(encoded);for(const index of algorithmPositions[name]||[])checkAlgorithm(values[index]);
        if(name==='deriveBits'&&(!Number.isInteger(values[2])||values[2]<1||values[2]>65536))throw fail('Derived bits quota exceeded');
        if(pendingCrypto>=4)throw fail('Concurrent crypto quota exceeded');
        chargeCrypto(name,values);pendingCrypto++;
        try{
          const result=await hostCrypto.subtle[name](...values);check();
          if(result?.algorithm?.modulusLength>4096)throw fail('RSA modulus quota exceeded');
          value=encode(result);
        }finally{pendingCrypto--;}
      }else throw fail('Unsupported async capability');
      check();const result=JSON.stringify({value});if(result.length>MAX_MESSAGE||(total+=result.length)>12*MAX_MESSAGE)throw fail('Async response quota exceeded');return result;
    }catch(e){return JSON.stringify({error:{name:String(e?.name||'Error').slice(0,80),message:String(e?.message||'Async operation failed').slice(0,500)}});}
    finally{if(admitted)pendingCalls--;}
  }
  return {call,close(){closed=true;keys.clear();}};
}

export function installSandboxAsyncBridge(vm,operations){
  let closed=false;const pending=new Set();
  const bridge=vm.newFunction('pakpostAsync',raw=>{
    const deferred=vm.newPromise();pending.add(deferred);
    const handle=deferred.handle.dup();
    operations.call(vm.typeof(raw)==='string'?vm.getString(raw):null).then(result=>{
      if(closed)return;
      const value=vm.newString(result);
      try{deferred.resolve(value);}finally{value.dispose();pending.delete(deferred);deferred.dispose();}
    }).catch(()=>{if(!closed){pending.delete(deferred);deferred.dispose();}});
    return handle;
  });
  try{vm.setProp(vm.global,'__pakpostAsyncBridge',bridge);}finally{bridge.dispose();}
  return {pending:()=>pending.size,close(){closed=true;operations.close();for(const p of pending)p.dispose();pending.clear();}};
}
