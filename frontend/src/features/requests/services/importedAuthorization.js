/** Promote unambiguous imported headers into the Authorization editor.
 * Keep unknown schemes, disabled rows, opaque Basic references and ambiguous duplicates manual.
 */
const nameOf=x=>String(x??'').trim().toLowerCase();
const apiKeyNames=new Set(['x-api-key','api-key','apikey','x-api_key']);
function decodeBasic(value){
  try{
    if(!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
    const text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(value),x=>x.charCodeAt(0)));
    const split=text.indexOf(':');if(split<0)return null;
    return {basicUsername:text.slice(0,split),basicPassword:text.slice(split+1)};
  }catch{return null;}
}
export function normalizeImportedAuthorization(draft){
  const rows=draft.rows||[];const active=rows.filter(r=>r.enabled!==false&&r.key?.trim());
  const authRows=active.filter(r=>nameOf(r.key)==='authorization');
  const keys=active.filter(r=>apiKeyNames.has(nameOf(r.key)));
  let auth={};let remove=null;
  const kind=draft.authType||'none';
  if(kind==='none'){
    if(authRows.length===1){
      const r=authRows[0],match=String(r.value??'').trim().match(/^(Bearer|Basic)\s+(.+)$/i);
      if(match?.[1].toLowerCase()==='bearer'){auth={authType:'bearer',bearerToken:match[2].trim()};remove=r;}
      else if(match?.[1].toLowerCase()==='basic'){
        const credentials=decodeBasic(match[2].trim());if(credentials){auth={authType:'basic',...credentials};remove=r;}
      }
    }else if(!authRows.length&&keys.length===1){
      const r=keys[0];auth={authType:'apiKey',apiKeyName:r.key,apiKeyValue:String(r.value??''),apiKeyIn:'header'};remove=r;
    }
  }else if(kind==='bearer'||kind==='basic'){
    // Explicit imported authorization is authoritative; discard only an equivalent scheme.
    if(authRows.length===1&&new RegExp('^'+kind+'\\s+','i').test(String(authRows[0].value??'').trim())){
      const r=authRows[0];
      if(kind==='bearer'&&!draft.bearerToken)auth.bearerToken=String(r.value).trim().replace(/^Bearer\s+/i,'');
      if(kind==='basic'&&!draft.basicUsername&&!draft.basicPassword){
        const decoded=decodeBasic(String(r.value).trim().replace(/^Basic\s+/i,''));if(!decoded)return draft;Object.assign(auth,decoded);
      }
      remove=r;
    }
  }else if(kind==='apiKey'&&draft.apiKeyIn!=='query'){
    const matches=active.filter(r=>nameOf(r.key)===nameOf(draft.apiKeyName));
    if(matches.length===1){remove=matches[0];if(!draft.apiKeyValue)auth.apiKeyValue=String(remove.value??'');}
  }
  if(!remove&&!Object.keys(auth).length)return draft;
  return {...draft,...auth,rows:rows.filter(r=>r!==remove)};
}
