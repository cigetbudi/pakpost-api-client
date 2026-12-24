import {validateCollectionVariableRows} from '../collections/services/collectionVariableSession.js';
import {isSensitiveVariable} from '../environments/services/variableExperience.js';
export function safeCollectionVariables(rows=[]){
 return validateCollectionVariableRows(rows).map(({key,value,isSecret,isRedacted})=>{const secret=isSecret||isSensitiveVariable(key)||isRedacted;return {key,value:isRedacted?'':value,isSecret:secret,...(isRedacted?{isRedacted:true}:{})};});
}
// Local protocol storage is not encrypted. Never write Cloud secrets to it.
export function assertLocalProtocolVariables(doc){
 if(doc.collections.some(c=>(c.variables||[]).some(v=>v.isRedacted||(v.isSecret||isSensitiveVariable(v.key))&&v.value)))throw Error('Secret defaults require encrypted Cloud Storage. Use session values in Local Storage or export without secrets.');
 return doc;
}
export function exportProtocolVariables(doc,includeSecrets=false){
 return {...doc,version:doc.version>=6?6:doc.version>=4?(includeSecrets?5:4):doc.version,collections:doc.collections.map(c=>Object.hasOwn(c,'variables')?{...c,variables:(c.variables||[]).map(({key,value,isSecret,isRedacted})=>({key,value:isRedacted||(!includeSecrets&&(isSecret||isSensitiveVariable(key)))?'':value,isSecret:!!(isSecret||isSensitiveVariable(key)||isRedacted)}))}:c)};
}
export function resolveProtocolVariables(collection,environment){return {...collection,...environment};}

// The editor preview and dispatcher use the same scope. A restricted environment
// definition must shadow a same-named collection default, not silently fall back.
export function protocolVariableContext(collection,collectionValues,environment,environmentValues){
 const collectionLabel=collection?`Collection · ${collection.name}`:'';
 const environmentLabel=environment?`Environment · ${environment.name}`:'Environment · Session only';
 const definitions=new Map((collection?.variables||[]).map(row=>[row.key,{key:row.key,isSecret:!!row.isSecret,isRedacted:!!row.isRedacted,scopeKind:'collection',scopeLabel:collectionLabel}]));
 const readable={...collectionValues};
 for(const row of definitions.values())if(row.isRedacted)delete readable[row.key];
 for(const key of Object.keys(readable))if(!definitions.has(key))definitions.set(key,{key,isSecret:isSensitiveVariable(key),scopeKind:'collection',scopeLabel:collectionLabel});
 const values=resolveProtocolVariables(readable,environmentValues);
 const envRows=new Map((environment?.variables||[]).filter(row=>row?.key).map(row=>[row.key,row]));
 for(const key of new Set([...envRows.keys(),...Object.keys(environmentValues)])){
   const row=envRows.get(key),prior=definitions.get(key);
   if(!row?.isRedacted&&!Object.hasOwn(environmentValues,key)&&Object.hasOwn(readable,key))continue;
   definitions.set(key,{key,isSecret:!!row?.isSecret||!!prior?.isSecret,isRedacted:!!row?.isRedacted,scopeKind:'environment',scopeLabel:environmentLabel});
   if(row?.isRedacted)delete values[key];
 }
 return {variables:values,definitions:[...definitions.values()],source:environment?environmentLabel:collectionLabel||'No active variable scope'};
}

// REST collection quick edits are private session overrides, not saved defaults.
export function editProtocolCollectionSession(rows,values,key,value){
 if(rows.some(row=>row.key===key&&row.isRedacted))throw Error('Restricted variable cannot be edited');
 const next={...values,[key]:String(value)};
 validateCollectionVariableRows(Object.entries(next).map(([key,value])=>({key,value})));
 return next;
}

// Only disclose validated variable identifiers. Fetch/parser exceptions may
// contain resolved URLs, credentials or request bodies; never echo those.
export function protocolRequestError(error){
 const message=String(error?.message||'');
 const missing=/^Missing variable: ([A-Za-z_][\w.-]{0,119})$/.exec(message);
 if(missing)return `Unresolved variable: ${missing[1]}. Check the active collection and environment.`;
 const unresolved=/^Unresolved environment variable: (\$?[A-Za-z_][\w]*(?:, \$?[A-Za-z_][\w]*)*)$/.exec(message);
 if(unresolved)return `Unresolved variable: ${unresolved[1].slice(0,120)}. Check the active collection and environment.`;
 if(message==='Active environment unavailable')return message;
 if(message==='Invalid URL'||message==='Invalid endpoint'||message==='Invalid destination: use an explicit supported URL without embedded credentials or fragment')return 'Invalid endpoint URL. Check the URL and empty or unresolved variables.';
 return 'Request or connection failed. Check endpoint, payload, TLS/CORS and supported protocol.';
}
