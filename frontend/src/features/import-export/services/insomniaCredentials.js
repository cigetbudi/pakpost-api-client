import {isCredentialName,isVariableReference,isHeaderReference} from '../../requests/services/credentialPolicy.js';
import {stripJsonComments} from '../../requests/services/jsonComments.js';

export const insomniaCredentialName=key=>isCredentialName(key)||/^(?:user[-_]?name|pass(?:word|wd)?|access[-_]?token|refresh[-_]?token|auth[-_]?token|id[-_]?token)$/i.test(String(key??'').trim());
const mask=value=>(value==null||value==='')||isVariableReference(value)||isHeaderReference(value)||value==='[REDACTED]'?value:'{{REDACTED}}';
export const maskInsomniaRows=rows=>(rows||[]).map(r=>({...r,value:insomniaCredentialName(r.key)?mask(r.value):r.value}));

// Scan JSON tokens rather than reserializing the whole payload: preserve number
// precision, whitespace, duplicate business keys, and JSONC comments.
export function maskInsomniaJson(text){
  const source=String(text??'');if(!source.trim())return source;
  const clean=stripJsonComments(source);
  const tokens=[...clean.matchAll(/"(?:\\[\s\S]|[^"\\])*"|\{\{[^{}]*\}\}|[{}\[\]:,]|[^\s{}\[\]:,"]+/g)];
  const edits=[];
  for(let i=0;i<tokens.length-2;i++){
    const key=tokens[i];if(!key[0].startsWith('"')||tokens[i+1][0]!==':')continue;
    let name;try{name=JSON.parse(key[0]);}catch{continue;}
    if(!insomniaCredentialName(name))continue;
    let j=i+2;const start=tokens[j];let end=start;
    if(start[0]==='{'||start[0]==='['){
      let depth=0;
      for(;j<tokens.length;j++){const t=tokens[j][0];if(t==='{'||t==='[')depth++;if(t==='}'||t===']')depth--;if(depth===0){end=tokens[j];break;}}
      if(depth!==0)throw Error('Cannot safely redact incomplete JSON credential field.');
    }else if(start[0].startsWith('"')){let value;try{value=JSON.parse(start[0]);}catch{throw Error('Cannot safely redact malformed credential field.');}if(mask(value)===value){i=j;continue;}}
    else if(isVariableReference(start[0])){i=j;continue;}
    else if([',','}',']',':'].includes(start[0]))throw Error('Cannot safely redact malformed credential field.');
    edits.push([start.index,end.index+end[0].length,JSON.stringify('{{REDACTED}}')]);i=j;
  }
  let out=source;for(const [a,b,value] of edits.reverse())out=out.slice(0,a)+value+out.slice(b);return out;
}
export function maskInsomniaUrl(url){
  const raw=String(url??'');const q=raw.indexOf('?');if(q<0)return raw;const hash=raw.indexOf('#',q);const end=hash<0?raw.length:hash;
  const query=raw.slice(q+1,end).split('&').map(part=>{const eq=part.indexOf('=');if(eq<0)return part;let key=part.slice(0,eq),value=part.slice(eq+1);try{key=decodeURIComponent(key.replace(/\+/g,' '));value=decodeURIComponent(value.replace(/\+/g,' '));}catch{}return insomniaCredentialName(key)?part.slice(0,eq+1)+mask(value):part;}).join('&');
  return raw.slice(0,q+1)+query+raw.slice(end);
}
export function maskInsomniaBody(body,mime){return (/json/i.test(String(mime||''))||/^\s*[\[{]/.test(String(body??'')))?maskInsomniaJson(body):body;}
export function protectInsomniaDraft(draft,includeSecrets){
  if(includeSecrets)return draft;
  return {...draft,basicUsername:mask(draft.basicUsername),url:maskInsomniaUrl(draft.url),rows:maskInsomniaRows(draft.rows),params:maskInsomniaRows(draft.params),formFields:maskInsomniaRows(draft.formFields),body:maskInsomniaBody(draft.body,draft.format)};
}
export function insomniaEnvironmentData(variables,includeSecrets=false){
  const rows=(variables||[]).filter(v=>v?.key?.trim());
  return {data:Object.fromEntries(rows.map(v=>[v.key,v.isRedacted||!includeSecrets&&(v.isSecret||insomniaCredentialName(v.key))?'':String(v.value??'')])),confidentialKeys:rows.filter(v=>v.isSecret||v.isRedacted||insomniaCredentialName(v.key)).map(v=>v.key)};
}
