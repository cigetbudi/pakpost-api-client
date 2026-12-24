import {protocolSettings,protocolPreviewHeaders} from './requestSettings.js';
import {template} from './library.js';
import {generateCode,GENERATORS} from '../requests/services/requestCodeGeneration.js';
import {grpcFrame} from './transport.js';
const json=v=>JSON.stringify(v,null,2);
export function protocolGenerators(protocol,draft){
  if(protocol==='graphql'&&draft.mode!=='subscription')return GENERATORS;
  if(protocol==='sse')return [['curl','cURL (streaming)'],['fetch','JavaScript Fetch (streaming)']];
  if(protocol==='grpc')return [['fetch','JavaScript gRPC-Web (binary)']];
  return [['javascript','JavaScript WebSocket']];
}
export function generateProtocolCode(protocol,draft,language){
  // Do not resolve environment values or copy literal header credentials into snippets.
  const d=template(protocol,draft);if(!d.url)throw Error('Enter the endpoint URL first');
  const headers=d.settings!==undefined?protocolPreviewHeaders(d):JSON.parse(d.headers||'{}');if(d.token)headers.Authorization=`Bearer ${d.token}`;if(d.settings!==undefined){const {auth}=protocolSettings(d);if(auth.authType==='bearer'&&auth.bearerToken)headers.Authorization=`Bearer ${auth.bearerToken}`;if(auth.authType==='basic')headers.Authorization='Basic {{base64_credentials}}';if(auth.authType==='apiKey'&&auth.apiKeyName&&auth.apiKeyValue){if(auth.apiKeyIn==='header')headers[auth.apiKeyName]=auth.apiKeyValue;else{if(protocol==='grpc')throw Error('gRPC-Web query API key code generation is not available');d.url+=`${d.url.includes('?')?'&':'?'}${encodeURIComponent(auth.apiKeyName)}=${auth.apiKeyValue}`;}}}
  const body=protocol==='graphql'?{query:d.query,variables:JSON.parse(d.variables),...(d.operation?{operationName:d.operation}:{})}:null;
  const comment='// Replace {{variables}} before use. Review payloads for secrets.\n';
  if(protocol==='graphql'&&d.mode==='http'){
    for(const key of Object.keys(headers))if(key.toLowerCase()==='content-type')delete headers[key];
    const request={method:'POST',url:d.url,headers,body:JSON.stringify(body),bodyMode:'raw'};
    if(language==='csharp')return generateCode(request,language).replace('Encoding.UTF8);','Encoding.UTF8, \"application/json\");');
    return generateCode({...request,headers:{...headers,'Content-Type':'application/json'}},language);
  }
  if(protocol==='sse'){
    if(language==='curl')return generateCode({method:'GET',url:d.url,headers:{...headers,Accept:'text/event-stream'}},'curl').replace('curl --request','curl --no-buffer --request');
    return comment+`const response = await fetch(${json(d.url)}, {headers: ${json({...headers,Accept:'text/event-stream'})}, credentials: 'omit', redirect: 'error'});\nif (!response.ok || !response.body) throw new Error('SSE connection failed');\nconst reader = response.body.pipeThrough(new TextDecoderStream()).getReader();\ntry {\n  while (true) {\n    const {done, value} = await reader.read();\n    if (done) break;\n    console.log(value); // raw SSE chunks\n  }\n} finally { await reader.cancel(); reader.releaseLock(); }`;
  }
  if(protocol==='websocket')return comment+`const socket = new WebSocket(${json(d.url)});\nsocket.onopen = () => socket.send(${json(d.message)});\nsocket.onmessage = event => console.log(event.data);\nsocket.onerror = event => console.error(event);\n// Call socket.close() when finished.`;
  if(protocol==='graphql')return comment+`const socket = new WebSocket(${json(d.url)}, 'graphql-transport-ws');\nsocket.onopen = () => socket.send(JSON.stringify({type: 'connection_init', payload: ${json(headers)}}));\nsocket.onmessage = event => {\n  const message = JSON.parse(event.data);\n  if (message.type === 'connection_ack') socket.send(JSON.stringify({id: '1', type: 'subscribe', payload: ${json(body)}}));\n  else if (message.type === 'ping') socket.send(JSON.stringify({type: 'pong', payload: message.payload}));\n  else if (message.type === 'next') console.log(message.payload);\n  else if (message.type === 'error' || message.type === 'complete') socket.close();\n};\n// Call socket.close() when finished.`;
  if(!/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\/[A-Za-z_]\w*$/.test(d.method))throw Error('Enter package.Service/Method');
  if(!/^[\da-f\s]*$/i.test(d.protobuf))throw Error('Use literal encoded Protobuf hex to generate the binary frame');
  const frame=[...grpcFrame(d.protobuf)];
  return comment+`// gRPC-Web unary only; response contains raw message and trailer frames.\nconst response = await fetch(${json(d.url.replace(/\/$/,'')+'/'+d.method)}, {\n  method: 'POST',\n  headers: ${json({...headers,'Content-Type':'application/grpc-web+proto',Accept:'application/grpc-web+proto','X-Grpc-Web':'1'})},\n  body: new Uint8Array(${JSON.stringify(frame)}),\n  credentials: 'omit', redirect: 'error'\n});\nconsole.log(new Uint8Array(await response.arrayBuffer()));\n// Inspect grpc-status in the trailer frame before treating the call as successful.`;
}
