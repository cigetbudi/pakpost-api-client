// Native worker WebCrypto adapter. Key handles are opaque and phase-local.
export const sandboxNativeCryptoGuest=String.raw`
  const nativeKeys=new WeakMap();
  class CryptoKey {
    constructor(){throw TypeError('Illegal constructor');}
    get type(){return nativeKeys.get(this).type;}
    get extractable(){return nativeKeys.get(this).extractable;}
    get algorithm(){return JSON.parse(JSON.stringify(nativeKeys.get(this).algorithm));}
    get usages(){return [...nativeKeys.get(this).usages];}
  }
  function encodeNative(value){
    if(nativeKeys.has(value))return {$key:nativeKeys.get(value).$key};
    if(value instanceof ArrayBuffer||ArrayBuffer.isView(value)){
      const bytes=value instanceof ArrayBuffer?new Uint8Array(value):new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
      if(bytes.length>1048576)throw RangeError('Crypto bytes quota exceeded');
      return {$bytes:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')};
    }
    if(Array.isArray(value))return value.map(encodeNative);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encodeNative(v)]));
    return value;
  }
  function decodeNative(value){
    if(value&&typeof value==='object'){
      if(Object.hasOwn(value,'$key')){const key=Object.create(CryptoKey.prototype);nativeKeys.set(key,value);return Object.freeze(key);}
      if(Object.hasOwn(value,'$bytes')){const hex=value.$bytes,b=new Uint8Array(hex.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(hex.slice(i*2,i*2+2),16);return b.buffer;}
      if(value.publicKey&&value.privateKey)return {publicKey:decodeNative(value.publicKey),privateKey:decodeNative(value.privateKey)};
    }return value;
  }
  const subtle=Object.freeze(Object.fromEntries(['importKey','exportKey','generateKey','sign','verify','digest','encrypt','decrypt','deriveBits','deriveKey'].map(name=>[name,async(...args)=>{
    const reply=JSON.parse(await nativeBridge(JSON.stringify(['crypto',name,args.map(encodeNative)])));
    if(reply.error){const error=Error(reply.error.message);error.name=reply.error.name;throw error;}
    return decodeNative(reply.value);
  }])));
  const randomUUID=()=>{const b=getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');};
  Object.defineProperty(globalThis,'CryptoKey',{value:CryptoKey,writable:false,configurable:false});
`;
