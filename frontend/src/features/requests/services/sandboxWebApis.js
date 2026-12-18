// Pure, bounded browser utilities. The bridge accepts/returns JSON strings only;
// no host objects, callbacks, I/O, network or credentials are exposed.
const MAX_CHARS = 4 * 1024 * 1024;
const MAX_TOTAL_CHARS = 16 * 1024 * 1024;
const URL_FIELDS = ['href','origin','protocol','username','password','host','hostname','port','pathname','search','hash'];
const snapshot = url => Object.fromEntries(URL_FIELDS.map(key => [key,url[key]]));
const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
function fromHex(hex) {
  if(typeof hex !== 'string' || hex.length % 2 || !/^[0-9a-f]*$/i.test(hex)) throw new TypeError('Invalid byte data');
  const bytes = new Uint8Array(hex.length / 2);
  for(let i=0;i<bytes.length;i++) bytes[i]=parseInt(hex.slice(i*2,i*2+2),16);
  return bytes;
}
export function createWebUtilityBridge(deadline=Infinity) {
  let remaining = MAX_TOTAL_CHARS, calls = 1024;
  return raw => {
    try {
      if(typeof raw !== 'string' || raw.length > MAX_CHARS || (remaining -= raw.length) < 0 || --calls < 0 || Date.now() > deadline) throw Error('Web utility quota exceeded');
      const [op,...args] = JSON.parse(raw);
      let value;
      switch(op) {
        case 'url': value=snapshot(new URL(args[0],args[1]??undefined)); break;
        case 'urlSet': {
          const [href,key,next]=args;
          if(key==='origin'||!URL_FIELDS.includes(key)) throw Error('Unsupported URL property');
          const url=new URL(href); url[key]=String(next); value=snapshot(url); break;
        }
        case 'params': value=Array.from(new URLSearchParams(args[0])); break;
        case 'paramsString': value=new URLSearchParams(args[0]).toString(); break;
        case 'encode': value=toHex(new TextEncoder().encode(args[0])); break;
        case 'decode': {
          const decoder=new TextDecoder(args[0],{fatal:args[1]===true,ignoreBOM:args[2]===true});
          value={encoding:decoder.encoding,text:decoder.decode(fromHex(args[3]))}; break;
        }
        case 'btoa': value=btoa(args[0]); break;
        case 'atob': value=atob(args[0]); break;
        default: throw Error('Unsupported web utility');
      }
      const result=JSON.stringify({value});
      if(result.length>MAX_CHARS||(remaining-=result.length)<0||Date.now()>deadline) throw Error('Web utility quota exceeded');
      return result;
    }catch(error){return JSON.stringify({error:String(error?.message||error).slice(0,500)});}
  };
}

