import { applyAuthorization } from './authorization.js';
import {dynamicVariableScope} from './dynamicVariables.js';
import { bodyFormat, buildCommand, languageFromMime, resolveRows, resolveVars } from './requestTools.js';
import { stripJsonComments } from './jsonComments.js';
import { isEnabled } from './requestMetadata.js';
import {uniqueHeaders,rawContentType,setHeader,headerName} from './generatedHeaders.js';

/** Shared transport command: used by Send, codegen and script preview. */
export function buildRequestCommand(request, vars) {
  vars=dynamicVariableScope(vars);
  const { method, url, rows, params, body, format, formFields, binaryFile, auth } = request;
  const preparedBody = languageFromMime(format) === 'json' ? stripJsonComments(body) : body;
  const command = buildCommand({ method, url, headers: rows, body: preparedBody,
    format, fields: formFields, fileBase64: binaryFile.base64, fileName: binaryFile.name }, vars);
  const parsed = new URL(command.url);
  resolveRows(params, vars).forEach(param => parsed.searchParams.append(param.key, param.value));
  command.url = parsed.toString();
  return applyAuthorization(command, auth, vars);
}

/** Codegen never includes literal bearer/basic/API credentials. */
export function maskRequestSecrets(request) {
  for (const key of Object.keys(request.headers || {})) {
    if (/(authorization|cookie|token|secret|api[-_]?key)/i.test(key))
      request.headers[key] = '{{REDACTED_SECRET}}';
  }
  return request;
}

export function buildRequestPreview(request) {
  const { method, url, rows, params, body, format, formFields, binaryFile, auth } = request;
  const fmt = bodyFormat(format);
  const query = params.filter(x => x.key.trim() && isEnabled(x))
    .map(x => `${encodeURIComponent(x.key)}=${encodeURIComponent(x.value || '')}`).join('&');
  const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
  const headers = uniqueHeaders(rows.filter(x => x.key.trim() && isEnabled(x)).map(x => [x.key.trim(), x.value]));
  const preparedBody=languageFromMime(format)==='json'?stripJsonComments(body):body;
  let contentType=fmt.mime==='none'?null:fmt.mime;
  if(fmt.mode==='raw'){
    const mime=rawContentType(headers,rows,{},format);
    contentType=mime.value;
    if(mime.source==='Configured'||(preparedBody&&mime.value))setHeader(headers,'Content-Type',mime.value);
  }
  if(['urlencoded','multipart'].includes(fmt.mode))for(const key of Object.keys(headers))if(headerName(key)==='content-type')delete headers[key];
  if (auth.authType === 'bearer' && auth.bearerToken.trim()) setHeader(headers,'Authorization','Bearer {{REDACTED_SECRET}}');
  if (auth.authType === 'basic'&&(auth.basicUsername||auth.basicPassword)) setHeader(headers,'Authorization','Basic {{REDACTED_SECRET}}');
  if (auth.authType === 'apiKey' && auth.apiKeyIn === 'header' && auth.apiKeyName.trim()&&auth.apiKeyValue)
    setHeader(headers,auth.apiKeyName.trim(),'{{REDACTED_SECRET}}');
  const queryAuth = auth.authType === 'apiKey' && auth.apiKeyIn === 'query' && auth.apiKeyName.trim()
    ? `${target}${target.includes('?') ? '&' : '?'}${encodeURIComponent(auth.apiKeyName.trim())}={{REDACTED_SECRET}}` : target;
  return {method, url: queryAuth, headers: maskRequestSecrets({headers}).headers,
    body: preparedBody,
    bodyMode: fmt.mode, contentType,
    formFields: formFields.map(x => ({ key: x.key, value: x.value, fileName: x.fileName, base64: x.fileBase64 })),
    fileName: binaryFile.name};
}

export function buildRedactedCodeRequest({ request, variableMap, allVariableMap }) {
  variableMap=dynamicVariableScope(variableMap);
  allVariableMap=dynamicVariableScope(allVariableMap||variableMap,variableMap);
  const command = buildRequestCommand(request, variableMap);
  maskRequestSecrets(command);
  const { auth } = request;
  if (auth.authType === 'apiKey' && auth.apiKeyIn !== 'query' && auth.apiKeyName.trim()) {
    const name=headerName(resolveVars(auth.apiKeyName.trim(),allVariableMap||variableMap,false).value);
    for(const key of Object.keys(command.headers))if(headerName(key)===name)command.headers[key]='{{REDACTED_SECRET}}';
  }
  if (auth.authType === 'apiKey' && auth.apiKeyIn === 'query' && auth.apiKeyName.trim()) {
    try {
      const target = new URL(command.url);
      target.searchParams.set(resolveVars(auth.apiKeyName.trim(), allVariableMap).value, '{{REDACTED_SECRET}}');
      command.url = target.toString();
    } catch { /* Invalid URLs are handled by the original request validator. */ }
  }
  return command;
}
