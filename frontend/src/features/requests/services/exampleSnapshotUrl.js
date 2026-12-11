/** Parse HTTP(S) example URLs without resolving variables or making requests. */
export function exampleSnapshotUrl(input){
  const raw=String(input??'').trim();
  if(!raw||raw.length>8192||/[\x00-\x20\x7f]/.test(raw.replace(/\{\{\s*[A-Za-z_$][\w.$-]*\s*\}\}/g,'')))return null;
  const tokens=[];let prefix='pakpostexamplevar';while(raw.toLowerCase().includes(prefix))prefix+='x';
  const tokenized=raw.replace(/\{\{\s*[A-Za-z_$][\w.$-]*\s*\}\}/g,value=>{const id=prefix+tokens.length+'end';tokens.push([id,value]);return id;});
  const leading=tokens.length&&tokenized.startsWith(tokens[0][0])&&(tokenized===tokens[0][0]||tokenized[tokens[0][0].length]==='/'||tokenized[tokens[0][0].length]==='?');
  let parsed;try{parsed=new URL(leading?'https://'+tokenized:tokenized);}catch{return null;}
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)return null;
  parsed.hash='';
  const restore=value=>{let s=String(value);for(const [id,token] of tokens)s=s.replaceAll(id,token);return s;};
  return {parsed,restore,render:()=>restore(leading?parsed.href.replace(/^https:\/\//,''):parsed.href)};
}
export function exampleSnapshotQueryRows(url){
  const data=exampleSnapshotUrl(url);return data?[...data.parsed.searchParams].map(([key,value])=>({key:data.restore(key),value:data.restore(value)})):[];
}
