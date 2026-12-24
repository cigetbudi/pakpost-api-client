import {AUTH_DEFAULTS,applyAuthorization} from '../requests/services/authorization.js';
import {renderTemplate,makeCommand,endpoint} from '../advanced-workbench/engine.js';
import {uniqueHeaders} from '../requests/services/generatedHeaders.js';
const ref=/^\{\{\s*[\w.-]+\s*\}\}$/;
const headerRef=/^(?:(?:Bearer|Basic|Token)\s+)?\{\{\s*[\w.-]+\s*\}\}$/i;
const name=/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const prohibited=/^(?:host|cookie|set-cookie|content-length|connection|transfer-encoding|origin|referer|proxy-.*|sec-.*)$/i;
const bounded=(v,n)=>{if(typeof v!=='string'||v.length>n)throw Error('Invalid protocol request settings');return v;};
const keys=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
export const MAX_PROTOCOL_SCRIPT=32768;
export function protocolSettings(draft){
  if(draft.settings!==undefined)return JSON.parse(draft.settings);
  const rows=Object.entries(JSON.parse(draft.headers||'{}')).map(([key,value])=>({key,value,enabled:true,description:''}));
  return {rows,auth:{...AUTH_DEFAULTS,authType:draft.token?'bearer':'none',bearerToken:draft.token||''},preScript:'',postScript:''};
}
export function safeProtocolSettings(protocol,draft){
  const s=protocolSettings(draft);
  if(!keys(s,['rows','auth','preScript','postScript'])||!Array.isArray(s.rows)||s.rows.length>64||!keys(s.auth,Object.keys(AUTH_DEFAULTS)))throw Error('Invalid protocol request settings');
  const rows=s.rows.map(r=>{if(!keys(r,['key','value','enabled','description'])||typeof r.enabled!=='boolean')throw Error('Invalid header row');const key=bounded(r.key,200).trim(),value=bounded(r.value,8192);if(key&&(!name.test(key)||prohibited.test(key)))throw Error('Invalid or disallowed header name');return {key,value:headerRef.test(value)?value:'',enabled:r.enabled,description:bounded(r.description,512)};});
  const auth={...AUTH_DEFAULTS};if(!['none','bearer','basic','apiKey'].includes(s.auth.authType)||!['header','query'].includes(s.auth.apiKeyIn))throw Error('Invalid authorization type');
  auth.authType=s.auth.authType;auth.apiKeyIn=s.auth.apiKeyIn;auth.apiKeyName=bounded(s.auth.apiKeyName,120).trim();
  if(auth.apiKeyName&&!name.test(auth.apiKeyName))throw Error('Invalid API key name');
  for(const k of ['bearerToken','basicUsername','basicPassword','apiKeyValue']){const value=bounded(s.auth[k],8192);auth[k]=ref.test(value)?value:'';}
  if(protocol==='websocket'&&(rows.length||auth.authType!=='none'))throw Error('WebSocket handshake headers are not supported');
  if(protocol==='graphql'&&draft.mode==='subscription'&&auth.authType==='apiKey'&&auth.apiKeyIn==='query')throw Error('Subscription authorization uses connection-init payload, not query parameters');
  return JSON.stringify({rows,auth,preScript:bounded(s.preScript,MAX_PROTOCOL_SCRIPT),postScript:bounded(s.postScript,MAX_PROTOCOL_SCRIPT)});
}
export function protocolAuthCommand(draft,vars,url,{headers=true,query=true}={}){
  const s=protocolSettings(draft);
  if(!headers)return {url,headers:{}};
  const rows=s.rows.filter(r=>r.enabled!==false&&r.key?.trim());
  // Match REST's last enabled header wins, then validate the resulting transport map.
  const raw=uniqueHeaders(rows.map(r=>[renderTemplate(r.key.trim(),vars),renderTemplate(r.value,vars)]));
  const auth={...s.auth};
  const authFields={none:[],bearer:['bearerToken'],basic:['basicUsername','basicPassword'],apiKey:['apiKeyName','apiKeyValue']}[auth.authType];if(!authFields)throw Error('Invalid authorization type');for(const key of authFields)auth[key]=renderTemplate(auth[key]||'',vars);
  if(!query&&auth.authType==='apiKey'&&auth.apiKeyIn==='query')throw Error('Query authorization is not supported for this connection');
  const cmd=applyAuthorization({url,headers:raw},auth,{});
  // Reuse restricted-header / size / duplicate validation. The URL has already been resolved.
  return {...cmd,headers:makeCommand({method:'GET',url:'https://example.invalid',headers:cmd.headers},{}).headers};
}
export function protocolPreviewHeaders(draft){
  const s=protocolSettings(draft);return uniqueHeaders(s.rows.filter(r=>r.enabled!==false&&r.key&&headerRef.test(r.value)).map(r=>[r.key,r.value]));
}
