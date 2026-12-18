import {LIMIT,parse,text,object} from './engine.js';
const methodSet=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const sources=new Set(['status','time','header','json']);
const ops=new Set(['equals','exists','contains','lt','gt','schema']);
function request(r){object(r);if(!methodSet.has(r.method))throw Error('Invalid request method');const headers=text(r.headers);object(parse(headers));return {method:r.method,url:text(r.url,8192),headers,body:text(r.body)};}
function rules(items){if(!Array.isArray(items)||items.length>30)throw Error('Invalid assertion list');return items.map(r=>{object(r);if(!sources.has(r.source)||!ops.has(r.op)||r.op==='schema'&&r.source!=='json')throw Error('Invalid assertion');const expected=text(r.expected,16384);if(r.op!=='exists')parse(expected);return {source:r.source,path:text(r.path,1024),op:r.op,expected};});}
export function encodeConfiguration(kind,state){return text(JSON.stringify({format:'pakpost-workbench-v1',kind,...state},null,2));}
export function decodeConfiguration(source,kind){
  const data=object(parse(source));if(data.format!=='pakpost-workbench-v1'||data.kind!==kind)throw Error('Wrong configuration type or version');
  if(kind==='tests'){
    const rows=text(data.dataRows);const items=parse(rows);if(!Array.isArray(items)||items.length>LIMIT.rows||!items.length)throw Error('Invalid data rows');items.forEach(object);
    return {draft:request(data.draft),rules:rules(data.rules),dataRows:rows};
  }
  if(kind==='workflow'){
    if(!Array.isArray(data.nodes)||!data.nodes.length||data.nodes.length>LIMIT.nodes)throw Error('Invalid workflow nodes');
    const ids=new Set();const nodes=data.nodes.map(n=>{object(n);if(typeof n.id!=='string'||!/^step-[1-9]\d{0,5}$/.test(n.id)||ids.has(n.id))throw Error('Invalid node ID');ids.add(n.id);if(!Number.isInteger(n.delay)||n.delay<0||n.delay>5000||!Number.isInteger(n.retry)||n.retry<0||n.retry>2)throw Error('Invalid delay/retry');const extract=text(n.extract);object(parse(extract));return {id:n.id,request:request(n.request),rules:rules(n.rules),next:text(n.next,48),onFail:text(n.onFail,48),retry:n.retry,delay:n.delay,extract};});
    if(nodes.some(n=>n.next!=='auto'&&n.next!==''&&!ids.has(n.next)||n.onFail!==''&&!ids.has(n.onFail)))throw Error('Invalid branch destination');
    return {nodes};
  }throw Error('Unsupported configuration');
}
