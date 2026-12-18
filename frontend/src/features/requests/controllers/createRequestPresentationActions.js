// Request/response formatting and code preview.
import {beautifyTimer} from '../services/jsonFormatting.js';
import {MAX_PRETTY_RESPONSE} from '../services/requestResponseView.js';
export function createRequestPresentationActions({
  binaryFile, body, buildRedactedCodeRequest, buildRequestCommand,
  buildRequestPreview, currentAuth, formFields, format, formatSource,
  getMessage, hasJsonComments, languageFromMime, method, params, result,
  rows, setBody, setFormat, setNotice, setPrettyResponse,
  setResponsePretty, url, varsFromEnv, isResultCurrent=()=>true,
}) {
  const selectFormat=(v)=>{setFormat(v);};
  async function beautifyBody(){
    const timer=beautifyTimer('request');
    try{
      const lang=languageFromMime(format);
      if(lang==='json'&&hasJsonComments(body))throw Error('Remove JSON comments before Beautify (to avoid losing them).');
      const formatted=await formatSource(body,lang,{template:true}), done=performance.now();
      if(formatted!==body)setBody(formatted);
      setNotice('Body formatted');timer.finish(done);
    }
    catch(e){setNotice(`Cannot format: ${getMessage(e)}`)}
  }
  async function beautifyResult(){
    if(!result||result.error)return;
    const timer=beautifyTimer('response');
    try{
      const formatted=await formatSource(result.body||'',languageFromMime(result.headers?.['Content-Type']||result.headers?.['content-type']||''),{maxOutput:MAX_PRETTY_RESPONSE}), done=performance.now();
      if(!isResultCurrent())return;
      setPrettyResponse(formatted);setResponsePretty(true);timer.finish(done);
    }
    catch(e){if(isResultCurrent())setNotice(`Cannot format response: ${getMessage(e)}`)}
  }
  const commandRequest = () => ({method,url,rows,params,body,format,formFields,binaryFile,auth:currentAuth()});
  function buildOutgoing(vars=varsFromEnv(),script={}) {
    const draft=commandRequest();
    if(script.requestBodyOverride!==undefined)draft.body=script.requestBodyOverride;
    return buildRequestCommand(draft, vars);
  }
  function buildCodeRequest(allowSecrets=false){
    if (allowSecrets) return buildOutgoing(varsFromEnv(true));
    return buildRedactedCodeRequest({request:commandRequest(),variableMap:varsFromEnv(false),allVariableMap:varsFromEnv(false)});
  }
  function codePreviewRequest(){
    return buildRequestPreview(commandRequest());
  }
  return { selectFormat, beautifyBody, beautifyResult,
    commandRequest, buildOutgoing, buildCodeRequest, codePreviewRequest };
}
