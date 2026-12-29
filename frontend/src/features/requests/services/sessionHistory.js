import {sanitizeRequestExampleSnapshot} from './requestExampleSnapshot.js';
import {sanitizeLocalHistory} from './desktopHistoryRepository.js';
import {carryHistoryIdentity} from './historyWorkbenchView.js';

// No payload is sent to storage: desktopHistoryRepository serializes metadata only.
// Known credential names are redacted, not a guarantee of anonymization.
export function createSessionHistoryEntry(command,response,historyScope,{localDraftAllowed=false}={}) {
  const request=sanitizeRequestExampleSnapshot(response?.requestSnapshot);
  const meta=sanitizeLocalHistory([{method:command.method,url:request?.url||'',status:response.statusCode,elapsed:response.elapsedMs}])[0];
  const binary=!!response.isBinary;
  const snapshot=sanitizeRequestExampleSnapshot({method:'GET',url:'https://example.invalid/',bodyMode:'raw',headers:response.headers||{},body:binary?'':response.body,contentType:response.headers?.['content-type']||response.headers?.['Content-Type']||'',truncated:!!response.truncated});
  return {...meta,historyScope,...(localDraftAllowed?{localDraftAllowed:true}:{}),payload:{request,response:{statusCode:meta.status,reasonPhrase:String(response.reasonPhrase||'').slice(0,120),headers:snapshot?.headers||{},body:snapshot?.body||'',isBinary:binary,truncated:!!snapshot?.truncated}}};
}

// Metadata stays available for all 20 history items. Keep only a bounded
// amount of session payload text, newest first; no payloads go to disk.
// This is a serialized UTF-16 size budget, not a JavaScript heap estimate.
export const SESSION_HISTORY_PAYLOAD_CHARS=512*1024;
const payloadSizes=new WeakMap();
export function retainSessionHistory(entries,{limit=20,budget=SESSION_HISTORY_PAYLOAD_CHARS}={}){
  let used=0;
  return entries.slice(0,limit).map(entry=>{
    if(!entry.payload)return entry;
    let size=payloadSizes.get(entry.payload);
    if(size===undefined){size=JSON.stringify(entry.payload).length;payloadSizes.set(entry.payload,size);}
    if(used+size<=budget){used+=size;return entry;}
    const {payload,...metadata}=entry;
    return carryHistoryIdentity(entry,{...metadata,payloadReleased:true});
  });
}
