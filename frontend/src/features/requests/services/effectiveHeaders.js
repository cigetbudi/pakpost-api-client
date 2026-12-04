import {isCredentialName} from './credentialPolicy.js';
import {resolveVars} from './requestVariableResolution.js';

/** Snapshot of headers handed to the transport, not a packet capture. No credential values. */
export function effectiveHeaders(command,configured=[],scriptOverrides={},auth={},variables={}){
  const keyOf=key=>String(key??'').trim().toLowerCase();
  const resolvedKey=key=>keyOf(resolveVars(key,variables,false).value);
  const manual=new Set(configured.filter(r=>r.enabled!==false&&r.key?.trim()).map(r=>resolvedKey(r.key)));
  const script=new Set(Object.keys(scriptOverrides).map(keyOf));
  const authKey=auth.authType==='bearer'&&auth.bearerToken||auth.authType==='basic'&&(auth.basicUsername||auth.basicPassword)
    ?'authorization':auth.authType==='apiKey'&&auth.apiKeyIn!=='query'&&auth.apiKeyValue?resolvedKey(auth.apiKeyName):'';
  const custom=auth.authType==='apiKey'?resolvedKey(auth.apiKeyName):'';
  return Object.entries(command.headers||{}).map(([key,value])=>{
    const name=keyOf(key);
    const sensitive=isCredentialName(name,custom)||/(?:token|secret|password|signature|credential|authorization|cookie|api[-_]?key)/i.test(name);
    return {key,value:sensitive&&String(value??'')?'••••••••':String(value??''),source:script.has(name)?'Script':name===authKey?'Authorization':manual.has(name)?'Configured':'Generated',masked:sensitive&&Boolean(value)};
  });
}
