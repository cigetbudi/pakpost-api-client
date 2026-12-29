import {exampleSnapshotQueryRows} from './exampleSnapshotUrl.js';
/** Read-only presentation derived only from the captured request/response. */
export function exampleTabLabel(target={}) {
  if(target.kind==='history')return target.name||'Request history';
  return `${target.requestName||'Request'} - ${target.name||'Example'}`;
}
export function exampleRequestRows(snapshot) {
  if(!snapshot)return {params:[],headers:[],formFields:[]};
  const params=exampleSnapshotQueryRows(snapshot.url);
  return {params,headers:Object.entries(snapshot.headers||{}).map(([key,value])=>({key,value:String(value??'')})),
    formFields:(snapshot.formFields||[]).map(field=>({key:field.key,value:field.fileName?`[File] ${field.fileName}`:String(field.value??'')}))};
}
