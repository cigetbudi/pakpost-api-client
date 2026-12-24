import {runSandbox} from '../requests/services/runScript.js';
import {postmanRequestSnapshot} from '../requests/services/postmanCompat.js';
import {protocolSettings} from './requestSettings.js';
const snapshot=(draft,command)=>postmanRequestSnapshot({method:'POST',url:command?.url||draft.url,headers:command?.headers||Object.fromEntries(protocolSettings(draft).rows.filter(r=>r.enabled&&r.key).map(r=>[r.key,r.value])),body:command?.body||JSON.stringify({query:draft.query,variables:JSON.parse(draft.variables||'{}'),...(draft.operation?{operationName:draft.operation}:{})}),format:'application/json'});
export const blankScriptState=()=>({logs:[],tests:[],error:'',diagnostic:null});
export async function runProtocolPre(draft,variables,signal,sandbox=runSandbox,collection={}){
 const settings=protocolSettings(draft);if(!settings.preScript.trim())return null;
 return sandbox(settings.preScript,'pre',variables,snapshot(draft),null,{},collection,{},{requestName:draft.name},{},{signal});
}
export async function runProtocolPost(draft,variables,command,response,pre,signal,sandbox=runSandbox,collection={}){
 const settings=protocolSettings(draft);if(!settings.postScript.trim())return null;
 return sandbox(settings.postScript,'post',pre?.environmentVariables||variables,command,response,pre?.localVariables||{},collection,{},{requestName:draft.name},pre?.legacyHelpers||{},{signal});
}
