import {captureRequestExample} from '../requests/services/requestExampleSnapshot.js';
// Only store explicitly reviewed GraphQL HTTP payloads. URL queries and all
// resolved header values are omitted; no stream or binary bytes are retained.
export function protocolSnapshot(command,auth,vars){
 if(!command||command.method!=='POST'||command.bodyMode!=='raw')return undefined;
 const snapshot=captureRequestExample(command,auth,vars);if(!snapshot||snapshot.truncated)return undefined;
 const url=new URL(snapshot.url);url.search='';url.hash='';
 return {url:url.href,body:snapshot.body,headerNames:Object.keys(snapshot.headers).slice(0,64)};
}
export function validateProtocolSnapshot(snapshot){
 if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||Object.keys(snapshot).length!==3||typeof snapshot.url!=='string'||snapshot.url.length>8192||typeof snapshot.body!=='string'||snapshot.body.length>64000||!Array.isArray(snapshot.headerNames)||snapshot.headerNames.length>64||snapshot.headerNames.some(k=>typeof k!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,200}$/.test(k)))throw Error('Invalid example request snapshot');
 const url=new URL(snapshot.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Invalid example request URL');
 return {url:url.href,body:snapshot.body,headerNames:[...snapshot.headerNames]};
}