export const webUtilityGuest = String.raw`(function(bridge){
  delete globalThis.__pakpostWebUtility;
  const jsonStringify=JSON.stringify, jsonParse=JSON.parse;
  function call(op,...args){
    const reply=jsonParse(bridge(jsonStringify([op,...args])));
    if(reply.error)throw new TypeError(reply.error);
    return reply.value;
  }
  function bytes(input){
    if(input instanceof ArrayBuffer)return new Uint8Array(input);
    if(ArrayBuffer.isView(input))return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
    throw new TypeError('Expected an ArrayBuffer or typed array');
  }
  function hex(input){
    const data=bytes(input);
    if(data.length>1048576)throw new RangeError('Web utility input too large');
    return Array.from(data,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function unhex(value){const out=new Uint8Array(value.length/2);for(let i=0;i<out.length;i++)out[i]=parseInt(value.slice(i*2,i*2+2),16);return out;}
  class TextEncoder {
    get encoding(){return 'utf-8';}
    encode(input=''){return unhex(call('encode',String(input)));}
    encodeInto(input,destination){
      if(!(destination instanceof Uint8Array))throw new TypeError('Expected Uint8Array destination');
      let read=0,written=0;
      const text=String(input);
      // Determine the longest prefix that fits without splitting a UTF-8 character.
      const encoded=this.encode(text);
      const capacity=Math.min(destination.length,encoded.length);
      for(const char of text){
        const cp=char.codePointAt(0), length=cp<=127?1:cp<=2047?2:cp<=65535?3:4;
        if(written+length>capacity)break;
        read+=char.length;written+=length;
      }
      destination.set(encoded.subarray(0,written));return {read,written};
    }
  }
  const decoders=new WeakMap();
  class TextDecoder {
    constructor(label='utf-8',options={}){
      const fatal=Boolean(options.fatal),ignoreBOM=Boolean(options.ignoreBOM);
      const encoding=call('decode',String(label),fatal,ignoreBOM,'').encoding;
      decoders.set(this,{encoding,fatal,ignoreBOM});
    }
    get encoding(){return decoders.get(this).encoding;}
    get fatal(){return decoders.get(this).fatal;}
    get ignoreBOM(){return decoders.get(this).ignoreBOM;}
    decode(input=new Uint8Array(),options={}){
      if(options.stream)throw new TypeError('Streaming TextDecoder is not supported');
      return call('decode',this.encoding,this.fatal,this.ignoreBOM,hex(input)).text;
    }
  }
  const paramsState=new WeakMap(), urlState=new WeakMap();
  const state=p=>paramsState.get(p);
  const update=p=>{const s=state(p);if(s.owner){const u=urlState.get(s.owner);u.fields=call('urlSet',u.fields.href,'search',p.toString());}};
  class URLSearchParams {
    constructor(input=''){
      let source=input;
      if(input instanceof URLSearchParams)source=Array.from(input);
      else if(input!=null&&typeof input==='object'&&typeof input[Symbol.iterator]==='function')source=Array.from(input,p=>Array.from(p,String));
      else if(input!=null&&typeof input==='object')source=Object.entries(input).map(([k,v])=>[k,String(v)]);
      else source=String(input);
      paramsState.set(this,{pairs:call('params',source),owner:null});
    }
    get size(){return state(this).pairs.length;}
    append(name,value){state(this).pairs.push([String(name),String(value)]);update(this);}
    delete(name,value){name=String(name);const match=arguments.length>1&&value!==undefined;state(this).pairs=state(this).pairs.filter(p=>p[0]!==name||(match&&p[1]!==String(value)));update(this);}
    get(name){return state(this).pairs.find(p=>p[0]===String(name))?.[1]??null;}
    getAll(name){return state(this).pairs.filter(p=>p[0]===String(name)).map(p=>p[1]);}
    has(name,value){return arguments.length>1&&value!==undefined?this.getAll(name).includes(String(value)):this.get(name)!==null;}
    set(name,value){name=String(name);value=String(value);const pairs=state(this).pairs;const first=pairs.findIndex(p=>p[0]===name);if(first<0)pairs.push([name,value]);else{pairs[first]=[name,value];state(this).pairs=pairs.filter((p,i)=>p[0]!==name||i===first);}update(this);}
    sort(){state(this).pairs.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);update(this);}
    *entries(){for(let i=0;i<state(this).pairs.length;i++)yield [...state(this).pairs[i]];}
    *keys(){for(const [k] of this)yield k;}
    *values(){for(const [,v] of this)yield v;}
    [Symbol.iterator](){return this.entries();}
    forEach(fn,thisArg){for(const [k,v] of this)fn.call(thisArg,v,k,this);}
    toString(){return call('paramsString',state(this).pairs);}
  }
  class URL {
    constructor(input,base){
      const fields=call('url',String(input),base===undefined?null:String(base));
      const params=new URLSearchParams(fields.search);urlState.set(this,{fields,params});state(params).owner=this;
    }
    get searchParams(){return urlState.get(this).params;}
    toString(){return this.href;}
    toJSON(){return this.href;}
    static canParse(input,base){try{new URL(input,base);return true;}catch{return false;}}
    static parse(input,base){try{return new URL(input,base);}catch{return null;}}
  }
  for(const field of ['href','origin','protocol','username','password','host','hostname','port','pathname','search','hash']){
    Object.defineProperty(URL.prototype,field,{enumerable:true,configurable:true,get(){return urlState.get(this).fields[field];},...(field==='origin'?{}:{set(value){const u=urlState.get(this);u.fields=call('urlSet',u.fields.href,field,String(value));if(field==='href'||field==='search')state(u.params).pairs=call('params',u.fields.search);}})});
  }
  Object.assign(globalThis,{TextEncoder,TextDecoder,URL,URLSearchParams,btoa:input=>call('btoa',String(input)),atob:input=>call('atob',String(input))});
})(globalThis.__pakpostWebUtility);`;

export function installSandboxWebApis(vm,deadline) {
  const call=createWebUtilityBridge(deadline);
  const bridge=vm.newFunction('pakpostWebUtility',raw=>vm.newString(call(vm.typeof(raw)==='string'?vm.getString(raw):null)));
  try{vm.setProp(vm.global,'__pakpostWebUtility',bridge);}finally{bridge.dispose();}
  const result=vm.evalCode(webUtilityGuest,'pakpost-web-apis.js');
  if(result.error){try{throw Error('Cannot initialize web utilities: '+JSON.stringify(vm.dump(result.error)));}finally{result.error.dispose();}}
  result.value.dispose();
}
