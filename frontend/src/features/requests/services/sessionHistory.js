import {sanitizeRequestExampleSnapshot} from './requestExampleSnapshot.js';
import {sanitizeLocalHistory} from './desktopHistoryRepository.js';

// No payload is sent to storage: desktopHistoryRepository serializes metadata only.
// Known credential names are redacted, not a guarantee of anonymization.
export function createSessionHistoryEntry(command,response,historyScope) {
  const request=sanitizeRequestExampleSnapshot(response?.requestSnapshot);
  const meta=sanitizeLocalHistory([{method:command.method,url:request?.url||'',status:response.statusCode,elapsed:response.elapsedMs}])[0];
  const binary=!!response.isBinary;
  const snapshot=sanitizeRequestExampleSnapshot({method:'GET',url:'https://example.invalid/',bodyMode:'raw',headers:response.headers||{},body:binary?'':response.body,contentType:response.headers?.['content-type']||response.headers?.['Content-Type']||'',truncated:!!response.truncated});
  return {...meta,historyScope,payload:{request,response:{statusCode:meta.status,reasonPhrase:String(response.reasonPhrase||'').slice(0,120),headers:snapshot?.headers||{},body:snapshot?.body||'',isBinary:binary,truncated:!!snapshot?.truncated}}};
}
