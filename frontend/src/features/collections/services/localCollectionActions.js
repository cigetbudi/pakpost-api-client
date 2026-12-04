import {redactSavedRequest} from '../../requests/services/credentialPolicy.js';
/** Pure local collection operations. Never mutates the browser's cached collection state. */
import {toLocalCollection,validateLibrary} from './localCollections.js';
import {createLocalPostmanExport} from '../../import-export/services/importExport.js';
import {renameResponseExample} from '../../requests/services/responseExamples.js';

const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`local-${Math.random().toString(36).slice(2)}`;
const nameOf=r=>String(r.requestName||r.name||'Request');
const pathEquals=(a=[],b=[])=>JSON.stringify(a)===JSON.stringify(b);
const newRequest=(name='New Request',path=[],idFactory=uid)=>({
  id:idFactory(),requestName:name,name,method:'GET',url:'',rows:[{key:'',value:''}],params:[{key:'',value:''}],
  body:'',format:'application/json',formFields:[{key:'',value:''}],binaryFile:{name:'',base64:''},
  preScript:'',postScript:'',folderPath:path,authType:'none',bearerToken:'',responseExamples:[]
});
function cloneCollection(c){
  return {
    ...c,
    folderDocs:{...(c.folderDocs||{})},
    requests:(c.requests||[]).map(r=>({
      ...r,
      folderPath:[...(r.folderPath||[])],
      responseExamples:(r.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}}))
    }))
  };
}
const compare=(a,b,sort)=>sort==='method'?(a.method||'').localeCompare(b.method||'')||nameOf(a).localeCompare(nameOf(b)):nameOf(a).localeCompare(nameOf(b));

