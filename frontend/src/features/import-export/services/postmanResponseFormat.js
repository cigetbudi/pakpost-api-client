const reasons={100:'Continue',101:'Switching Protocols',200:'OK',201:'Created',202:'Accepted',204:'No Content',206:'Partial Content',301:'Moved Permanently',302:'Found',303:'See Other',304:'Not Modified',307:'Temporary Redirect',308:'Permanent Redirect',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',408:'Request Timeout',409:'Conflict',410:'Gone',412:'Precondition Failed',413:'Content Too Large',415:'Unsupported Media Type',418:"I'm a teapot",422:'Unprocessable Entity',429:'Too Many Requests',500:'Internal Server Error',501:'Not Implemented',502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout'};
export function postmanResponseCode(code,status='') {
  const parse=value=>/^([1-5]\d{2})(?:\s+.*)?$/.exec(String(value??'').trim());
  const match=parse(code)||parse(status);return match?Number(match[1]):0;
}
export function postmanExampleLabel(code,name='Example') {
  const label=String(name||'Example');
  return code&&!new RegExp('^\\[?'+code+'(?:\\]|\\s|$)').test(label)?`[${code}] ${label}`:label;
}
export function postmanResponseStatus(code,reason='') {
  const text=String(reason??'').trim().replace(/^[1-5]\d{2}(?:\s+|$)/, '');
  return text||reasons[code]||(code?'HTTP '+code:'');
}

// Only change whitespace outside strings; JSON.parse is validation, not serialization.
export function formatPostmanResponse(body,contentType='') {
  const raw=String(body??''),mime=String(contentType).toLowerCase();
  const jsonMime=mime.includes('json'),trim=raw.trim();
  let language=jsonMime?'json':mime.includes('xml')?'xml':mime.includes('html')?'html':'text';
  if(!jsonMime&&(!/^[\[{]/.test(trim)||mime.includes('xml')||mime.includes('html')))return {body:raw,language};
  try{JSON.parse(raw);}catch{return {body:raw,language};}
  language='json';
  let output='',depth=0;
  const tokens=raw.match(/"(?:[^"\\]|\\.)*"|[^\s\[\]{},:"]+|[\[\]{},:]/gs)||[];
  const line=()=>{output+='\n'+'  '.repeat(Math.min(depth,128));};
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i],prev=tokens[i-1],next=tokens[i+1];
    if(t==='{'||t==='['){output+=t;depth++;if(next!=='}'&&next!==']')line();}
    else if(t==='}'||t===']'){depth--;if(prev!=='{'&&prev!=='[')line();output+=t;}
    else if(t===','){output+=t;line();}
    else if(t===':')output+=': ';
    else output+=t;
    if(output.length>256000)return {body:raw,language};
  }
  return {body:output,language};
}
