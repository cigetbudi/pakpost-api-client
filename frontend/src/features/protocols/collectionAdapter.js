import {validateLibrary} from './library.js';
import {applyLocalAction} from '../collections/services/localCollectionActions.js';
import {applyLocalBulk} from '../collections/services/localBulkSelection.js';
import {planCollectionMove,planCollectionDeletion} from '../collections/services/collectionGroup.js';
import {validateLibrary as validateRestTree} from '../collections/services/localCollections.js';
import {localFolderPaths} from '../collections/services/folderMoveTargets.js';

export const protocolMenuActions=['newRequest','newFolder','versionHistory','documentation','variables','organizeFolders','organizeCollection','renameCollection','duplicateCollection','sortCollection','exportCollection','deleteCollection','moveFolder','renameFolder','duplicateFolder','sortFolder','exportFolder','deleteFolder','renameRequest','duplicateRequest','deleteRequest','renameExample','deleteExample'];
const tag=(p,r)=>p==='graphql'?(r.mode==='subscription'?'SUB':'GQL'):({websocket:'WS',grpc:'gRPC',sse:'SSE'})[p];
export function asRestTree(doc){
  const safe=validateLibrary(doc.protocol,doc);
  return safe.collections.map(c=>({...c,folderDocs:Object.fromEntries(c.folders.map(p=>[JSON.stringify(p),c.folderDocumentation?.find(n=>JSON.stringify(n.path)===JSON.stringify(p))?.text||''])),requests:safe.requests.filter(r=>r.collection===c.name).map(r=>({id:r.id,name:r.name,requestName:r.name,method:tag(doc.protocol,r),url:r.url,folderPath:r.folder.split('/').filter(Boolean),protocolRecord:r,...(safe.version>=6?{documentation:r.documentation||''}:{}),responseExamples:r.responseExamples||[]}))}));
}
export function fromRestTree(protocol,tree,minimumVersion=1){
  const version=minimumVersion>=6||tree.some(c=>Object.hasOwn(c,'documentation')||Object.values(c.folderDocs||{}).some(Boolean)||c.requests.some(r=>Object.hasOwn(r,'documentation')))?6:tree.some(c=>Object.hasOwn(c,'variables'))?4:tree.some(c=>c.requests.some(r=>Object.hasOwn(r.protocolRecord||{},'settings')||r.responseExamples?.some(e=>e.requestSnapshot)))?3:tree.some(c=>c.requests.some(r=>r.responseExamples?.length||Object.hasOwn(r.protocolRecord||{},'responseExamples')))?2:1;
  const requests=tree.flatMap(c=>c.requests.map(r=>{if(!r.protocolRecord)throw Error('Invalid protocol record');const {responseExamples:oldExamples,...record}=r.protocolRecord;return {...record,id:r.id,name:r.requestName||r.name,collection:c.name,folder:r.folderPath.join('/'),...(version>=6?{documentation:r.documentation||''}:{}),...(version>=2?{responseExamples:(r.responseExamples||[]).map(({id,name,label,body,statusCode,requestSnapshot})=>({id,name,label,body,statusCode,...(requestSnapshot?{requestSnapshot}:{})}))}:{})};}));
  return validateLibrary(protocol,{version,protocol,requests,collections:tree.map(c=>({id:c.id,name:c.name,parentCollectionId:c.parentCollectionId||null,sortOrder:c.sortOrder,folders:Object.keys(c.folderDocs||{}).map(JSON.parse),...(version>=6?{documentation:c.documentation||'',folderDocumentation:Object.entries(c.folderDocs||{}).filter(([,text])=>text).map(([key,text])=>({path:JSON.parse(key),text}))}:{}),...(version>=4?{variables:c.variables||[]}:{})}))});
}
function copyName(name,existing){let n=1;for(;;){const suffix=n===1?' (copy)':` (copy ${n})`;const value=name.slice(0,128-suffix.length)+suffix;if(!existing.includes(value))return value;n++;}}
export function editProtocolTree(doc,op,uid){
  let tree=asRestTree(doc);const col=tree.find(c=>c.id===op.collectionId);const type=op.action;
  if(type==='newCollection'){tree=[...tree,{id:uid(),name:op.name,parentCollectionId:null,sortOrder:tree.length+1,folderDocs:{},requests:[]}];}
  else if(type==='moveCollectionGroup'){tree=planCollectionMove(tree,op.ids,op.targetId,op.placement).collections;}
  else if(type==='deleteCollectionGroup'){const ids=planCollectionDeletion(tree,op.ids);tree=tree.filter(c=>!ids.includes(c.id));}
  else if(type==='bulkMove'||type==='bulkDelete'){tree=applyLocalBulk(tree,op,applyLocalAction,validateRestTree).collections;}
  else {
    if(!col)throw Error('Collection no longer exists');
    if(type==='duplicateCollection'){const id=uid(),name=copyName(col.name,tree.map(c=>c.name));tree=[...tree,{...col,id,name,...(col.variables?{variables:col.variables.map(v=>v.isRedacted?{key:v.key,value:"",isSecret:true}:v)}:{}),requests:col.requests.map(r=>({...r,id:uid(),responseExamples:(r.responseExamples||[]).map(e=>({...e,id:uid()}))}))}];}
    else {
      if(!protocolMenuActions.includes(type)&&!['moveRequest','saveDocumentation'].includes(type))throw Error('Unsupported protocol collection action');
      if(['renameFolder','newFolder'].includes(type)){const name=String(op.name||'').trim();if(!name||name.includes('/')||name==='.'||name==='..')throw Error('Invalid folder name');const target=[...(type==='renameFolder'?op.folderPath.slice(0,-1):op.folderPath||[]),name];if(localFolderPaths(col).some(p=>JSON.stringify(p)===JSON.stringify(target)))throw Error('Folder already exists');}
      if(type==='renameRequest'){const row=col.requests.find(r=>r.id===op.requestId);if(!row)throw Error('Request no longer exists');if(col.requests.some(r=>r.id!==row.id&&r.name===op.name&&JSON.stringify(r.folderPath)===JSON.stringify(row.folderPath)))throw Error('Request name already exists');}
      if(type==='saveDocumentation'){if(typeof op.documentation!=='string'||op.documentation.length>16000)throw Error('Invalid documentation');if(op.folderPath?.length&&!op.requestId&&!localFolderPaths(col).some(p=>JSON.stringify(p)===JSON.stringify(op.folderPath)))throw Error('Folder no longer exists');tree=applyLocalAction(tree,{...op,type},uid);}
      else if(type==='renameExample'){
        const row=col.requests.find(r=>r.id===op.requestId),example=row?.responseExamples.find(e=>e.id===op.exampleId);if(!example)throw Error('Example not found');
        const name=String(op.name||'').trim();tree=tree.map(c=>c.id===col.id?{...c,requests:c.requests.map(r=>r.id===row.id?{...r,responseExamples:r.responseExamples.map(e=>e.id===example.id?{...e,name}:e)}:r)}:c);
      }else tree=applyLocalAction(tree,{...op,type,sort:'name'},uid);
    }
  }
  return fromRestTree(doc.protocol,tree,type==='saveDocumentation'?6:doc.version);
}
// Rebind only saved identity/location fields after tree edits. Never copy redacted
// credentials over the active editor or discard its unsaved changes.
export function reconcileProtocolTabs(tabs,before,after){
  const prev=new Map(before.requests.map(r=>[r.id,r])),next=new Map(after.requests.map(r=>[r.id,r]));
  return tabs.map(t=>{if(t.collectionSettings){const col=after.collections?.find(c=>c.id===t.collectionSettings);return col?{...t,draft:{...t.draft,name:col.name}}:t;}const old=prev.get(t.id),record=next.get(t.id);if(!t.saved||!old)return t;if(!record)return {...t,saved:false,savedDraft:null,dirty:true};
    const draft={...t.draft},baseline={...t.savedDraft};for(const k of ['name','collection','folder'])if(old[k]!==record[k]){if(draft[k]===baseline[k])draft[k]=record[k];baseline[k]=record[k];}
    return {...t,draft,savedDraft:baseline,dirty:Object.keys(draft).some(k=>draft[k]!==baseline[k])};});
}
export function mergeProtocolLibraries(base,incoming,uid){
  const tree=asRestTree(base),other=asRestTree(incoming),names=tree.map(c=>c.name),ids=new Map(other.map(c=>[c.id,uid()]));
  for(const c of other){const name=names.includes(c.name)?copyName(c.name,names):c.name;names.push(name);tree.push({...c,id:ids.get(c.id),name,...(c.variables?{variables:c.variables.map(v=>v.isRedacted?{key:v.key,value:"",isSecret:true}:v)}:{}),parentCollectionId:ids.get(c.parentCollectionId)||null,requests:c.requests.map(r=>({...r,id:uid(),responseExamples:(r.responseExamples||[]).map(e=>({...e,id:uid()}))}))});}
  return fromRestTree(base.protocol,tree,Math.max(base.version,incoming.version));
}