export function applyLocalAction(collections,action,idFactory=uid){
  let next=collections.map(c=>c.id===action.collectionId||c.id===action.targetCollectionId?cloneCollection(c):c);
  const col=next.find(c=>c.id===action.collectionId);
  if(!col)throw Error('Collection not found');
  const request=col.requests.find(r=>r.id===action.requestId);
  switch(action.type){
    case 'saveDocumentation': {
      const documentation=String(action.documentation||'').slice(0,16000);
      if(action.requestId){if(!request)throw Error('Request not found');request.documentation=documentation;}
      else if(action.folderPath?.length)col.folderDocs[JSON.stringify(action.folderPath)]=documentation;
      else col.documentation=documentation;
      break;
    }
    case 'newFolder': {
      const name=String(action.name||'').trim(),path=[...(action.folderPath||[]),name];
      if(!name||name.length>120||path.length>24)throw Error('Invalid folder name or nesting depth');
      const key=JSON.stringify(path);
      if(Object.keys(col.folderDocs).some(k=>{try{return pathEquals(JSON.parse(k).slice(0,path.length),path)}catch{return false}})||col.requests.some(r=>pathEquals((r.folderPath||[]).slice(0,path.length),path)))throw Error('Folder already exists');
      col.folderDocs[key]='';break;
    }
    case 'renameCollection': {
      const name=String(action.name||'').trim();if(!name)throw Error('Collection name required');
      col.name=name;break;
    }
    case 'duplicateCollection': {
      const copy=toLocalCollection({...col,name:`${col.name} (copy)`},idFactory);
      copy.parentCollectionId=col.parentCollectionId||null;
      copy.sortOrder=Number(col.sortOrder||0)+1;
      next.splice(next.indexOf(col)+1,0,copy);break;
    }
    case 'deleteCollection': {
      if(next.some(item=>item.parentCollectionId===col.id))
        throw Error('Move or delete subcollections before deleting this collection');
      next=next.filter(c=>c.id!==col.id);break;
    }
    case 'sortCollection': {
      col.requests.sort((a,b)=>compare(a,b,action.sort));break;
    }
    case 'createRequest': {
      const added=newRequest(String(action.name||'New Request'),action.folderPath||[],idFactory);
      col.requests.push(added);break;
    }
    case 'renameRequest': {
      if(!request)throw Error('Request not found');
      const name=String(action.name||'').trim();if(!name)throw Error('Request name required');
      request.name=name;request.requestName=name;break;
    }
    case 'duplicateRequest': {
      if(!request)throw Error('Request not found');
      const copy={...request,id:idFactory(),name:`${nameOf(request)} (copy)`,requestName:`${nameOf(request)} (copy)`,responseExamples:(request.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}})),result:null,scriptLog:[],scriptTests:[],scriptError:''};
      col.requests.splice(col.requests.indexOf(request)+1,0,copy);break;
    }
    case 'deleteRequest': col.requests=col.requests.filter(r=>r.id!==action.requestId);break;
    case 'saveExamples': {
      if(!request)throw Error('Request not found');
      request.responseExamples=(action.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}}));
      break;
    }
    case 'renameExample': {
      if(!request)throw Error('Request not found');
      request.responseExamples=renameResponseExample(request.responseExamples,action.exampleId,action.name);
      break;
    }
    case 'deleteExample': {
      if(!request)throw Error('Request not found');
      request.responseExamples=(request.responseExamples||[]).filter(example=>example.id!==action.exampleId);
      break;
    }
    case 'sortFolder': {
      const selected=col.requests.filter(r=>pathEquals(r.folderPath,action.folderPath));
      const sorted=[...selected].sort((a,b)=>compare(a,b,action.sort));let index=0;
      col.requests=col.requests.map(r=>pathEquals(r.folderPath,action.folderPath)?sorted[index++]:r);break;
    }
    case 'renameFolder': {
      const from=action.folderPath||[];const to=String(action.name||'').trim();
      if(!from.length||!to)throw Error('Invalid folder rename');
      for(const r of col.requests)if(pathEquals((r.folderPath||[]).slice(0,from.length),from))r.folderPath=[...from.slice(0,-1),to,...r.folderPath.slice(from.length)];
      const docs={};for(const [key,value] of Object.entries(col.folderDocs||{})){let path;try{path=JSON.parse(key)}catch{continue}const changed=pathEquals(path.slice(0,from.length),from);docs[JSON.stringify(changed?[...from.slice(0,-1),to,...path.slice(from.length)]:path)]=value;}col.folderDocs=docs;
      break;
    }
    case 'deleteFolder': {
      const path=action.folderPath||[];
      col.requests=col.requests.filter(r=>!pathEquals((r.folderPath||[]).slice(0,path.length),path));
      for(const key of Object.keys(col.folderDocs||{})){try{if(pathEquals(JSON.parse(key).slice(0,path.length),path))delete col.folderDocs[key]}catch{}}break;
    }
    case 'duplicateFolder': {
      const path=action.folderPath||[];if(!path.length)throw Error('Folder path required');
      const clones=col.requests.filter(r=>pathEquals((r.folderPath||[]).slice(0,path.length),path)).map(r=>({
        ...r,id:idFactory(),folderPath:[...path.slice(0,-1),`${path.at(-1)} (copy)`,...(r.folderPath||[]).slice(path.length)],
        result:null,scriptLog:[],scriptTests:[],scriptError:''
      }));col.requests.push(...clones);
      for(const [key,value] of Object.entries(col.folderDocs||{})){let entry;try{entry=JSON.parse(key)}catch{continue}if(pathEquals(entry.slice(0,path.length),path))col.folderDocs[JSON.stringify([...path.slice(0,-1),`${path.at(-1)} (copy)`,...entry.slice(path.length)])]=value;}break;
    }
    case 'moveFolder': {
      const source=action.folderPath;
      const parent=action.targetFolderPath;
      if(!Array.isArray(source)||!source.length||!Array.isArray(parent))
        throw Error('Invalid folder move');
      const target=next.find(item=>item.id===(action.targetCollectionId||col.id));
      if(!target)throw Error('Destination collection not found');
      if(target.id===col.id&&pathEquals(source,parent.slice(0,source.length)))
        throw Error('Cannot move a folder into itself or its descendants');
      const destination=[...parent,source.at(-1)];
      const allExistingPaths=[...col.requests.map(row=>row.folderPath||[])];
      for(const key of Object.keys(col.folderDocs||{})){
        try{allExistingPaths.push(JSON.parse(key));}catch{}
      }
      if(!allExistingPaths.some(path=>pathEquals(path.slice(0,source.length),source)))
        throw Error('Source folder no longer exists');
      if(target.id===col.id&&pathEquals(source,destination))break;
      const allPaths=[...target.requests.map(row=>row.folderPath||[])];
      for(const key of Object.keys(target.folderDocs||{})){
        try{allPaths.push(JSON.parse(key));}catch{}
      }
      if(parent.length&&!allPaths.some(path=>pathEquals(path.slice(0,parent.length),parent)))
        throw Error('Destination folder no longer exists');
      const exists=allPaths.some(path=>path.length>=destination.length&&
        pathEquals(path.slice(0,destination.length),destination));
      if(exists)throw Error('A folder with this name already exists under the destination');
      if(destination.length + Math.max(0,...allExistingPaths.filter(path=>pathEquals(path.slice(0,source.length),source))
        .map(path=>path.length-source.length))>24)throw Error('Folder nesting limit exceeded');
      if(target.id===col.id){
        // Moving within the same collection changes paths, never request order.
        for(const row of col.requests){
          if(pathEquals((row.folderPath||[]).slice(0,source.length),source))
            row.folderPath=[...destination,...row.folderPath.slice(source.length)];
        }
      }else{
        const moved=[];
        col.requests=col.requests.filter(row=>{
          if(!pathEquals((row.folderPath||[]).slice(0,source.length),source))return true;
          row.folderPath=[...destination,...row.folderPath.slice(source.length)];
          moved.push(row);return false;
        });
        target.requests.push(...moved);
      }
      const originalDocs={...col.folderDocs};
      const retained={};
      const transferred={};
      for(const [key,value] of Object.entries(originalDocs)){
        let path;try{path=JSON.parse(key);}catch{retained[key]=value;continue;}
        if(pathEquals(path.slice(0,source.length),source))
          transferred[JSON.stringify([...destination,...path.slice(source.length)])]=value;
        else retained[key]=value;
      }
      col.folderDocs=retained;
      target.folderDocs={...(target.id===col.id?retained:target.folderDocs),...transferred};
      break;
    }
    case 'moveRequest': {
      if(!request)throw Error('Request not found');
      const target=next.find(c=>c.id===(action.targetCollectionId||col.id));if(!target)throw Error('Destination missing');
      col.requests=col.requests.filter(r=>r.id!==request.id);
      request.folderPath=Array.isArray(action.targetFolderPath)?[...action.targetFolderPath]:request.folderPath;
      const index=target.requests.findIndex(r=>r.id===action.beforeRequestId);
      const position=index<0?target.requests.length:index+(action.placement==='after'?1:0);
      target.requests.splice(position,0,request);break;
    }
    default: throw Error('Unsupported collection action');
  }
  return validateLibrary(next);
}
export function exportLocalCollection(collection){
  const result=createLocalPostmanExport([collection]);
  const item=result.item[0];
  return {...result,info:{...result.info,name:collection.name},item:item.item};
}
export function getNewRequestDraft(name,path,idFactory=uid){return newRequest(name,path,idFactory)}

