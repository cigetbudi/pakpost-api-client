import {endpoint,LIMIT,abortCheck} from './engine.js';
export const MAX_MESSAGES=100, MAX_MESSAGE=16384;
export function appendMessage(previous,entry){
  const next=[...previous,{...entry,text:String(entry.text).slice(0,MAX_MESSAGE)}];let total=next.reduce((sum,x)=>sum+x.text.length,0);
  while(next.length>MAX_MESSAGES||total>LIMIT.stream){total-=next.shift().text.length;}return next;
}
export function createSseParser(onEvent,initialId=''){
  let line='',data=[],length=0,type='',lastId=initialId,retry=null,skipLF=false;
  function finish(){
    if(!line){if(data.length)onEvent({type:type||'message',id:lastId,data:data.join('\n'),retry});data=[];length=0;type='';return;}
    if(line[0]===':'){line='';return;}
    const i=line.indexOf(':'),key=i<0?line:line.slice(0,i);let v=i<0?'':line.slice(i+1);if(v[0]===' ')v=v.slice(1);
    if(key==='data'){length+=v.length+1;if(length>MAX_MESSAGE)throw Error('SSE event exceeds limit');data.push(v);}
    else if(key==='event')type=v.slice(0,128);else if(key==='id'&&!v.includes('\0'))lastId=v.slice(0,512);else if(key==='retry'&&/^\d{1,8}$/.test(v))retry=Number(v);
    line='';
  }
  return {push(chunk){for(const ch of chunk){if(skipLF){skipLF=false;if(ch==='\n')continue;}if(ch==='\r'||ch==='\n'){finish();if(ch==='\r')skipLF=true;}else{line+=ch;if(line.length>MAX_MESSAGE)throw Error('SSE line exceeds limit');}}}};
}
export async function readSse(raw,{signal,onEvent,lastId='',requestHeaders={},fetcher=globalThis.fetch}={}){
  const url=endpoint(raw);abortCheck(signal);const headers={...requestHeaders,Accept:'text/event-stream'};if(lastId)headers['Last-Event-ID']=lastId;
  const response=await fetcher(url,{headers,signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!response.ok||!/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){try{await response.body?.cancel();}catch{}throw Error('Expected a successful text/event-stream response');}
  const reader=response.body?.getReader();if(!reader)throw Error('Streaming body unavailable');
  let bytes=0,events=0;const decoder=new TextDecoder();const parser=createSseParser(event=>{if(++events>2000)throw Error('SSE event limit reached; reconnect manually');onEvent(event);},lastId);
  try{while(true){abortCheck(signal);const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4*1024*1024)throw Error('SSE session byte limit reached');parser.push(decoder.decode(value,{stream:true}));}}finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
export function openSocket(raw,{onMessage,onStatus,protocols,Socket=globalThis.WebSocket}={}){
  const url=endpoint(raw,['ws:','wss:']);const ws=protocols?new Socket(url,protocols):new Socket(url);let closed=false,count=0,bytes=0,sent=0;
  ws.binaryType='arraybuffer';const stop=()=>{if(closed)return;closed=true;clearTimeout(timer);ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;try{ws.close();}catch{}};
  const timer=setTimeout(()=>{stop();onStatus('Session time limit reached');},120000);
  ws.onopen=()=>{if(closed)return;if(protocols&&!protocols.includes(ws.protocol)){stop();onStatus('WebSocket subprotocol unavailable');return;}onStatus('Connected');};
  ws.onmessage=e=>{if(closed)return;const size=typeof e.data==='string'?new TextEncoder().encode(e.data).length:e.data?.byteLength||0;bytes+=size;if(++count>2000||size>MAX_MESSAGE||bytes>4*1024*1024){stop();onStatus('Message/session limit reached');return;}onMessage(typeof e.data==='string'?e.data:`[Binary: ${size} bytes]`);};
  ws.onerror=()=>{stop();onStatus('WebSocket failed (check endpoint, Origin and browser policy)');};
  ws.onclose=()=>{stop();onStatus('Disconnected');};
  return {stop,send(value){if(closed||ws.readyState!==1)throw Error('Socket is not connected');if(typeof value!=='string'||new TextEncoder().encode(value).length>MAX_MESSAGE||ws.bufferedAmount>LIMIT.stream)throw Error('Message or send buffer limit reached');sent+=new TextEncoder().encode(value).length;if(sent>4*1024*1024){stop();onStatus('Send budget reached');throw Error('Send budget reached');}ws.send(value);}};
}
