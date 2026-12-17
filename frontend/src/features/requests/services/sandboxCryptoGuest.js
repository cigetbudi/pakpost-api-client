// Guest-only Web Crypto subset. Keys/bytes never leave the isolated VM.
// CryptoJS is already bundled locally and is loaded after the entropy shim.
export const sandboxCryptoGuest = String.raw`
  const keys=new WeakMap();
  let cryptoCalls=128, cryptoBytes=8*1024*1024;
  const algName=value=>String(typeof value==='string'?value:value?.name).toUpperCase();
  const hashNames={'SHA-1':'SHA1','SHA-256':'SHA256','SHA-384':'SHA384','SHA-512':'SHA512'};
  const blockLengths={'SHA-1':512,'SHA-256':512,'SHA-384':1024,'SHA-512':1024};
  const fail=(name,message)=>{const error=new Error(message);error.name=name;throw error;};
  function quota(length){if(--cryptoCalls<0||length>1048576||(cryptoBytes-=length)<0)fail('QuotaExceededError','Crypto operation quota exceeded');}
  function byteView(input){
    if(input instanceof ArrayBuffer)return new Uint8Array(input);
    if(ArrayBuffer.isView(input))return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
    throw new TypeError('Expected BufferSource');
  }
  function hashName(input){const name=algName(input);if(!Object.prototype.hasOwnProperty.call(hashNames,name))fail('NotSupportedError','Unsupported hash algorithm');return name;}
  function words(bytes){const out=[];for(let i=0;i<bytes.length;i++)out[i>>>2]|=bytes[i]<<(24-(i%4)*8);return CryptoJS.lib.WordArray.create(out,bytes.length);}
  function output(wordArray){const result=new Uint8Array(wordArray.sigBytes);for(let i=0;i<result.length;i++)result[i]=(wordArray.words[i>>>2]>>>(24-(i%4)*8))&255;return result.buffer;}
  class CryptoKey {
    constructor(){throw new TypeError('Illegal constructor');}
    get type(){return keys.get(this).type;}
    get extractable(){return keys.get(this).extractable;}
    get algorithm(){const {hash,length}=keys.get(this);return {name:'HMAC',hash:{name:hash},length};}
    get usages(){return [...keys.get(this).usages];}
  }
  const subtle=Object.freeze({
    async importKey(format,keyData,algorithm,extractable,keyUsages){
      if(format!=='raw'||algName(algorithm)!=='HMAC')fail('NotSupportedError','Only raw HMAC keys are supported');
      const hash=hashName(algorithm.hash), raw=byteView(keyData);quota(raw.length);
      if(!raw.length)fail('DataError','HMAC key must not be empty');
      const length=algorithm.length===undefined?raw.length*8:Number(algorithm.length);
      if(!Number.isInteger(length)||length<=raw.length*8-8||length>raw.length*8)fail('DataError','Invalid HMAC key length');
      const usages=Array.from(keyUsages,String);
      if(!usages.length||usages.some(x=>x!=='sign'&&x!=='verify'))fail('SyntaxError','Invalid HMAC key usages');
      const data=new Uint8Array(raw);if(length%8)data[data.length-1]&=255<<(8-length%8);
      const key=Object.create(CryptoKey.prototype);keys.set(key,{type:'secret',hash,length,extractable:Boolean(extractable),usages:[...new Set(usages)],data});return Object.freeze(key);
    },
    async generateKey(algorithm,extractable,keyUsages){
      if(algName(algorithm)!=='HMAC')fail('NotSupportedError','Only HMAC key generation is supported');
      const hash=hashName(algorithm.hash), length=algorithm.length===undefined?blockLengths[hash]:Number(algorithm.length);
      if(!Number.isInteger(length)||length<1||length>524288)fail('DataError','Invalid HMAC key length');
      const data=getRandomValues(new Uint8Array(Math.ceil(length/8)));
      return subtle.importKey('raw',data,{name:'HMAC',hash,length},extractable,keyUsages);
    },
    async exportKey(format,key){
      if(format!=='raw')fail('NotSupportedError','Only raw HMAC export is supported');
      const k=keys.get(key);if(!k||!k.extractable)fail('InvalidAccessError','Key is not extractable');quota(k.data.length);return k.data.slice().buffer;
    },
    async sign(algorithm,key,data){return hmac('sign',algorithm,key,data);},
    async verify(algorithm,key,signature,data){
      const expected=new Uint8Array(hmac('verify',algorithm,key,data)),actual=byteView(signature);
      let difference=actual.length^expected.length;for(let i=0;i<expected.length;i++)difference|=expected[i]^(actual[i]??0);return difference===0;
    },
    async digest(algorithm,data){const hash=hashName(algorithm),input=byteView(data);quota(input.length);return output(CryptoJS[hashNames[hash]](words(input)));}
  });
  function hmac(usage,algorithm,key,data){
    if(algName(algorithm)!=='HMAC')fail('NotSupportedError','Only HMAC signatures are supported');
    const k=keys.get(key);if(!k||!k.usages.includes(usage))fail('InvalidAccessError','Invalid HMAC key or usage');
    const input=byteView(data);quota(input.length+k.data.length);return output(CryptoJS['Hmac'+hashNames[k.hash]](words(input),words(k.data)));
  }
  const randomUUID=()=>{
    const b=getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    const hex=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  };
  Object.defineProperty(globalThis,'CryptoKey',{value:CryptoKey,writable:false,configurable:false});
`;
