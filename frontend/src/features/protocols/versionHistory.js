import {validateLibrary} from './library.js';
import {protocolSettings} from './requestSettings.js';
// Compare identifiers/counts only; don't duplicate payloads or secrets into the DOM.
export function revisionChanges(current,previous){
  const before=new Map(current.requests.map(r=>[r.id,r])),after=new Map(previous.requests.map(r=>[r.id,r]));
  let added=0,removed=0,changed=0;
  for(const [id,r] of after){if(!before.has(id))added++;else if(JSON.stringify(before.get(id))!==JSON.stringify(r))changed++;}
  for(const id of before.keys())if(!after.has(id))removed++;
  return {added,removed,changed,collectionsChanged:JSON.stringify(current.collections)!==JSON.stringify(previous.collections)};
}
// Shared field semantics for the four protocols, without showing credential values.
export function requestRevisionChanges(current,previous){
  if(!current||!previous)return [];
  const a=protocolSettings(current),b=protocolSettings(previous);
  const groups=[['Request name',current.name,previous.name],['URL',current.url,previous.url],['Collection / folder',[current.collection,current.folder],[previous.collection,previous.folder]],['Headers',a.rows,b.rows],['Authorization',a.auth,b.auth],['Pre-request script',a.preScript,b.preScript],['Post-response script',a.postScript,b.postScript],['Payload and operation',Object.fromEntries(Object.entries(current).filter(([k])=>!['id','name','url','collection','folder','headers','token','settings','responseExamples','documentation'].includes(k))),Object.fromEntries(Object.entries(previous).filter(([k])=>!['id','name','url','collection','folder','headers','token','settings','responseExamples','documentation'].includes(k)))],['Documentation',current.documentation||'',previous.documentation||''],['Response examples',current.responseExamples||[],previous.responseExamples||[]]];
  return groups.filter(([,left,right])=>JSON.stringify(left)!==JSON.stringify(right)).map(([label])=>label);
}
export function restoreProtocolRequest(current,previous,id){
  if(current.protocol!==previous.protocol)throw Error('Protocol mismatch');
  const old=current.requests.find(r=>r.id===id),historical=previous.requests.find(r=>r.id===id);
  if(!old||!historical)throw Error('Request is not available in both revisions');
  // Retain current placement and the identity. Only this request is replaced.
  const replacement={...historical,collection:old.collection,folder:old.folder};
  const version=Math.max(current.version,previous.version);
  // A current V4 library may contain V1/V2 requests; normalize optional fields through validator.
  return validateLibrary(current.protocol,{...current,version,requests:current.requests.map(r=>r.id===id?replacement:r).map(r=>version>=2?{...r,responseExamples:r.responseExamples||[]}:r)});
}
