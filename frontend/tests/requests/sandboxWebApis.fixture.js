import {sandboxSchemaGuest} from '../../src/features/requests/services/sandboxSchemaGuest.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {portableScriptGuest} from '../../src/features/requests/services/portableScriptGuest.js';
import {SANDBOX_LIMITS} from '../../src/features/requests/services/sandboxLimits.js';
import {postmanRequestSnapshot} from '../../src/features/requests/services/postmanCompat.js';

const worker=readFileSync(new URL('../../src/features/requests/services/sandbox.worker.js',import.meta.url),'utf8');
const prefix=worker.split('const prefix=String.raw`')[1].split('`;')[0];
const suffix=worker.split('const suffix=String.raw`')[1].split('`;')[0];
export const buildScript=(code,input={})=>{
  const data={phase:'pre',variables:{token:'synthetic-token',secret_key:'synthetic-secret-🔑',amount:'123',baseUrl:'https://example.test'},collectionVariables:{},localVariables:{},request:postmanRequestSnapshot({method:'POST',url:'{{baseUrl}}/api/withdrawal?debug=1',body:'{"amount":{{amount}},"note":"café"}',format:'application/json',headers:{}}),...input};
  const p=prefix.replace('${JSON.stringify(initial)}',()=>JSON.stringify(JSON.stringify(data))).replace('${portableScriptGuest}',()=>portableScriptGuest).replace('${sandboxSchemaGuest}',()=>sandboxSchemaGuest).replaceAll('${SANDBOX_LIMITS.records}',String(SANDBOX_LIMITS.records)).replaceAll('${SANDBOX_LIMITS.line}',String(SANDBOX_LIMITS.line));
  return {source:p+code+suffix,sourceStartLine:p.split('\n').length};
};
export const signingScript=String.raw`
function getRequiredVariable(name){const value=pm.variables.get(name);if(value===undefined||value===null||String(value).trim()==='')throw new Error('Missing '+name);return String(value);}
function getRequestBody(method){if(method==='GET'||method==='HEAD'||!pm.request.body||pm.request.body.mode!=='raw')return '';return pm.variables.replaceIn(pm.request.body.raw||'');}
function arrayBufferToBase64(buffer){const bytes=new Uint8Array(buffer);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary);}
const httpMethod=pm.request.method.toUpperCase();
const requestUrlString=pm.variables.replaceIn(pm.request.url.toString());
const requestPath=new URL(requestUrlString).pathname;
const token=getRequiredVariable('token');
const secretKey=getRequiredVariable('secret_key');
const requestBody=getRequestBody(httpMethod);
const timestamp=new Date().toISOString();
const signaturePayload='path='+requestPath+'&verb='+httpMethod+'&token=Bearer '+token+'&timestamp='+timestamp+'&body='+requestBody;
const encoder=new TextEncoder();
const cryptoKey=await crypto.subtle.importKey('raw',encoder.encode(secretKey),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const signatureBuffer=await crypto.subtle.sign('HMAC',cryptoKey,encoder.encode(signaturePayload));
const signature=arrayBufferToBase64(signatureBuffer);
pm.environment.set('timestamp',timestamp);
pm.environment.set('signature_payload',signaturePayload);
pm.environment.set('signature',signature);
pm.request.headers.upsert({key:'Authorization',value:'Bearer '+token});
pm.request.headers.upsert({key:'timestamp',value:timestamp});
pm.request.headers.upsert({key:'signature',value:signature});
`;
export function checkSignature(result){
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));
  const {timestamp,signature,signature_payload:payload}=result.environmentVariables;
  assert.equal(payload,`path=/api/withdrawal&verb=POST&token=Bearer synthetic-token&timestamp=${timestamp}&body={"amount":123,"note":"café"}`);
  assert.equal(signature,createHmac('sha256','synthetic-secret-🔑').update(payload).digest('base64'));
  assert.equal(result.requestHeaderOverrides.signature,signature);
  assert.equal(result.requestHeaderOverrides.Authorization,'Bearer synthetic-token');
}

// Original legacy HMAC script, with synthetic variables supplied by the fixture.
export const legacySigningScript=String.raw`
function getPath(url) {
    var pathRegex = /.+?\:\/\/.+?(\/.+?)(?:#|\?|$)/;
    var result = url.match(pathRegex);
    return result && result.length > 1 ? result[1] : '';
}
function getQueryString(url) {
    var arrSplit = url.split('?');
    return arrSplit.length > 1 ? url.substring(url.indexOf('?')+1) : '';
}
function getAuthHeader(httpMethod, requestUrl, requestBody) {
    var requestPath = getPath(requestUrl);
    var queryString = getQueryString(requestUrl);
    if (httpMethod == 'GET' || !requestBody) {
        requestBody = '';
    } else {
        requestBody = requestBody;
    }
    var timestamp = new Date().toISOString();
    postman.setEnvironmentVariable('timestamp', timestamp);
    payload = 'path=' + requestPath + '&verb=' + httpMethod + '&token=Bearer ' + pm.environment.get('token') +
              '&timestamp=' + timestamp + '&body=' + requestBody;
    postman.setEnvironmentVariable('signature_payload', payload);
    var hmacSignature = CryptoJS.enc.Base64.stringify(CryptoJS.HmacSHA256(payload, pm.environment.get('secret_key')));
    return hmacSignature;
}
postman.setEnvironmentVariable('signature', getAuthHeader(request['method'], request['url'], request['data']));
`;
export function checkLegacySignature(result,method='POST',body='{"amount":123,"note":"café"}'){
  assert.equal(result.scriptFault,null,JSON.stringify(result.scriptFault));
  const {timestamp,signature,signature_payload:payload}=result.environmentVariables;
  assert.equal(payload,`path=/api/withdrawal&verb=${method}&token=Bearer synthetic-token&timestamp=${timestamp}&body=${body}`);
  assert.equal(signature,createHmac('sha256','synthetic-secret-🔑').update(payload).digest('base64'));
}
