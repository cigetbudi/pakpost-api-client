import {scriptHttpCommand,scriptRequestOrigin,scriptHttpResponse} from './scriptHttpTransport.js';
import {completeEffectiveHeaders} from './transportHeaderMetadata.js';
import {captureRuntimeVariablePreview} from './runtimeVariablePreview.js';
import {dynamicVariableScope,dynamicScriptValues} from './dynamicVariables.js';
import {createRequestTimeline} from './requestTimeline.js';
import {captureRequestExample} from './requestExampleSnapshot.js';
import {applyScriptRequest} from './applyScriptRequest.js';
import {effectiveHeaders} from './effectiveHeaders.js';
import { runSandbox } from './runScript.js';
import {runCollectionPhase} from '../../collections/services/collectionScripts.js';
import { postmanRequestSnapshot } from './postmanCompat.js';
import { languageFromMime, syntaxProblem } from './requestTools.js';
import { stripJsonComments } from './jsonComments.js';
import { scriptConsoleLevel } from '../../console/services/pakpostConsoleStore.js';
import { resolvedScriptVariables } from '../../collections/services/collectionVariableSession.js';

/**
 * Execute one HTTP request and its Postman-style scripts without React state.
 * The caller owns scope isolation, persistence policy, HTTP transport and UI.
 * A failed pre-script aborts Send; a failed post-script keeps the HTTP response.
 */
