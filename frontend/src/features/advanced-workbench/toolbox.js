import {text,parse} from './engine.js';
const enc=new TextEncoder();
function encode64(bytes){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
function decode64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
export function jwtInspection(input,now=Date.now()){
  const parts=text(input).split('.');if(parts.length!==3)throw Error('Expected a three-part signed JWT');
  const decode=s=>parse(new TextDecoder('utf-8',{fatal:true}).decode(decode64(s.replace(/-/g,'+').replace(/_/g,'/'))));
  const header=decode(parts[0]),payload=decode(parts[1]);const notes=['Decoded only; signature and trust are NOT verified.'];
  if(header?.alg==='none')notes.push('Unsecured alg=none');if(typeof payload?.exp==='number'&&now/1000>=payload.exp)notes.push('Expired according to unverified exp claim');if(typeof payload?.nbf==='number'&&now/1000<payload.nbf)notes.push('Not yet valid according to unverified nbf claim');
  return {header,payload,notes};
}
export async function transform(tool,input,key=''){
  text(input);text(key);switch(tool){
    case 'jwt':return JSON.stringify(jwtInspection(input),null,2);
    case 'base64-encode':return encode64(enc.encode(input));
    case 'base64-decode':return new TextDecoder('utf-8',{fatal:true}).decode(decode64(input));
    case 'url-encode':return encodeURIComponent(input);
    case 'url-decode':return decodeURIComponent(input);
    case 'json':return text(JSON.stringify(parse(input),null,2),1_048_576);
    case 'uuid':return crypto.randomUUID();
    case 'sha256':return [...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(input)))].map(x=>x.toString(16).padStart(2,'0')).join('');
    case 'hmac':{const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return encode64(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(input))));}
    default:throw Error('Unknown utility');
  }
}
export function regexJob(input,pattern,flags,signal){
  text(input,65536);text(pattern,512);if(!/^[dgimsuvy]*$/.test(flags))throw Error('Invalid flags');
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(Error('Cancelled'));return;}
    const worker=new Worker(new URL('./regex.worker.js',import.meta.url),{type:'module'});
    let timer;const finish=(fn,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker.terminate();fn(value);};const cancel=()=>finish(reject,Error('Cancelled'));
    signal?.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>finish(reject,Error('Regex time limit exceeded')),1000);
    worker.onmessage=e=>e.data.error?finish(reject,Error(e.data.error)):finish(resolve,e.data.output);worker.onerror=()=>finish(reject,Error('Regex worker failed'));
    try{worker.postMessage({input,pattern,flags});}catch(e){finish(reject,e);}
  });
}
