// A tab holds metadata only; payload ownership remains in the bounded session history.
const identities=new WeakMap();
let nextId=0;
export function historyEntryId(entry){
  if(!identities.has(entry))identities.set(entry,`h${++nextId}`);
  return identities.get(entry);
}
export function carryHistoryIdentity(entry,replacement){
  identities.set(replacement,historyEntryId(entry));return replacement;
}
export function historyTabTarget(entry){
  let name=entry.url||'Request history';
  try{name=new URL(name).pathname||'/';}catch{/* metadata-only fallback */}
  return {kind:'history',historyId:historyEntryId(entry),name,method:entry.method,url:entry.url,status:entry.status,elapsed:entry.elapsed};
}
export function findHistoryEntry(recent,historyId){
  return recent.find(entry=>historyEntryId(entry)===historyId)||null;
}
export function historyPanelTarget(target,entry){
  const payload=entry&&historyEntryId(entry)===target.historyId?entry.payload:null;
  const response=payload?.response;
  const snapshot=payload?.request||null;
  const binary=!!response?.isBinary;
  const notes=['Session history · Known credentials redacted; other confidential data may remain.'];
  if(!payload)notes.push(`HTTP ${target.status||'—'} · ${target.elapsed} ms · Only metadata is available. Payload was released, not captured, or not restored after restart.`);
  if(binary)notes.push('Binary response bytes were not retained.');
  if(snapshot?.truncated||response?.truncated)notes.push('Captured payload is incomplete.');
  return {...target,requestSnapshot:snapshot,result:response?{...response,body:binary?'':response.body||'',isBinary:false,elapsedMs:target.elapsed,requestSnapshot:snapshot}:null,description:notes.join(' ')};
}
// Only complete, explicitly local captures may become a new local draft. Never
// reconstruct missing bytes, authorization configuration, scripts or response data.
export function historyDraft(entry){
  const s=entry?.payload?.request;
  if(!entry?.localDraftAllowed||!s||s.truncated||!['none','raw','urlencoded'].includes(s.bodyMode))return null;
  let url;try{url=new URL(s.url);}catch{return null;}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
  const row=(key,value)=>({key,value:String(value??''),description:'',enabled:value!=='[REDACTED]'});
  const headers=Object.entries(s.headers||{}).map(([key,value])=>row(key,value));
  const formFields=(s.formFields||[]).map(f=>row(f.key,f.value));
  if((s.formFields||[]).some(f=>f.fileName))return null;
  return {name:`${url.pathname||'/'} (history)`,method:s.method,url:s.url,rows:headers,params:[],body:s.bodyMode==='raw'?s.body||'':'',format:s.bodyMode==='none'?'none':s.bodyMode==='urlencoded'?'application/x-www-form-urlencoded':(s.contentType||'text/plain').split(';')[0].trim(),formFields,authType:'none',preScript:'',postScript:''};
}
