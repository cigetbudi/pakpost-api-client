// Script cookie access is explicitly authorized for the root origin only.
// Always use the same scoped jar as the HTTP transport, never browser cookies.
const NAME=/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const VALUE=/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/;
const publicCookie=c=>({name:c.name,value:c.value,domain:c.host,path:c.path,secure:c.secure,httpOnly:c.httpOnly,expires:c.expires});
export function createScriptCookies(access,origin,rootUrl){
  let count=0;
  function url(raw){
    if(typeof raw!=='string'||raw.length>8192)throw Error('Invalid cookie URL');
    const target=new URL(raw.includes('://')?raw:new URL(origin).protocol+'//'+raw);
    if(target.origin!==origin||target.username||target.password)throw Error('Cookie access requires the approved request origin');
    return target.href;
  }
  function list(raw,options){return access.list(url(raw),options).map(publicCookie);}
  function snapshot(response,actualUrl=rootUrl){return {cookies:list(actualUrl),responseCookies:response?access.response(response).map(publicCookie):[]};}
  function call(method,raw,...args){
    if(++count>40)throw Error('Cookie operation quota exceeded');
    const target=url(raw);let value=null;
    if(method==='get')value=list(target).find(c=>c.name===args[0])?.value??null;
    else if(method==='getAll')value=list(target,args[0]&&typeof args[0]==='object'?{http:args[0].http!==false,secure:args[0].secure}:{});
    else if(method==='set'){
      const [name,cookieValue]=args;
      if(typeof name!=='string'||!NAME.test(name)||typeof cookieValue!=='string'||!VALUE.test(cookieValue)||name.length+cookieValue.length>4000)throw Error('Invalid script cookie');
      access.set(target,`${name}=${cookieValue}; Path=/`);value=cookieValue;
    }else if(method==='unset'){
      if(typeof args[0]!=='string'||!NAME.test(args[0]))throw Error('Invalid cookie name');access.remove(target,args[0]);
    }else if(method==='clear')access.remove(target);
    else throw Error('Unsupported cookie operation');
    return {value,cookies:list(rootUrl)};
  }
  return {snapshot,call};
}
