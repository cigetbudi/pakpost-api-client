// Compatibility codec for the documented native example block layout.
// @usebruno/lang 0.12.0 published on npm does not ship the example submodules.
// Ordinary request/environment/collection parsing remains with @usebruno/lang.
const s=value=>String(value??'');
const list=value=>Array.isArray(value)?value:[];
const modes={json:'json',text:'text',xml:'xml','form-urlencoded':'formUrlEncoded','multipart-form':'multipartForm'};
const tags=Object.fromEntries(Object.entries(modes).map(([tag,mode])=>[mode,tag]));
const invalid=()=>{throw Error('Unsupported or malformed Bruno example block');};
function lineValue(value){const text=s(value);if(/[\r\n\x00]/.test(text))invalid();return text;}
function key(value){const text=lineValue(value);if(!text||text.startsWith('~'))invalid();return /[:"{}\s\\]/.test(text)?'"'+text.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"':text;}
const indent=(text,n=2)=>s(text).split('\n').map(line=>' '.repeat(n)+line).join('\n');
function fields(lines){
  const result=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i];if(!line.trim())continue;
    const m=line.match(/^(~?"(?:\\.|[^"\\])*"|[^:]+):[ \t]*(.*)$/);if(!m)invalid();
    let name=m[1].trim(),value=m[2],enabled=!name.startsWith('~');if(!enabled)name=name.slice(1);
    if(name.startsWith('"')){try{name=JSON.parse(name);}catch{invalid();}}
    if(!name)invalid();
    if(value==="'''"){
      const body=[];while(++i<lines.length&&lines[i]!=="'''"){if(lines[i].trim()&&!lines[i].startsWith('  '))invalid();body.push(lines[i].replace(/^ {2}/,''));}
      if(i===lines.length)invalid();value=body.join('\n');
    }
    result.push({name,value,enabled});
  }
  return result;
}
function entries(lines){
  const result=new Map();
  for(let i=0;i<lines.length;i++){
    const line=lines[i];if(!line.trim())continue;
    if(/^\s/.test(line))invalid();
    const m=line.match(/^([\w:-]+):[ \t]*(.*)$/);if(!m||result.has(m[1]))invalid();
    const name=m[1];let value=m[2];
    if(value==='{'){
      const inner=[];while(++i<lines.length&&lines[i]!=='}'){if(lines[i].trim()&&!lines[i].startsWith('  '))invalid();inner.push(lines[i].replace(/^ {2}/,''));}
      if(i===lines.length)invalid();value=inner;
    }else if(value==="'''"){
      const inner=[];while(++i<lines.length&&lines[i]!=="'''"){if(lines[i].trim()&&!lines[i].startsWith('  '))invalid();inner.push(lines[i].replace(/^ {2}/,''));}
      if(i===lines.length)invalid();value=inner.join('\n');
    }
    result.set(name,value);
  }
  return result;
}
function getText(map,name,fallback=''){const v=map.get(name);if(v===undefined)return fallback;if(typeof v!=='string')invalid();return v;}
function getBlock(map,name){const v=map.get(name);if(v===undefined)return [];if(!Array.isArray(v))invalid();return v;}
function only(map,keys){for(const k of map.keys())if(!keys.includes(k))invalid();}
export function parseExample(source){
  const top=entries(source.replace(/\r\n/g,'\n').split('\n'));only(top,['name','description','request','response']);
  if(!top.has('request')||!top.has('response'))invalid();
  const req=entries(getBlock(top,'request')),res=entries(getBlock(top,'response'));
  only(req,['url','method','mode','headers','params:query','params:path',...Object.keys(modes).map(k=>'body:'+k)]);
  only(res,['headers','status','body']);
  const body={mode:getText(req,'mode','none')};if(modes[body.mode])body.mode=modes[body.mode];
  const bodyTags=Object.keys(modes).filter(k=>req.has('body:'+k));if(bodyTags.length>1)invalid();
  if(bodyTags.length){const tag=bodyTags[0],mode=modes[tag];body.mode=mode;const content=getBlock(req,'body:'+tag);body[mode]=['formUrlEncoded','multipartForm'].includes(mode)?fields(content).map(r=>{if(mode==='multipartForm'&&r.value.startsWith('@file('))invalid();return {...r,type:'text'};}):content.join('\n');}
  if(body.mode!=='none'&&!tags[body.mode])invalid();
  const status=entries(getBlock(res,'status'));only(status,['code','text']);const code=Number(getText(status,'code'));if(!Number.isInteger(code)||code<100||code>599)invalid();
  const responseBody=entries(getBlock(res,'body'));only(responseBody,['type','content']);
  const request={url:getText(req,'url'),method:getText(req,'method'),body,headers:fields(getBlock(req,'headers')),params:[...fields(getBlock(req,'params:query')).map(r=>({...r,type:'query'})),...fields(getBlock(req,'params:path')).map(r=>({...r,type:'path'}))]};
  if(!request.url||!request.method)invalid();
  return {name:getText(top,'name'),description:getText(top,'description'),request,response:{status:code,statusText:getText(status,'text'),headers:fields(getBlock(res,'headers')),body:{type:getText(responseBody,'type','text'),content:getText(responseBody,'content')}}};
}
function block(name,lines){return `${name}: {\n${indent(lines.join('\n'))}\n}`;}
function multiline(name,value){const text=s(value).replace(/\r\n/g,'\n');if(text.includes("'''"))invalid();return `${name}: '''\n${indent(text)}\n'''`;}
function rows(items){return list(items).map(row=>{if(row.type==='file')invalid();const name=(row.enabled===false?'~':'')+key(row.name);return /[\r\n]/.test(s(row.value))?multiline(name,row.value):`${name}: ${lineValue(row.value)}`;});}
export function writeExample(example){
  const req=example.request||{},res=example.response||{},body=req.body||{},mode=body.mode||'none';
  const request=[`url: ${lineValue(req.url)}`,`method: ${lineValue(req.method)}`,`mode: ${mode}`];
  for(const type of ['query','path']){const params=list(req.params).filter(p=>(p.type||'query')===type);if(params.length)request.push(block('params:'+type,rows(params)));}
  if(list(req.headers).length)request.push(block('headers',rows(req.headers)));
  if(mode!=='none'){
    const tag=tags[mode];if(!tag)invalid();
    const content=['formUrlEncoded','multipartForm'].includes(mode)?rows(body[mode]):s(body[mode]).replace(/\r\n/g,'\n').split('\n');
    request.push(block('body:'+tag,content));
  }
  const response=[];if(list(res.headers).length)response.push(block('headers',rows(res.headers)));
  response.push(block('status',[`code: ${lineValue(res.status)}`,`text: ${lineValue(res.statusText)}`]));
  if(res.body)response.push(block('body',[`type: ${lineValue(res.body.type||'text')}`,multiline('content',res.body.content)]));
  const top=[`name: ${lineValue(example.name)}`];if(example.description)top.push(/[\r\n]/.test(example.description)?multiline('description',example.description):`description: ${lineValue(example.description)}`);
  return [...top,block('request',request),block('response',response)].join('\n\n');
}
