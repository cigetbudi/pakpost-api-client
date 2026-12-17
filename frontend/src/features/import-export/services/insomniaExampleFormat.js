import {sanitizeResponseExamples} from '../../requests/services/responseExamples.js';
import {maskInsomniaBody,maskInsomniaRows,maskInsomniaUrl} from './insomniaCredentials.js';
const v=x=>String(x??'').replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,'{{ _.$1 }}');
const rows=items=>(items||[]).filter(x=>x.key).map(x=>({name:x.key,value:v(x.value),...(x.fileName?{type:'file',fileName:x.fileName.split(/[\\/]/).pop()}:{}),disabled:x.enabled===false}));
const headerRows=h=>Object.entries(h||{}).map(([key,value])=>({key,value:String(value??'')}));
export function exportInsomniaExamples(draft,parentId,{includeSecrets=false,start=0}={}){
  const examples=[];let omitted=0;
  for(const [i,e] of sanitizeResponseExamples(draft.responseExamples).entries()){
    if(e.isBinary||e.statusCode<100||e.statusCode>599){omitted++;continue;}
    const snap=e.requestSnapshot;let request={method:draft.method||'GET',url:'',headers:[],parameters:[],body:{}};
    if(snap){
      const mime=snap.contentType||'text/plain';const mode=snap.bodyMode;
      const fields=includeSecrets?snap.formFields:maskInsomniaRows(snap.formFields);
      const body=mode==='raw'?{mimeType:mime,text:v(includeSecrets?snap.body:maskInsomniaBody(snap.body,mime))}:mode==='multipart'||mode==='urlencoded'?{mimeType:mode==='multipart'?'multipart/form-data':'application/x-www-form-urlencoded',params:rows(fields)}:mode==='binary'?{mimeType:'application/octet-stream'}:{};
      request={method:snap.method,url:v(includeSecrets?snap.url:maskInsomniaUrl(snap.url)),parameters:[],headers:rows(includeSecrets?headerRows(snap.headers):maskInsomniaRows(headerRows(snap.headers))),body};
    }
    const rh=headerRows(e.headers).filter(x=>! /^(set-cookie|content-length)$/i.test(x.key));
    if(!rh.some(x=>/^content-type$/i.test(x.key)))rh.push({key:'Content-Type',value:e.contentType||'text/plain'});
    examples.push({_id:`exp_pakpost_${start+i+1}`, _type:'example',parentId,name:e.name,description:[e.description,!snap?'PakPost: original request unavailable.':'',e.truncated?'PakPost: captured response was truncated.':''].filter(Boolean).join('\n'),metaSortKey:i,request,response:{statusCode:e.statusCode,statusMessage:e.reasonPhrase,headers:(includeSecrets?rh:maskInsomniaRows(rh)).map(x=>({name:x.key,value:x.value})),body:includeSecrets?e.body:maskInsomniaBody(e.body,e.contentType)}});
  }
  return {examples,omitted};
}