export function updateLocalRequest(collections,collectionId,requestId,draft){
  draft=redactSavedRequest(draft);
  const next=collections.map(c=>c.id===collectionId?cloneCollection(c):c);
  const col=next.find(c=>c.id===collectionId);
  const index=col?.requests.findIndex(r=>r.id===requestId)??-1;
  if(index<0)throw Error('Saved request not found');
  const old=col.requests[index];
  col.requests[index]={...old,...draft,id:old.id,folderPath:old.folderPath,requestName:draft.name||old.requestName,
    binaryFile:{name:draft.binaryFile?.name||'',base64:''},
    formFields:(draft.formFields||[]).map(({fileBase64,...r})=>r),
    responseExamples:(draft.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}})),
    result:null,scriptLog:[],scriptTests:[],scriptError:''};
  return validateLibrary(next);
}
export function createLocalSavedRequest(collections,collectionId,draft,idFactory=uid){
  draft=redactSavedRequest(draft);
  const next=collections.map(c=>c.id===collectionId?cloneCollection(c):c);
  const col=next.find(c=>c.id===collectionId);
  if(!col)throw Error('Collection not found');
  const r={...newRequest(draft.name||'New Request',[],idFactory),...draft,
    binaryFile:{name:draft.binaryFile?.name||'',base64:''},formFields:(draft.formFields||[]).map(({fileBase64,...f})=>f),
    responseExamples:(draft.responseExamples||[]).map(example=>({...example,headers:{...(example.headers||{})}})),
    result:null,scriptLog:[],scriptTests:[],scriptError:''};
  col.requests.push(r);return {collections:validateLibrary(next),request:r};
}
