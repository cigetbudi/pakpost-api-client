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
  return command;
}
