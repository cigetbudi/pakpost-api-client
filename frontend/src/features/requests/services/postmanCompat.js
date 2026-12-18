import { bodyFormat, resolveVars } from './requestTools.js';

/** Produce the Postman-style shape used by pre-request scripts. */
export function postmanRequestSnapshot({ method, url, headers, body, format, params=[], formFields=[] }, variables = {}) {
  let resolvedUrl = String(url || '');
  try { resolvedUrl = resolveVars(resolvedUrl, variables).value; } catch { /* Pre-script may define URL variables later. */ }
  let path = '';
  try {
    path = new URL(resolvedUrl).pathname;
  } catch {
    // Work with URLs such as {{baseUrl}}/api/v1/items before the variable exists.
    path = resolvedUrl.replace(/^\s*(?:\{\{[^{}]+\}\}|<<[^<>]+>>)/, '')
      .replace(/^[a-z]+:\/\/[^/]+/i, '')
      .split(/[?#]/, 1)[0];
  }
  const formatMode = bodyFormat(format).mode;
  return {
    method: String(method || 'GET').toUpperCase(),
    contentType:format,
    url: { raw: String(url || ''), path: path.split('/').filter(Boolean) },
    headers: { ...(headers || {}) },
    queryParams:params.filter(x=>x.key&&x.enabled!==false).map(x=>({key:String(x.key),value:String(x.value??'')})),
    body: formatMode === 'raw' ? { mode: 'raw', raw: String(body ?? '') } : ['multipart','urlencoded'].includes(formatMode)?{mode:formatMode,[formatMode==='multipart'?'formdata':'urlencoded']:formFields.filter(x=>x.key).map(x=>({key:String(x.key),value:x.fileName?'':String(x.value??''),type:x.fileName?'file':'text'}))}:null,
  };
}