export async function executeWorkbenchRequest({
  request, environmentValues, collectionValues, loadCollectionValues, loadCollectionSettings,
  saveCollectionValues, saveEnvironmentValues, buildOutgoing, dispatch, isCurrent = () => true,
  prepareTransport=()=>null, sanitizeTransportResponse=response=>response,
  trace = () => {}, sandbox = runSandbox, onRuntimePreview, globalValues={},saveGlobalValues=()=>{}, authorizeScriptHttp=()=>false,
}) {
  const { method, url, rows, body, format, preScript, postScript, formFields, binaryFile } = request;
  const logs = [], tests = [];
  const timeline=createRequestTimeline(request.interceptorMode);
  const dynamicScope=dynamicVariableScope();
  let variables = { ...environmentValues };
  let globalVars={...globalValues};
  let allowedOrigin=null;
  const scriptOptions=()=>({globalVariables:globalVars,dynamicValues:dynamicScriptValues(dynamicScope),...(allowedOrigin?{sendRequest:async config=>{
    if(!isCurrent())throw Error('Request cancelled');
    const command=scriptHttpCommand(config,allowedOrigin);
    const response=await dispatch(command,prepareTransport(command));
    if(!isCurrent())throw Error('Request cancelled');return scriptHttpResponse(response);
  }}:{})});
  let collectionVars = { ...collectionValues };
  let collectionPre = "", collectionPost = "";
  const fail = (error, diagnostic) => {
    const fault = new Error(error);
    fault.scriptDiagnostic = diagnostic || null;
    fault.executionLogs = logs;
    fault.executionTests = tests;
    return fault;
  };
  try {
    if (loadCollectionSettings) {
      const settings=await loadCollectionSettings();
      collectionVars=settings.values;
      collectionPre=settings.preScript||""; collectionPost=settings.postScript||"";
    } else if (loadCollectionValues) {
      try { collectionVars = await loadCollectionValues(collectionVars); }
      catch { trace('warn', 'collection', 'Saved Collection Variables unavailable; continuing with session values'); }
    }
    if (!isCurrent()) throw new Error('Request cancelled: account changed');
    timeline.mark('collection');
    if(/\bsendRequest\b/.test([collectionPre,collectionPost,preScript,postScript].join('\n'))){
      const origin=scriptRequestOrigin(url,dynamicVariableScope({...globalVars,...collectionVars,...variables},dynamicScope));
      if(origin&&authorizeScriptHttp(origin))allowedOrigin=origin;
    }
    const pre = await runCollectionPhase(sandbox,collectionPre,preScript, 'pre', variables, postmanRequestSnapshot({
      method, url,
      headers: Object.fromEntries(rows.filter(x => x.key?.trim() && x.enabled !== false).map(x => [x.key.trim(), x.value])),
      body: languageFromMime(format) === 'json' ? stripJsonComments(body) : body, format,
    }, dynamicVariableScope(resolvedScriptVariables({...globalVars,...collectionVars}, variables),dynamicScope)), null, {}, collectionVars, {}, {requestName:request.requestName,requestId:request.requestId}, {}, scriptOptions());
    timeline.mark('pre');
    if (pre.error) {
      pre.logs?.forEach(line => trace(scriptConsoleLevel(line), 'pre-script', line));
      logs.push(...(pre.logs || []).map(line => 'PRE: ' + line));
      trace('error', 'pre-script', pre.error, { line: pre.diagnostic?.line, column: pre.diagnostic?.column });
      throw fail(`Pre-request script: ${pre.error}`, pre.diagnostic);
    }
    if (!isCurrent()) throw new Error('Request cancelled: account changed');
    let runtimePreview;
    if(onRuntimePreview){try{runtimePreview=captureRuntimeVariablePreview(pre,{preScript,collectionPreScript:collectionPre,environmentValues:variables,collectionValues:collectionVars});}catch{/* Preview must not affect Send. */}}
    trace('info', 'pre-script', 'Pre-request script completed');
    pre.logs.forEach(line => trace(scriptConsoleLevel(line), 'pre-script', line));
    collectionVars = pre.collectionVariables || collectionVars;
    globalVars=pre.globalVariables||globalVars;
    saveGlobalValues(globalVars);
    saveCollectionValues(collectionVars);
    variables = dynamicVariableScope(pre.variables,dynamicScope);
    logs.push(...pre.logs.map(line => 'PRE: ' + line));
    tests.push(...pre.tests);
    await saveEnvironmentValues(pre.environmentVariables || variables);
    if(pre.skipRequest)throw fail('Request skipped by pre-request script');
    const command = applyScriptRequest(buildOutgoing(variables,pre),pre,variables);
    if (command.bodyMode === 'multipart' && formFields.some(x => x.fileName && !x.fileBase64))
      throw new Error('Reattach saved multipart file before sending.');
    if (command.bodyMode === 'binary' && !binaryFile.base64)
      throw new Error('Choose a binary file before sending.');
    if (command.bodyMode === 'raw') {
      const problem = syntaxProblem(command.body, languageFromMime(format));
      if (problem) throw new Error('Request body is invalid: ' + problem.message);
    }
    if (!isCurrent()) throw new Error('Request cancelled: account changed');
    const transportTicket=prepareTransport(command);
    trace('info', 'network', 'HTTP request dispatched', { method: command.method || method, transport: request.interceptorMode });
    const sentHeaders=effectiveHeaders(command,rows,pre.requestHeaderOverrides,request.auth,variables);
    timeline.mark('prepare');
    const requestSnapshot=captureRequestExample(command,request.auth,variables);
    const response = await dispatch(command,transportTicket);
    timeline.mark('transport');
    trace(response.statusCode >= 400 ? 'warn' : 'info', 'network', 'HTTP response received',
      { status: response.statusCode, elapsedMs: response.elapsedMs });
    let scriptError = '', scriptDiagnostic = null;
    try {
      if (!isCurrent()) throw new Error('Request cancelled: account changed');
      const post = await runCollectionPhase(sandbox,collectionPost,postScript, 'post', pre.environmentVariables || environmentValues,
        command, response, pre.localVariables || {}, collectionVars, {}, {requestName:request.requestName,requestId:request.requestId}, pre.legacyHelpers || {}, scriptOptions());
      logs.push(...post.logs.map(line => 'POST: ' + line));
      tests.push(...post.tests);
      post.logs.forEach(line => trace(scriptConsoleLevel(line), 'post-script', line));
      post.tests.forEach(test => trace(test.passed === false ? 'error' : 'info', 'test',
        test.name || 'Assertion completed', { passed: test.passed }));
      if (post.error) {
        scriptError = post.error;
        scriptDiagnostic = post.diagnostic || null;
        logs.push('SCRIPT ERROR: ' + post.error);
        trace('error', 'post-script', post.error, { line: post.diagnostic?.line, column: post.diagnostic?.column });
      } else {
        if (isCurrent()) saveCollectionValues(post.collectionVariables || collectionVars);
        if (isCurrent()) saveGlobalValues(post.globalVariables||globalVars);
        if (isCurrent()) await saveEnvironmentValues(post.environmentVariables || post.variables);
      }
    } catch (scriptFailure) {
      scriptError = scriptFailure?.message || String(scriptFailure);
      scriptDiagnostic = scriptFailure?.scriptDiagnostic || null;
      logs.push('SCRIPT ERROR: ' + scriptError);
      trace('error', 'post-script', scriptError, { line: scriptDiagnostic?.line, column: scriptDiagnostic?.column });
    }
    timeline.mark('post');
    const effective=completeEffectiveHeaders(sentHeaders,command,response,request.interceptorMode);
    timeline.mark('finalize');
    if(isCurrent()&&runtimePreview){try{onRuntimePreview?.(runtimePreview,collectionPre);}catch{/* UI-only preview. */}}
    return { response:{...sanitizeTransportResponse(response),requestTimeline:timeline.finish(response.elapsedMs),requestSnapshot}, command, logs, tests, scriptError, scriptDiagnostic, effectiveHeaders:effective };
  } catch (error) {
    // Tauri Result<_, String> rejects with a primitive string. DOM/host errors
    // can also be immutable. Never mutate an exception owned by another layer.
    const message = typeof error === 'string' ? error : error?.message;
    const fault = new Error(typeof message === 'string' && message.trim()
      ? message : 'Request failed without an error message.', {cause: error});
    if (typeof error?.name === 'string') fault.name = error.name;
    fault.executionLogs = Array.isArray(error?.executionLogs) ? error.executionLogs : logs;
    fault.executionTests = Array.isArray(error?.executionTests) ? error.executionTests : tests;
    fault.scriptDiagnostic = error?.scriptDiagnostic ?? null;
    for (const key of ['status', 'code', 'requestId', 'retryAfter']) {
      if (error?.[key] !== undefined) fault[key] = error[key];
    }
    throw fault;
  }
}
