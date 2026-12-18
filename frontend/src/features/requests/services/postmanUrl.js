const decode=value=>{try{return decodeURIComponent(value.replace(/\+/g,' '));}catch{return value;}};
const encode=value=>new URLSearchParams([['',String(value??'')]]).toString().slice(1).replace(/%7B%7B([A-Za-z_$][\w.$-]*)%7D%7D/gi,'{{$1}}');

/** Preserve unresolved templates, ports, repeated query keys and disabled rows. */
export function toPostmanUrl(input,params=[]) {
  const source=String(input??'');
  const hashAt=source.indexOf('#'),hash=hashAt<0?'':source.slice(hashAt+1);
  const withoutHash=hashAt<0?source:source.slice(0,hashAt);
  const queryAt=withoutHash.indexOf('?'),base=queryAt<0?withoutHash:withoutHash.slice(0,queryAt);
  const rawQuery=queryAt<0?'':withoutHash.slice(queryAt+1);
  const query=rawQuery?rawQuery.split('&').filter(Boolean).map(part=>{const i=part.indexOf('=');return {key:decode(i<0?part:part.slice(0,i)),value:decode(i<0?'':part.slice(i+1))};}):[];
  const rows=(params||[]).filter(row=>row?.key).map(row=>({key:String(row.key),value:String(row.value??''),description:row.description||'',disabled:row.enabled===false}));
  const appended=rows.filter(row=>!row.disabled).map(row=>`${encode(row.key)}=${encode(row.value)}`).join('&');
  const fullQuery=[rawQuery,appended].filter(Boolean).join('&');
  const raw=base+(fullQuery?'?'+fullQuery:queryAt>=0?'?':'')+(hashAt>=0?'#'+hash:'');
  const parts={raw,query:[...query,...rows]};
  if(hashAt>=0)parts.hash=hash;
  const scheme=/^([A-Za-z][A-Za-z\d+.-]*|\{\{[^{}]+\}\}):\/\//.exec(base);
  const rest=scheme?base.slice(scheme[0].length):base;
  if(scheme)parts.protocol=scheme[1];
  const slash=rest.indexOf('/'),authority=slash<0?rest:rest.slice(0,slash);
  if(authority){
    // IPv6 and templated host names must not be split at internal punctuation.
    const hostPort=/^(\[[^\]]+\]|(?:\{\{[^{}]+\}\}|[^:])+)(?::(\d+|\{\{[^{}]+\}\}))?$/.exec(authority);
    const host=hostPort?.[1]||authority;
    parts.host=host.startsWith('[')?[host]:(host.match(/(?:\{\{[^{}]+\}\}|[^.])+/g)||[host]);
    if(hostPort?.[2])parts.port=hostPort[2];
  }
  if(slash>=0)parts.path=rest.slice(slash+1).split('/');
  return parts;
}
