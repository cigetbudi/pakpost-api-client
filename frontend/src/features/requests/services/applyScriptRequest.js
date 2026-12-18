import {setHeader,headerName} from './generatedHeaders.js';
import {resolveVars} from './requestVariableResolution.js';

export function applyScriptRequest(command,script,variables){
  for(const name of script.requestHeaderRemovals||[]){
    const resolved=headerName(resolveVars(name,variables).value);
    for(const key of Object.keys(command.headers))if(headerName(key)===resolved)delete command.headers[key];
    if(resolved==='content-type'&&command.bodyMode==='raw')command.contentType=null;
  }
  for(const [name,value] of Object.entries(script.requestHeaderOverrides||{})){
    const key=resolveVars(name,variables).value;
    setHeader(command.headers,key,resolveVars(value,variables).value);
    if(headerName(key)==='content-type'&&command.bodyMode==='raw')command.contentType=command.headers[key];
  }
  if(script.requestBodyOverride!==undefined){
    if(command.bodyMode!=='raw')throw Error('Only raw body updates are supported');
    command.body=resolveVars(script.requestBodyOverride,variables).value;
    if(command.contentType&&!Object.keys(command.headers).some(k=>headerName(k)==='content-type')&&!(script.requestHeaderRemovals||[]).includes('content-type'))setHeader(command.headers,'Content-Type',command.contentType);
  }
  if(script.requestQueryMutations?.length){
    const target=new URL(command.url);
    for(const op of script.requestQueryMutations){const key=resolveVars(op.key,variables).value,value=resolveVars(op.value??'',variables).value;
      if(op.op==='remove')target.searchParams.delete(key);else if(op.op==='upsert')target.searchParams.set(key,value);else if(op.op==='add')target.searchParams.append(key,value);else throw Error('Invalid query operation');}
    command.url=target.toString();
  }
  if(script.requestFormMutations?.length){
    if(!['multipart','urlencoded'].includes(command.bodyMode))throw Error('Form mutation requires a structured body');
    let fields=[...(command.formFields||[])];
    for(const op of script.requestFormMutations){const key=resolveVars(op.key,variables).value,value=resolveVars(op.value??'',variables).value;
      if(!key||/[\r\n\0]/.test(key)||fields.some(f=>f.key===key&&f.fileName))throw Error('Script cannot mutate file fields or invalid keys');
      if(op.op==='remove')fields=fields.filter(x=>x.key!==key);else {const row={key,value,fileName:null,base64:null,contentType:null};if(op.op==='upsert'){const index=fields.findIndex(x=>x.key===key);fields=fields.filter(x=>x.key!==key);fields.splice(index<0?fields.length:index,0,row);}else if(op.op==='add')fields.push(row);else throw Error('Invalid form operation');}
      if(fields.length>500)throw Error('Form field quota exceeded');
    }command.formFields=fields;
  }
  return command;
}
