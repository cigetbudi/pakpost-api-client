// Local-only, static fixtures. Never resolve environment variables, auth or scripts.
export const MOCK_MAX_ROUTES=32;
export const MOCK_MAX_BODY=64000;
const METHODS=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
const validPath=path=>typeof path==='string'&&path.length<=512&&/^\/(?!\/)[A-Za-z0-9/._~%!$&'()+,;=:@-]*$/.test(path);
const byteLength=value=>new TextEncoder().encode(value).length;

export function mockPathFromUrl(value){
  const raw=String(value??'').trim();
  // A base URL placeholder is common for saved requests. Do not resolve it.
  const template=/^(?:\{\{\s*[A-Za-z_]\w*\s*\}\}|<<\s*[A-Za-z_]\w*\s*>>)(\/[^?#]*)?(?:[?#].*)?$/.exec(raw);
  if(template)return validPath(template[1]||'/')?template[1]||'/':'';
  if(raw.startsWith('/')){const path=raw.split(/[?#]/,1)[0];return validPath(path)?path:'';}
  if(!/^https?:\/\//i.test(raw)||/[{}<>]/.test(raw.split(/[?#]/,1)[0]))return '';
  try{const url=new URL(raw);if(url.username||url.password)return '';return validPath(url.pathname)?url.pathname:'';}catch{return '';}
}

function fixture(example){
  if(!example||typeof example!=='object'||example.isBinary||example.truncated||typeof example.body!=='string')return null;
  const statusCode=Number(example.statusCode);
  if(!Number.isInteger(statusCode)||statusCode<200||statusCode>599||byteLength(example.body)>MOCK_MAX_BODY)return null;
  const original=String(example.contentType||'').split(';')[0].trim().toLowerCase();
  const contentType=original==='application/json'||original==='application/problem+json'?original:'text/plain; charset=utf-8';
  return {statusCode,contentType,body:[204,205,304].includes(statusCode)?'':example.body};
}

export function localMockCandidates(collection){
  if(!Array.isArray(collection?.requests))return [];
  return collection.requests.flatMap((request,i)=>{
    const method=String(request?.method||'GET').toUpperCase();
    if(!METHODS.has(method)||!Array.isArray(request?.responseExamples))return [];
    const examples=request.responseExamples.flatMap((e,j)=>{
      const value=fixture(e);
      return value?[{id:String(j),name:String(e.name||'Example').slice(0,140),...value}]:[];
    });
    return examples.length?[{id:String(i),name:String(request.name||request.requestName||'Request').slice(0,140),method,path:mockPathFromUrl(request.url),examples}]:[];
  });
}

export function buildLocalMockConfig({candidates,selected,paths={},port='',delayMs='0',allowedOrigin=''}){
  const portText=String(port).trim(),delayText=String(delayMs).trim();
  if(!/^\d*$/.test(portText)||!/^\d+$/.test(delayText))throw Error('Enter a valid port and delay.');
  const chosenPort=Number(portText||0),delay=Number(delayText);
  if(!Number.isInteger(chosenPort)||chosenPort<0||chosenPort>65535||(chosenPort!==0&&chosenPort<1024))throw Error('Use port 0 (automatic) or 1024–65535.');
  if(!Number.isInteger(delay)||delay<0||delay>2000)throw Error('Delay must be 0–2000 ms.');
  const origin=String(allowedOrigin).trim();
  if(origin){let parsed;try{parsed=new URL(origin);}catch{throw Error('Enter one HTTP(S) origin, e.g. http://localhost:3000.');}
    if(!['http:','https:'].includes(parsed.protocol)||parsed.origin!==origin||parsed.username||parsed.password||origin.length>512)throw Error('Use one exact HTTP(S) origin without a trailing slash.');}
  const routes=[],seen=new Set();
  for(const candidate of candidates||[]){
    if(!Object.hasOwn(selected||{},candidate.id)||selected[candidate.id]==='')continue;
    const example=candidate.examples.find(e=>e.id===selected[candidate.id]);
    if(!example)throw Error('A selected example is no longer available. Select it again.');
    const path=String(paths[candidate.id]??candidate.path).trim();
    if(!validPath(path))throw Error(`Enter a concrete path for ${candidate.name}.`);
    const key=`${candidate.method} ${path}`;
    if(seen.has(key))throw Error(`Duplicate mock route: ${key}`);
    seen.add(key);routes.push({method:candidate.method,path,statusCode:example.statusCode,contentType:example.contentType,body:example.body});
    if(routes.length>MOCK_MAX_ROUTES)throw Error('Choose no more than 32 routes.');
  }
  if(!routes.length)throw Error('Select at least one response example.');
  return {port:chosenPort,delayMs:delay,allowedOrigin:origin,routes};
}
