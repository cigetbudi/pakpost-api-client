// Limits on the host/guest boundary, independent of QuickJS memory and CPU limits.
export const SANDBOX_LIMITS = Object.freeze({ code: 256 * 1024, input: 12 * 1024 * 1024, output: 8 * 1024 * 1024, records: 500, line: 8192 });
// Count UTF-8 bytes without allocating a second multi-MiB encoded input.
// Lone UTF-16 surrogates count as the three-byte replacement character,
// exactly like TextEncoder; the ASCII fast path allocates no byte buffer.
export function scriptUtf8Bytes(value){
  if(!/[^\x00-\x7f]/.test(value))return value.length;
  let size=0;
  for(let i=0;i<value.length;i++){
    const code=value.charCodeAt(i);
    if(code<0x80)size++;
    else if(code<0x800)size+=2;
    else if(code>=0xd800&&code<=0xdbff&&value.charCodeAt(i+1)>=0xdc00&&value.charCodeAt(i+1)<=0xdfff){size+=4;i++;}
    else size+=3;
  }
  return size;
}
const bytes=scriptUtf8Bytes;
export function boundedScriptJson(value, limit, label) {
  const json = JSON.stringify(value);
  if (typeof json !== 'string' || json.length > limit || bytes(json) > limit) throw new Error(`${label} exceeds sandbox size limit.`);
  return json;
}
export function validateScriptInput(input) {
  if (typeof input.code !== 'string' || input.code.length > SANDBOX_LIMITS.code || bytes(input.code) > SANDBOX_LIMITS.code) throw new Error('Script exceeds sandbox source size limit.');
  validateLegacyHelpers(input.legacyHelpers);
  boundedScriptJson(input, SANDBOX_LIMITS.input, 'Script input');
}
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
function validateLegacyHelpers(helpers){
  if(helpers===undefined)return;
  if(!isRecord(helpers)||Object.keys(helpers).length>32||Object.entries(helpers).some(([name,source])=>
    reserved.has(name)||! /^[A-Za-z_$][A-Za-z0-9_$]{0,119}$/.test(name)||typeof source!=='string'||source.length>16000))
    throw Error('Invalid legacy script helpers.');
  boundedScriptJson(helpers,64000,'Legacy script helpers');
}
export function parseScriptOutput(json) {
  if (typeof json !== 'string' || json.length > SANDBOX_LIMITS.output || bytes(json) > SANDBOX_LIMITS.output) throw new Error('Script output exceeds sandbox size limit.');
  const data = JSON.parse(json);
  if (!isRecord(data)) throw new Error('Invalid script output.');
  validateLegacyHelpers(data.legacyHelpers);
  for (const key of ['variables','environmentVariables','collectionVariables','localVariables','requestHeaderOverrides']) {
    if (!isRecord(data[key]) || Object.keys(data[key]).some(name => reserved.has(name))) throw new Error('Invalid or reserved script variable/header key.');
  }
  if (data.globalVariables!==undefined&&(!isRecord(data.globalVariables)||Object.keys(data.globalVariables).some(name=>reserved.has(name))))throw Error('Invalid global variables.');
  if(data.requestHeaderRemovals!==undefined&&(!Array.isArray(data.requestHeaderRemovals)||data.requestHeaderRemovals.length>500||data.requestHeaderRemovals.some(x=>typeof x!=='string'||x.length>8192)))throw Error('Invalid header removals.');
  if(data.requestBodyOverride!==undefined&&typeof data.requestBodyOverride!=='string')throw Error('Invalid body override.');
  for(const field of ['requestQueryMutations','requestFormMutations'])if(data[field]!==undefined&&(!Array.isArray(data[field])||data[field].length>100||data[field].some(x=>!isRecord(x)||!['add','remove','upsert'].includes(x.op)||typeof x.key!=='string'||!x.key||x.key.length>8192||/[\r\n\0]/.test(x.key)||(x.op!=='remove'&&(typeof x.value!=='string'||x.value.length>262144)))))throw Error('Invalid script request mutations.');
  if(data.visualization!==undefined&&data.visualization!==null&&(!isRecord(data.visualization)||typeof data.visualization.template!=='string'||data.visualization.template.length>32768||boundedScriptJson(data.visualization.data,262144,'Visualizer data').length>131072||(data.visualization.renderedHtml!==undefined&&(typeof data.visualization.renderedHtml!=='string'||data.visualization.renderedHtml.length>262144))))throw Error('Invalid visualization.');
  if(data.nextRequest!==undefined&&data.nextRequest!==null&&(typeof data.nextRequest!=='string'||data.nextRequest.length>1024))throw Error('Invalid next request.');
  if(data.skipRequest!==undefined&&typeof data.skipRequest!=='boolean')throw Error('Invalid skip request.');
  if (!Array.isArray(data.logs) || data.logs.length > SANDBOX_LIMITS.records || data.logs.some(line => typeof line !== 'string' || line.length > SANDBOX_LIMITS.line)) throw new Error('Script log limit exceeded.');
  if (!Array.isArray(data.tests) || data.tests.length > SANDBOX_LIMITS.records || data.tests.some(t => !isRecord(t) || typeof t.name !== 'string' || t.name.length > SANDBOX_LIMITS.line || typeof t.passed !== 'boolean' || (t.error !== undefined && (typeof t.error !== 'string' || t.error.length > SANDBOX_LIMITS.line)))) throw new Error('Script assertion limit exceeded.');
  if (data.scriptFault != null && (!isRecord(data.scriptFault) || ['name','message','stack'].some(key=>typeof data.scriptFault[key] !== 'string' || data.scriptFault[key].length > SANDBOX_LIMITS.line))) throw new Error('Invalid script diagnostic.');
  return data;
}
