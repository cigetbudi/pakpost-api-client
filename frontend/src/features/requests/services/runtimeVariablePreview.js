import {collectRuntimeVariableNames} from './runtimeVariableHints.js';
import {isSensitiveVariable} from '../../environments/services/variableExperience.js';

// Only previews from the completed pre phase. Never use these for resolution.
const privateName=key=>isSensitiveVariable(key)||/(username|user_name|signature|cookie|passphrase|pin$|otp$)/i.test(key);
const privateValue=value=>/^\s*(?:Bearer|Basic)\s+\S/i.test(value)||/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/.test(value)||/"[^"\n]*(?:password|passwd|token|secret|authorization|api[_-]?key|username|signature|cookie)[^"\n]*"\s*:/i.test(value);
export function captureRuntimeVariablePreview(pre,{preScript='',collectionPreScript='',environmentValues={},collectionValues={}}={}){
  const names=collectRuntimeVariableNames(collectionPreScript,preScript),out=Object.create(null);
  const changed=(values,before,key)=>Object.hasOwn(values||{},key)&&(!Object.hasOwn(before||{},key)||values[key]!==before[key]);
  for(const key of names){
    const local=pre.localVariables||{},env=pre.environmentVariables||{},collection=pre.collectionVariables||{};
    if(!Object.hasOwn(local,key)&&!changed(env,environmentValues,key)&&!changed(collection,collectionValues,key))continue;
    // The merged pre-phase map is the value actually used to build the request.
    if(!Object.hasOwn(pre.variables||{},key))continue;
    const raw=pre.variables[key];if(raw!==null&&!['string','number','boolean'].includes(typeof raw))continue;
    const value=String(raw??'');
    out[key]=privateName(key)||privateValue(value)?{masked:true}:{value:value.slice(0,512),truncated:value.length>512};
  }
  return out;
}
export function protectRuntimePreview(ui,preview={}){
  const protectedKeys=new Set((ui?.definitions||[]).filter(row=>row.isSecret||row.isRedacted).map(row=>row.key));
  return Object.fromEntries(Object.entries(preview).filter(([key])=>!ui?.definitions?.some(row=>row.key===key&&row.isRedacted)).map(([key,value])=>[key,protectedKeys.has(key)?{masked:true}:value]));
}
export function attachRuntimePreview(ui,preview={}){
  if(!ui||!Object.keys(preview).length)return ui;
  let changed=false;
  const definitions=(ui.definitions||[]).map(row=>{
    if(!row.runtimeHint||row.isRedacted||Object.hasOwn(ui.variables||{},row.key)||!Object.hasOwn(preview,row.key))return row;
    changed=true;
    return {...row,runtimePreview:isSensitiveVariable(row.key,row)?{masked:true}:preview[row.key]};
  });
  return changed?{...ui,definitions}:ui;
}
// A bounded, workbench-owned cache. Context changes replace the entire cache.
export function createRuntimePreviewCache(){
  const entries=new Map(),tickets=new Map();
  return {
    read:(id,signature)=>entries.get(id)?.signature===signature?entries.get(id).preview:{},
    begin(id){entries.delete(id);const ticket={};tickets.set(id,ticket);return ticket;},
    publish(id,signature,ticket,preview){if(tickets.get(id)!==ticket)return false;tickets.delete(id);entries.delete(id);entries.set(id,{signature,preview});if(entries.size>50)entries.delete(entries.keys().next().value);return true;},
    invalidate(id){entries.delete(id);tickets.delete(id);},
    retain(ids){const keep=new Set(ids);for(const id of new Set([...entries.keys(),...tickets.keys()]))if(!keep.has(id)){entries.delete(id);tickets.delete(id);}},
    clear(){entries.clear();tickets.clear();}
  };
}
