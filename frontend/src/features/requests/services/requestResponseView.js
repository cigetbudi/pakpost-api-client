import {formatJsonLossless} from './jsonFormatting.js';

export const LARGE_RESPONSE_PREVIEW=128*1024;
export const MAX_PRETTY_RESPONSE=4*1024*1024;
export const MAX_PREVIEW_INPUT=2*1024*1024;

// Preserve original numeric tokens, duplicate keys and escape sequences. A
// deeply nested payload cannot expand into an unbounded pretty document.
export function formatResponsePreview(body){
  if(typeof body!=='string'||body.length>MAX_PREVIEW_INPUT)return body;
  try{return formatJsonLossless(body,{maxOutput:MAX_PRETTY_RESPONSE});}catch{return body;}
}
export function needsDeferredPreview(result,resTab,responsePretty,prettyResponse){
  return !!(result&&!result.error&&resTab==='body'&&responsePretty&&!prettyResponse&&!result.isBinary&&
    typeof result.body==='string'&&result.body.length>=LARGE_RESPONSE_PREVIEW&&result.body.length<=MAX_PREVIEW_INPUT);
}
/** Derive response text without retaining private payloads outside the Workbench. */
export function requestResponseView(result,resTab,responsePretty,prettyResponse){
  const responseType = result && !result.error
    ? (result.headers?.['Content-Type'] || result.headers?.['content-type'] || 'text/plain')
    : 'text/plain';
  let responseText='';
  if(result&&!result.error){
    if(resTab==='headers')responseText=JSON.stringify(result.headers||{},null,2);
    else if(resTab==='body')responseText=responsePretty&&!result.isBinary?(prettyResponse||formatResponsePreview(result.body||'')):(result.body||'');
  }
  return {responseType,responseText};
}
