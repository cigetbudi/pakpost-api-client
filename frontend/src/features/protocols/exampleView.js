// Saved GraphQL examples store only reviewed payload, URL and header names.
export function capturedProtocolRequest(snapshot){
 if(!snapshot)return null;
 let payload=null;try{const value=JSON.parse(snapshot.body);if(value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.query==='string')payload=value;}catch{}
 return {url:snapshot.url,payloadCaptured:!!payload,query:payload?.query??snapshot.body,variables:payload&&Object.hasOwn(payload,'variables')?JSON.stringify(payload.variables,null,2):'',operation:typeof payload?.operationName==='string'?payload.operationName:'',headers:snapshot.headerNames.map(key=>({key,value:'[Not captured]',source:'Snapshot',description:'Captured header name'}))};
}
export function restProtocolSnapshot(snapshot){
 if(!snapshot)return undefined;
 return {method:'POST',url:snapshot.url,bodyMode:'raw',body:snapshot.body,headers:Object.fromEntries(snapshot.headerNames.map(k=>[k,'[Not captured]'])),contentType:'application/json'};
}
