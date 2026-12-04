/** Collection save boundary. Keep auth type and variable references, not literal secrets. */
const ref=String.raw`(?:\{\{\s*[A-Za-z_]\w*\s*\}\}|<<\s*[A-Za-z_]\w*\s*>>)`;
const variablePattern=new RegExp('^'+ref+'$');
const headerReference=new RegExp('^(?:(?:Bearer|Basic|Token)\\s+)?'+ref+'$','i');
export const isVariableReference=value=>variablePattern.test(String(value??'').trim());
export const isHeaderReference=value=>headerReference.test(String(value??'').trim());
const canonicalReference=value=>String(value??'').trim().replace(/\{\{\s*([A-Za-z_]\w*)\s*\}\}|<<\s*([A-Za-z_]\w*)\s*>>/g,(_,a,b)=>`{{${a||b}}}`);
export const savedSecret=value=>isVariableReference(value)?canonicalReference(value):'';
const sensitiveNames=/^(authorization|proxy-authorization|cookie|set-cookie|api[-_]?key|x-api[-_]?key|x-auth-token|x-access-token|x-client-secret|x-secret-key|x-signature|access[-_]?token|refresh[-_]?token|token|client[-_]?secret|password|passwd|secret|signature|x-token|x-password)$/i;
const nameOf=value=>String(value??'').trim().toLowerCase();
export const isCredentialName=(key,custom='')=>sensitiveNames.test(nameOf(key))||Boolean(nameOf(custom)&&nameOf(custom)===nameOf(key));
export function redactCredentialRows(rows=[],custom='',header=false){
  return (rows||[]).map(row=>{
    if(!isCredentialName(row.key,custom))return {...row};
    const value=String(row.value??'').trim();
    return {...row,value:header&&headerReference.test(value)?canonicalReference(value):savedSecret(value)};
  });
}
// Preserve unresolved base URLs and query formatting. Only known query credentials are cleared.
export function redactCredentialUrl(url,custom=''){
  const raw=String(url??'');const question=raw.indexOf('?');if(question<0)return raw;
  const hash=raw.indexOf('#',question);const end=hash<0?raw.length:hash;
  const query=raw.slice(question+1,end).split('&').map(part=>{
    const eq=part.indexOf('=');if(eq<0)return part;
    let key=part.slice(0,eq),value=part.slice(eq+1);
    try{key=decodeURIComponent(key.replace(/\+/g,' '));}catch{}
    if(!isCredentialName(key,custom))return part;
    try{value=decodeURIComponent(value);}catch{}
    const safe=savedSecret(value);return part.slice(0,eq+1)+safe;
  }).join('&');
  return raw.slice(0,question+1)+query+raw.slice(end);
}
export function redactSavedRequest(draft={}){
  const custom=draft.authType==='apiKey'?draft.apiKeyName:'';
  return {...draft,bearerToken:savedSecret(draft.bearerToken),basicUsername:savedSecret(draft.basicUsername),basicPassword:savedSecret(draft.basicPassword),apiKeyValue:savedSecret(draft.apiKeyValue),
    rows:redactCredentialRows(draft.rows,custom,true),params:redactCredentialRows(draft.params,custom),
    ...(draft.url===undefined?{}:{url:redactCredentialUrl(draft.url,custom)})};
}
