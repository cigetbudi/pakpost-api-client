import {completeEffectiveHeaders} from './transportHeaderMetadata.js';
import {dynamicVariableScope} from './dynamicVariables.js';
import {createRequestTimeline} from './requestTimeline.js';
import {captureRequestExample} from './requestExampleSnapshot.js';
import {setHeader} from './generatedHeaders.js';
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
  trace = () => {}, sandbox = runSandbox,
}) {
  const { method, url, rows, body, format, preScript, postScript, formFields, binaryFile } = request;
  const logs = [], tests = [];
  const timeline=createRequestTimeline(request.interceptorMode);
  const dynamicScope=dynamicVariableScope();
  let variables = { ...environmentValues };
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
    const pre = await runCollectionPhase(sandbox,collectionPre,preScript, 'pre', variables, postmanRequestSnapshot({
      method, url,
      headers: Object.fromEntries(rows.filter(x => x.key?.trim() && x.enabled !== false).map(x => [x.key.trim(), x.value])),
      body: languageFromMime(format) === 'json' ? stripJsonComments(body) : body, format,
    }, dynamicVariableScope(resolvedScriptVariables(collectionVars, variables),dynamicScope)), null, {}, collectionVars);
    timeline.mark('pre');
    if (pre.error) {
      pre.logs?.forEach(line => trace(scriptConsoleLevel(line), 'pre-script', line));
      logs.push(...(pre.logs || []).map(line => 'PRE: ' + line));
      trace('error', 'pre-script', pre.error, { line: pre.diagnostic?.line, column: pre.diagnostic?.column });
      throw fail(`Pre-request script: ${pre.error}`, pre.diagnostic);
    }
    if (!isCurrent()) throw new Error('Request cancelled: account changed');
    trace('info', 'pre-script', 'Pre-request script completed');
    pre.logs.forEach(line => trace(scriptConsoleLevel(line), 'pre-script', line));
    collectionVars = pre.collectionVariables || collectionVars;
    saveCollectionValues(collectionVars);
    variables = dynamicVariableScope(pre.variables,dynamicScope);
    logs.push(...pre.logs.map(line => 'PRE: ' + line));
    tests.push(...pre.tests);
    await saveEnvironmentValues(pre.environmentVariables || variables);
    const command = buildOutgoing(variables);
    for (const [name, value] of Object.entries(pre.requestHeaderOverrides || {})) {
      setHeader(command.headers,name,value);
    }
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
        command, response, pre.localVariables || {}, collectionVars, {}, {}, pre.legacyHelpers || {});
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
