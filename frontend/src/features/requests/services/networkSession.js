/** Isolated, bounded in-memory cookies for Native and Secure Proxy only. */
const COOKIE_NAME=/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const COOKIE_VALUE=/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/;
const MAX_COOKIES=100, MAX_HEADER=4096;
export const supportsNetworkControls=mode=>mode==='native'||mode==='proxy';
export const ALPN_KEY='pakpost_enable_alpn_v1';
export function readAlpn(storage){try{return (storage??globalThis.localStorage)?.getItem(ALPN_KEY)!=='false';}catch{return true;}}
export function writeAlpn(storage,value){try{(storage??globalThis.localStorage)?.setItem(ALPN_KEY,String(Boolean(value)));}catch{/* optional preference */}}
function destination(raw){try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch{return null;}}
function defaultPath(path){const i=path.lastIndexOf('/');return i<=0?'/':path.slice(0,i);}
function pathMatches(request,cookie){return request===cookie||request.startsWith(cookie)&&(cookie.endsWith('/')||request[cookie.length]==='/');}
function parseCookie(raw,url,now){
  if(typeof raw!=='string'||raw.length>4096||/[\r\n\x00-\x1f\x7f]/.test(raw))return null;
  const [pair,...parts]=raw.split(';'),eq=pair.indexOf('=');if(eq<=0)return null;
  const name=pair.slice(0,eq).trim(),value=pair.slice(eq+1).trim();
  const unquoted=value.startsWith('\"')&&value.endsWith('\"')?value.slice(1,-1):value;
  if(!COOKIE_NAME.test(name)||!COOKIE_VALUE.test(unquoted))return null;
  let path=defaultPath(url.pathname),secure=false,httpOnly=false,expires=null,maxAge=null,domain=false;
  for(const part of parts){const i=part.indexOf('='),key=(i<0?part:part.slice(0,i)).trim().toLowerCase(),v=i<0?'':part.slice(i+1).trim();
    if(key==='domain'){
      // No public-suffix dependency: never accept broader parent-domain cookies.
      if(!v||v.replace(/^\./,'').toLowerCase()!==url.hostname.toLowerCase())return null;
      domain=true;
    }else if(key==='path'&&v.startsWith('/'))path=v;
    else if(key==='secure')secure=true;
    else if(key==='httponly')httpOnly=true;
    else if(key==='partitioned')return null; // No browser partition key is available.
    else if(key==='max-age'&&/^-?\d+$/.test(v))maxAge=Number(v);
    else if(key==='expires'){const t=Date.parse(v);if(Number.isFinite(t))expires=t;}
  }
  if(secure&&url.protocol!=='https:')return null;
  if(name.toLowerCase().startsWith('__secure-')&&!secure)return null;
  if(name.toLowerCase().startsWith('__host-')&&(!secure||domain||path!=='/'||!parts.some(p=>/^\s*path\s*=\s*\/\s*$/i.test(p))))return null;
  if(maxAge!==null)expires=maxAge<=0?0:now+Math.min(maxAge,34560000)*1000;
  return {name,value,host:url.hostname,path,secure,httpOnly,expires};
}
export function createCookieJar({clock=()=>Date.now()}={}){
  const cookies=new Map(),listeners=new Set();let epoch=0,enabled=true,serial=0;
  const notify=()=>{for(const fn of listeners)fn();};
  const prune=()=>{for(const [id,c] of cookies)if(c.expires!==null&&c.expires<=clock())cookies.delete(id);};
  const clear=()=>{epoch++;cookies.clear();notify();};
  function store(raw,url){
    const c=parseCookie(raw,url,clock());if(!c)return false;
    const id=JSON.stringify([c.host,c.path,c.name]);
    // An insecure response cannot replace or shadow a secure cookie of the same name.
    if(url.protocol!=='https:'&&[...cookies.values()].some(x=>x.secure&&x.host===c.host&&x.name===c.name))return false;
    if(c.expires!==null&&c.expires<=clock()){cookies.delete(id);return true;}
    const created=cookies.get(id)?.created??++serial;
    cookies.delete(id);cookies.set(id,{...c,id,created});
    while(cookies.size>MAX_COOKIES)cookies.delete(cookies.keys().next().value);
    return true;
  }
  function capture(raw,lines,ticket=epoch){
    const url=destination(raw);if(!enabled||!url||ticket!==epoch||!Array.isArray(lines))return 0;
    prune();let count=0;for(const line of lines.slice(0,100))if(store(line,url))count++;
    if(count)notify();return count;
  }
  function prepare(command){
    const ticket=epoch,url=destination(command.url);if(!enabled||!url)return ticket;
    // Explicit or script-supplied Cookie always wins. Never merge or replace it.
    if(Object.keys(command.headers||{}).some(k=>k.toLowerCase()==='cookie'))return ticket;
    prune();const matched=[...cookies.values()].filter(c=>c.host===url.hostname&&(!c.secure||url.protocol==='https:')&&pathMatches(url.pathname,c.path)).sort((a,b)=>b.path.length-a.path.length||a.created-b.created);
    const value=matched.map(c=>`${c.name}=${c.value}`).join('; ');
    if(value.length>MAX_HEADER)throw Error('Cookie header exceeds 4096 bytes. Remove unused cookies.');
    if(value)command.headers={...command.headers,Cookie:value};return ticket;
  }
  return {prepare,capture,clear,list:()=>{prune();return [...cookies.values()].map(c=>({...c}));},
    remove:id=>{epoch++;cookies.delete(id);notify();},get enabled(){return enabled;},
    setEnabled:value=>{enabled=Boolean(value);clear();},subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
}
export function createNetworkSession({mode,scope,workspaceId,isCurrent=()=>true,readPreference=()=>readAlpn()}={}){
  const jar=createCookieJar();const supported=supportsNetworkControls(mode);
  function prepare(command,source){if(!isCurrent())throw Error('Network context changed. Send again.');if(!supported)return null;
    command.enableAlpn=readPreference();
    if(source?.scope&&(source.scope!==scope||(source.scope==='workspace'&&source.workspaceId!==workspaceId)))return null;
    return jar.prepare(command);}
  function receive(command,response,ticket){if(!isCurrent())throw Error('Network context changed. Send again.');
    if(supported&&ticket!==null)jar.capture(command.url,response?.setCookies,ticket);
    if(!response||!Object.hasOwn(response,'setCookies'))return response;
    const {setCookies,...rest}=response;return rest;
  }
  function publicResponse(response){
    // Do not persist cookie values in response/draft/history snapshots.
    if(!supported||!response?.headers)return response;
    return {...response,headers:Object.fromEntries(Object.entries(response.headers).map(([k,v])=>[k,k.toLowerCase()==='set-cookie'?'[REDACTED]':v]))};
  }
  async function send(command,dispatch,source){const ticket=prepare(command,source);return publicResponse(receive(command,await dispatch(command),ticket));}
  return {jar,mode,supported,prepare,receive,publicResponse,send};
}
