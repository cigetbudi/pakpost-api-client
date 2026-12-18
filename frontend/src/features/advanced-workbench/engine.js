// All advanced-workbench state is session-only. No implicit network calls.
export const LIMIT = Object.freeze({ text: 1_048_576, input: 262_144, nodes: 20, requests: 40, rows: 20, diff: 200, steps: 30, stream: 262_144 });
const own = (o,k) => o != null && Object.hasOwn(o,k);
export function text(value, max=LIMIT.input) {
  if(typeof value !== 'string' || value.length > max) throw Error(`Text limit: ${max} characters`);
  return value;
}
export function parse(source, max=LIMIT.input) { return JSON.parse(text(source,max)); }
export function object(value) { if(!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a JSON object'); return value; }
export function pointer(value, path='') {
  if(path==='') return {found:true,value};
  if(typeof path!=='string'||!path.startsWith('/')||path.length>1024) throw Error('Use JSON Pointer, e.g. /data/id');
  for(const part of path.slice(1).split('/')) {
    if(/~(?![01])/.test(part)) throw Error('Invalid JSON Pointer escape');
    const key=part.replace(/~1/g,'/').replace(/~0/g,'~');
    if(!own(value,key)) return {found:false,value:undefined};
    value=value[key];
  }
  return {found:true,value};
}
const escapeKey = key => key.replace(/~/g,'~0').replace(/\//g,'~1');
// Preserve exact decimal tokens for response diff (JS Number can round account IDs).
// Duplicate JSON keys are ambiguous, so comparisons report a raw-text fallback.
class ExactNumber { constructor(value){this.value=value;} }
function exactJson(source){
  text(source,LIMIT.text);let at=0,nodes=0;
  const token=/[ \t\r\n]*("(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:])/y;
  function take(){token.lastIndex=at;const m=token.exec(source);if(!m)throw new SyntaxError('Invalid or unsupported JSON');at=token.lastIndex;return m[1];}
  function value(t,depth){if(++nodes>50000||depth>64)throw Error('JSON comparison complexity limit');
    if(t==='{'){const out=Object.create(null);let k=take();if(k==='}')return out;while(true){if(k[0]!=='"')throw new SyntaxError('Expected key');k=JSON.parse(k);if(own(out,k))throw new SyntaxError('Duplicate key');if(take()!==':')throw new SyntaxError('Expected colon');out[k]=value(take(),depth+1);const end=take();if(end==='}')return out;if(end!==',')throw new SyntaxError('Expected comma');k=take();}}
    if(t==='['){const out=[];let k=take();if(k===']')return out;while(true){out.push(value(k,depth+1));const end=take();if(end===']')return out;if(end!==',')throw new SyntaxError('Expected comma');k=take();}}
    if(/^-?\d/.test(t))return new ExactNumber(t);return JSON.parse(t);
  }
  const result=value(take(),0);if(source.slice(at).trim())throw new SyntaxError('Trailing JSON');return result;
}
export function compareJson(left,right,ignored=[]) {
  const excluded=new Set(ignored); for(const path of excluded)pointer({},path);
  const changes=[]; let visited=0, limited=false;
  const visit=(a,b,path,hasA=true,hasB=true,depth=0)=>{
    if(excluded.has(path)||limited)return;
    if(++visited>50000||depth>64||changes.length>=LIMIT.diff){limited=true;return;}
    if(!hasA||!hasB){changes.push({path,kind:hasA?'removed':'added'});return;}
    if(Object.is(a,b))return;
    if(a instanceof ExactNumber||b instanceof ExactNumber){if(!(a instanceof ExactNumber&&b instanceof ExactNumber&&a.value===b.value))changes.push({path,kind:'changed'});return;}
    if(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
        visit(a[k],b[k],`${path}/${escapeKey(k)}`,own(a,k),own(b,k),depth+1);if(limited)break;
      }
    } else changes.push({path,kind:'changed'});
  };
  visit(left,right,'');return {changes,limited};
}
export function compareResponses(a,b,ignored=[],compareHeaders=false){
  if(a.truncated||b.truncated||a.isBinary||b.isBinary)throw Error('Cannot compare incomplete or binary responses');
  let diff;
  try {diff=compareJson(exactJson(a.body),exactJson(b.body),ignored);}catch(error){if(error instanceof SyntaxError)diff={changes:a.body===b.body?[]:[{path:'',kind:'text changed'}],limited:false,rawFallback:true};else throw error;}
  const headerNames=h=>Object.fromEntries(Object.entries(h||{}).map(([k,v])=>[k.toLowerCase(),v]));
  return {...diff,statusEqual:a.statusCode===b.statusCode,headerDiff:compareHeaders?compareJson(headerNames(a.headers),headerNames(b.headers)):null};
}
export function renderTemplate(value,vars={}){
  const source=text(value),pattern=/\{\{\s*([\w.-]+)\s*\}\}/g;
  let result='',offset=0;for(const match of source.matchAll(pattern)){
    const k=match[1];if(!own(vars,k))throw Error(`Missing variable: ${k}`);
    const v=vars[k],replacement=v!==null&&typeof v==='object'?JSON.stringify(v):String(v??'');
    if(result.length+match.index-offset+replacement.length>LIMIT.input)throw Error('Expanded template exceeds limit');
    result+=source.slice(offset,match.index)+replacement;offset=match.index+match[0].length;
  }return text(result+source.slice(offset));
}
export function endpoint(raw, protocols=['http:','https:']){
  const u=new URL(text(raw,8192));
  if(!protocols.includes(u.protocol)||u.username||u.password||u.hash)throw Error('Invalid destination: use an explicit supported URL without embedded credentials or fragment');
  return u.href;
}
const methods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
export function makeCommand(spec,vars={},fixedUrl){
  object(spec);const method=String(spec.method||'GET').toUpperCase();if(!methods.has(method))throw Error('Unsupported HTTP method');
  const url=fixedUrl||endpoint(renderTemplate(spec.url,vars));const headers=Object.create(null);
  const entries=Object.entries(object(spec.headers||{}));if(entries.length>64)throw Error('Too many headers');
  const names=new Set();let total=0;
  for(const [k,v] of entries){const name=k.toLowerCase();if(!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k)||names.has(name)||/^(?:host|cookie|set-cookie|content-length|connection|transfer-encoding|origin|referer|proxy-.*|sec-.*)$/i.test(k))throw Error(`Disallowed or duplicate header: ${k}`);names.add(name);
    const value=renderTemplate(String(v),vars);total+=new TextEncoder().encode(k+value).length;if(/[\r\n\x00]/.test(value)||total>16384)throw Error('Invalid or excessive headers');headers[k]=value;}
  const body=['GET','HEAD'].includes(method)?'':renderTemplate(spec.body||'',vars);
  if(new TextEncoder().encode(body).length>LIMIT.input)throw Error('Request body exceeds byte limit');
  return {method,url,headers,body,bodyMode:body?'raw':'none',contentType:null,formFields:[]};
}
export function compactResponse(response){
  const body=String(response?.body??'');const headers=Object.create(null);let total=0;
  for(const [k,v] of Object.entries(response?.headers||{})){
    if(/^(?:set-cookie|authorization|cookie|proxy-authorization)$/i.test(k))continue;
    const s=String(v);total+=k.length+s.length;if(total>16384)break;headers[k]=s;
  }
  return {statusCode:Number(response.statusCode),elapsedMs:Number(response.elapsedMs)||0,headers,body:body.slice(0,LIMIT.text),truncated:!!response.truncated||body.length>LIMIT.text,isBinary:!!response.isBinary};
}
export function assertion(response,rule){
  object(rule);let actual,found=true;
  if(rule.source==='status')actual=response.statusCode;
  else if(rule.source==='time')actual=response.elapsedMs;
  else if(rule.source==='header'){const match=Object.entries(response.headers||{}).find(([k])=>k.toLowerCase()===String(rule.path).toLowerCase());found=!!match;actual=match?.[1];}
  else if(rule.source==='json'){if(response.truncated||response.isBinary)throw Error('JSON assertion requires complete text response');const selected=pointer(parse(response.body,LIMIT.text),rule.path||'');actual=selected.value;found=selected.found;}
  else throw Error('Unsupported assertion source');
  switch(rule.op){
    case 'schema':throw Error('Schema checks require sandbox execution');
    case 'exists':return found;
    case 'equals':{if(!found)return false;const diff=compareJson(actual,rule.value);return !diff.limited&&!diff.changes.length;}
    case 'contains':return found&&typeof actual==='string'&&typeof rule.value==='string'&&actual.includes(rule.value);
    case 'lt':return found&&typeof actual==='number'&&typeof rule.value==='number'&&actual<rule.value;
    case 'gt':return found&&typeof actual==='number'&&typeof rule.value==='number'&&actual>rule.value;
    default:throw Error('Unsupported assertion operator');
  }
}
export function evaluateRules(response,rules=[]){return rules.map((rule,index)=>{try{return {index,passed:assertion(response,rule)};}catch{return {index,passed:false,error:'Assertion could not be evaluated'};}});}
function boundedArray(value,max,field){if(!Array.isArray(value)||value.length>max)throw Error(`Invalid ${field} (max ${max})`);return value;}
function validateRules(rules){let schemaCount=0;for(const r of boundedArray(rules,30,'assertions')){object(r);if(!['status','time','header','json'].includes(r.source)||!['equals','exists','contains','lt','gt','schema'].includes(r.op))throw Error('Invalid assertion');if(r.source==='json')pointer({},r.path||'');if(r.source==='header'&&(typeof r.path!=='string'||!r.path.trim()))throw Error('Header name required');if(r.op==='schema'){if(r.source!=='json'||typeof r.value!=='object'&&typeof r.value!=='boolean'||r.value===null||Array.isArray(r.value)||++schemaCount>5||JSON.stringify(r.value).length>16384)throw Error('Schema assertions require JSON, max 5 schemas of 16 Ki characters');}}return rules;}
// Schema compilation stays inside the existing CPU/heap-limited QuickJS sandbox.
// No host eval, network capability, environment or vault is passed to the guest.
export async function evaluateRulesAsync(response,rules,signal,sandbox){
  const schemas=rules.map((r,index)=>({r,index})).filter(({r})=>r.op==='schema');
  const results=evaluateRules(response,rules);if(!schemas.length||response.truncated||response.isBinary)return results;
  try{
    const payload=schemas.map(({r,index})=>({index,schema:r.value,path:r.path||''}));
    const source=buildSchemaScript(payload);const execute=sandbox||(await import('../requests/services/runScript.js')).runSandbox;
    abortCheck(signal);const r=await execute(source,'post',{}, {},{statusCode:response.statusCode,body:response.body}, {},{},{},{},{},{signal});abortCheck(signal);
    if(!r.error){for(const {index} of schemas){const check=r.tests?.find(t=>t.name===`schema-${index}`);results[index]={index,passed:check?.passed===true};}}
  }catch{abortCheck(signal);}
  return results;
}
export function buildSchemaScript(payload){
  // Embed only a JSON string literal, never interpolated user JavaScript.
  const encoded=JSON.stringify(JSON.stringify(payload));
  return `const entries=JSON.parse(${encoded});const Ajv=require('ajv');const ajv=new Ajv({strict:false,allErrors:false});require('ajv-formats')(ajv);const root=pm.response.json();for(const entry of entries){pm.test('schema-'+entry.index,()=>{let node=root;if(entry.path){for(const part of entry.path.slice(1).split('/')){const key=part.replace(/~1/g,'/').replace(/~0/g,'~');if(node==null||!Object.prototype.hasOwnProperty.call(node,key))throw Error('Missing path');node=node[key];}}pm.expect(ajv.validate(entry.schema,node)).to.equal(true);});}`;
}
export function planSuite(spec,rules,rows,base){
  validateRules(rules);if(!rules.length)throw Error('Add at least one assertion');boundedArray(rows,LIMIT.rows,'data rows');if(!rows.length)throw Error('Add at least one data row');
  let total=0;return rows.map(row=>{const cmd=makeCommand(spec,{...base,...object(row)});total+=JSON.stringify(cmd).length;if(total>1_048_576)throw Error('Combined suite request budget exceeded');return cmd;});
}
export function planWorkflow(nodes,base={}){
  boundedArray(nodes,LIMIT.nodes,'nodes');if(!nodes.length)throw Error('Add a node');const ids=new Set();
  for(const n of nodes){object(n);if(typeof n.id!=='string'||!/^[-\w]{1,48}$/.test(n.id)||ids.has(n.id))throw Error('Invalid or duplicate node ID');ids.add(n.id);}
  return nodes.map((n,i)=>{
    object(n.request);const url=endpoint(renderTemplate(n.request.url,base));const method=String(n.request.method||'GET').toUpperCase();if(!methods.has(method))throw Error('Invalid workflow method');
    const next=n.next??nodes[i+1]?.id??'',onFail=n.onFail??'';if([next,onFail].some(id=>id!==''&&!ids.has(id)))throw Error('Unknown branch destination');
    const retry=n.retry??0,delay=n.delay??0;if(!Number.isInteger(retry)||retry<0||retry>2||retry&&!['GET','HEAD'].includes(method))throw Error('Retry allowed only for GET/HEAD (0–2)');
    if(!Number.isInteger(delay)||delay<0||delay>5000)throw Error('Delay must be 0–5000 ms');
    const rules=validateRules(n.rules||[]);const mappings=Object.entries(object(n.extract||{}));if(mappings.length>20)throw Error('Too many mappings');
    for(const [k,p] of mappings){if(!/^[\w.-]{1,64}$/.test(k)||['__proto__','constructor','prototype'].includes(k))throw Error('Invalid mapping key');pointer({},p);}
    return {id:n.id,request:n.request,url,method,next,onFail,retry,delay,rules,mappings};
  });
}
export function abortCheck(signal){if(signal?.aborted)throw Error('Cancelled');}
export function pause(ms,signal){return new Promise((resolve,reject)=>{if(signal?.aborted){reject(Error('Cancelled'));return;}const abort=()=>{clearTimeout(timer);reject(Error('Cancelled'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);signal?.addEventListener('abort',abort,{once:true});});}
export async function runSuite(commands,rules,send,signal,onProgress=()=>{}){
  const report=[];for(const [index,command] of commands.entries()){abortCheck(signal);try{const response=await send(command,signal);abortCheck(signal);const tests=await evaluateRulesAsync(response,rules,signal);report.push({row:index+1,status:response.statusCode,ms:response.elapsedMs,passed:tests.every(t=>t.passed),tests});}catch(e){abortCheck(signal);report.push({row:index+1,passed:false,error:'Request failed'});}onProgress([...report]);}return report;
}
export async function runWorkflow(plan,base,send,signal,onProgress=()=>{}){
  const vars=Object.assign(Object.create(null),base),byId=new Map(plan.map(n=>[n.id,n]));let id=plan[0].id,attempts=0;const report=[];
  while(id){abortCheck(signal);if(report.length>=LIMIT.steps)throw Error('Workflow step limit reached');const n=byId.get(id);await pause(n.delay,signal);
    let response=null,tests=[],passed=false;
    for(let attempt=0;attempt<=n.retry;attempt++){
      if(++attempts>LIMIT.requests)throw Error('Workflow request limit reached');abortCheck(signal);
      // Destinations are resolved and approved before execution. Extracted values cannot change the URL.
      try{response=await send(makeCommand(n.request,vars,n.url),signal);abortCheck(signal);tests=await evaluateRulesAsync(response,n.rules,signal);passed=response.statusCode<400&&tests.every(t=>t.passed);if(passed)break;}catch(e){abortCheck(signal);response=null;}
    }
    if(passed&&n.mappings.length){try{if(response.truncated||response.isBinary)throw Error();const json=parse(response.body,LIMIT.text);const nextVars={};for(const [key,path] of n.mappings){const p=pointer(json,path);if(!p.found)throw Error();const encoded=JSON.stringify(p.value);if(encoded.length>16384)throw Error();nextVars[key]=p.value;}if(JSON.stringify({...vars,...nextVars}).length>LIMIT.input)throw Error();Object.assign(vars,nextVars);}catch{passed=false;}}
    report.push({node:id,passed,status:response?.statusCode,ms:response?.elapsedMs,tests});onProgress([...report]);id=passed?n.next:n.onFail;
  }return report;
}
export function securityFindings(response,url){
  const h=Object.fromEntries(Object.entries(response.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));const findings=[];
  const add=(level,message)=>findings.push({level,message});
  if(url&&new URL(url).protocol==='http:')add('warning','Plain HTTP destination; transport is not encrypted.');
  if(url&&new URL(url).protocol==='https:'&&!h['strict-transport-security'])add('info','HSTS header not visible (context dependent).');
  if(!h['x-content-type-options'])add('info','X-Content-Type-Options not visible.');
  if(h['access-control-allow-origin']==='*')add('info','Wildcard CORS origin; review intended public access.');
  if(h['server']||h['x-powered-by'])add('info','Server implementation header exposed.');
  if(response.truncated||response.isBinary)add('info','Incomplete or binary response; body inspection skipped.');
  else try{const root=parse(response.body,LIMIT.text),stack=[{value:root,path:'',depth:0}];let count=0;while(stack.length&&count++<10000&&findings.length<50){const {value,path,depth}=stack.pop();if(!value||typeof value!=='object'||depth>32)continue;for(const [k,v] of Object.entries(value)){const p=`${path}/${escapeKey(k)}`;if(/(?:password|secret|access[_-]?token|refresh[_-]?token|api[_-]?key|private[_-]?key)/i.test(k)&&v!=null&&v!=='')add('review',`Potential sensitive field: ${p.slice(0,256)}`);if(findings.length>=50)break;if(stack.length<10000)stack.push({value:v,path:p,depth:depth+1});}}}catch{/* non-JSON response */}
  return findings;
}
export function graphqlSpec(url,query,variables,operationName,headers={}){
  text(query);object(variables);return {method:'POST',url,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({query,variables,...(operationName?{operationName}:{} )})};
}
export const SCHEMA_QUERY='query PakPostSchema { __schema { queryType { name } mutationType { name } subscriptionType { name } types { kind name fields { name type { kind name ofType { kind name ofType { kind name } } } } } } }';
