import {decodeLibrary,validateLibrary} from './library.js';
export function protocolLibraryPath(workspaceId,protocol){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId||'')||!['graphql','websocket','grpc','sse'].includes(protocol))throw Error('Select an authorized Cloud workspace');
  return `/api/workspaces/${workspaceId}/protocol-libraries/${protocol}`;
}
function decode(protocol,result){
  if(!Number.isSafeInteger(result?.revision)||result.revision<0||result.revision>2147483647)throw Error('Invalid Cloud protocol revision');
  return {revision:result.revision,doc:decodeLibrary(protocol,result.document)};
}
export async function readCloudProtocol(api,token,workspaceId,protocol,signal){
  return decode(protocol,await api(protocolLibraryPath(workspaceId,protocol),'GET',undefined,token,{signal}));
}
export async function writeCloudProtocol(api,token,workspaceId,protocol,revision,next){
  if(!Number.isSafeInteger(revision)||revision<0||revision>=2147483647)throw Error('Reload Cloud collections before saving');
  const document=JSON.stringify(validateLibrary(protocol,{...next,version:Math.max(5,next.version)}));
  const saved=decode(protocol,await api(protocolLibraryPath(workspaceId,protocol),'PUT',{revision,document},token));
  if(saved.revision!==revision+1)throw Error('Unexpected Cloud revision. Reload collections before saving.');
  return saved;
}

export async function listCloudProtocolRevisions(api,token,workspaceId,protocol,signal){
  const entries=await api(`${protocolLibraryPath(workspaceId,protocol)}/revisions`,'GET',undefined,token,{signal});
  if(!Array.isArray(entries)||entries.length>21||entries.some(e=>!Number.isSafeInteger(e?.revision)||e.revision<=0||e.revision>2147483647||typeof e.current!=='boolean')||new Set(entries.map(e=>e.revision)).size!==entries.length||entries.filter(e=>e.current).length!==(entries.length?1:0))throw Error('Invalid Cloud revision history');
  return entries.slice().sort((a,b)=>b.revision-a.revision);
}
export async function readCloudProtocolRevision(api,token,workspaceId,protocol,revision,signal){
  if(!Number.isSafeInteger(revision)||revision<=0||revision>2147483647)throw Error('Invalid Cloud revision');
  const saved=decode(protocol,await api(`${protocolLibraryPath(workspaceId,protocol)}/revisions/${revision}`,'GET',undefined,token,{signal}));
  if(saved.revision!==revision)throw Error('Unexpected Cloud revision');
  return saved;
}
