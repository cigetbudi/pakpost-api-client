import {runSandbox} from '../../requests/services/runScript.js';
import {prepareSandboxWorker} from '../../requests/services/sandboxPreparation.js';
import {createScriptVault} from '../../requests/services/scriptVault.js';
import {createSavedScriptRequestExecutor} from '../../requests/services/scriptSavedRequest.js';
import {createScriptCookies} from '../../requests/services/scriptCookies.js';
import {scriptHttpCommand,scriptRequestOrigin,scriptHttpResponse} from '../../requests/services/scriptHttpTransport.js';
import {applyScriptRequest} from '../../requests/services/applyScriptRequest.js';
import {dynamicVariableScope,dynamicScriptValues} from '../../requests/services/dynamicVariables.js';
/** V8.2 Collection Runner: sequential, bounded, entirely browser-session state.
 * Transport and QuickJS script executor are injected so this remains testable.
 * No Cloud Collection or Environment write occurs during a run.
 */
import {buildCommand,resolveRows,languageFromMime,syntaxProblem,resolveVars} from '../../requests/services/requestTools.js';
import {stripJsonComments} from '../../requests/services/jsonComments.js';
import {applyAuthorization} from '../../requests/services/authorization.js';
import {postmanRequestSnapshot} from '../../requests/services/postmanCompat.js';
import {resolvedScriptVariables} from './collectionVariableSession.js';
import {runCollectionPhase} from './collectionScripts.js';
import {redactConsoleMessage} from '../../console/services/pakpostConsoleStore.js';

export const RUNNER_MAX_STEPS=100;
export const RUNNER_MAX_ITERATIONS=10;
export const RUNNER_MAX_DELAY_MS=5000;
const MAX_VISIBLE_LOGS=12;
const safeText=value=>redactConsoleMessage(String(value??'')).slice(0,360);

export function validateRunnerConfig({requests,selectedIds,iterations=1,delayMs=0}) {
  if(!Array.isArray(requests)||requests.length>500)throw Error('Runner supports up to 500 saved requests per collection.');
  const selected=new Set(selectedIds||[]);
  const steps=requests.filter(r=>selected.has(r.id));
  if(selected.size&&steps.length!==selected.size)throw Error('Selected endpoints are no longer available. Reload the Collection.');
  if(!steps.length)throw Error('Select at least one saved endpoint.');
  if(!Number.isInteger(iterations)||iterations<1||iterations>RUNNER_MAX_ITERATIONS)
    throw Error(`Iterations must be between 1 and ${RUNNER_MAX_ITERATIONS}.`);
  if(!Number.isInteger(delayMs)||delayMs<0||delayMs>RUNNER_MAX_DELAY_MS)
    throw Error(`Delay must be 0–${RUNNER_MAX_DELAY_MS} ms.`);
  if(steps.length*iterations>RUNNER_MAX_STEPS)
    throw Error(`Maximum ${RUNNER_MAX_STEPS} requests per run. Reduce iterations or endpoints.`);
  return steps;
}

function prepareRequest(draft,variables){
  const method=String(draft.method||'GET').toUpperCase();
  const format=draft.format||'application/json';
  const body=languageFromMime(format)==='json'?stripJsonComments(draft.body||''):draft.body||'';
  const command=buildCommand({method,url:draft.url||'',headers:draft.rows||[],body,format,
    fields:draft.formFields||[],fileBase64:draft.binaryFile?.base64||'',fileName:draft.binaryFile?.name||''},variables);
  const url=new URL(command.url);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)
    throw Error('Only HTTP(S) URLs without embedded credentials are supported.');
  for(const row of resolveRows(draft.params||[],variables))url.searchParams.append(row.key,row.value);
  command.url=url.toString();
  if(command.bodyMode==='multipart'&&(draft.formFields||[]).some(f=>f.fileName&&!f.fileBase64))
    throw Error('Attach multipart files in the request editor before running. Saved file bytes are not available.');
  if(command.bodyMode==='binary'&&!draft.binaryFile?.base64)
    throw Error('Saved binary file bytes are not available in Collection Runner.');
  if(command.bodyMode==='raw'){
    const problem=syntaxProblem(command.body,languageFromMime(format));
    if(problem)throw Error('Invalid request body: '+problem.message);
  }
  return applyAuthorization(command,draft,variables);
}

function sleep(ms,signal){
  if(!ms)return Promise.resolve();
  return new Promise(resolve=>{
    if(signal?.aborted)return resolve();
    let timer;
    const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve()};
    timer=setTimeout(done,ms);
    signal?.addEventListener('abort',done,{once:true});
  });
}

/**
 * @param {object} options
 * @param {Function} options.script - QuickJS runner, same signature as runSandbox
 * @param {Function} options.send - transport callback (secure proxy/browser/extension)
 * @param {Function} options.onProgress - receives sanitized progress, never raw HTTP data
 */
export async function executeCollectionRun({requests,selectedIds,iterations=1,delayMs=0,stopOnFailure=true,
  environmentVariables={},collectionVariables={},globalVariables={},collectionPreScript='',collectionPostScript='',iterationData=[],script,send,signal,allowScriptHttp=false,allowSavedScriptRequests=false,vaultAccess,allowScriptVault=false,cookieAccess,allowScriptCookies=false,onProgress=()=>{},onStep=()=>{}}){
  const steps=validateRunnerConfig({requests,selectedIds,iterations,delayMs});
  if(typeof script!=='function'||typeof send!=='function')throw Error('Runner execution adapters are missing.');
  if(!Array.isArray(iterationData)||(iterationData.length&&iterationData.length!==iterations))throw Error('Iterations must match dataset row count.');
  let env={...environmentVariables};let collection={...collectionVariables};let local={};let globals={...globalVariables};
  const runId=globalThis.crypto?.randomUUID?.()||`run-${Date.now()}`;
  const summary={runId,status:'running',total:steps.length*iterations,completed:0,passed:0,failed:0,skipped:0,
    assertionsPassed:0,assertionsFailed:0,rows:[]};
  const publish=()=>onProgress({...summary,rows:[...summary.rows]});
  publish();
  outer:for(let iteration=1;iteration<=iterations;iteration++){
    const data=iterationData[iteration-1]||{};
    const dataVars=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,String(v??'')]));
    for(let stepIndex=0;stepIndex<steps.length;){
      if(summary.completed>=RUNNER_MAX_STEPS){summary.status='failed';summary.limitReached=true;break outer;}
      const request=steps[stepIndex];let next,preparedPost;
      const advance=()=>{
        if(next===undefined){stepIndex++;return;}
        if(next===null){stepIndex=steps.length;return;}
        const exact=steps.findIndex(r=>r.id===next);
        const names=steps.map((r,i)=>({r,i})).filter(({r})=>(r.requestName||r.name)===next);
        if(exact<0&&names.length!==1)throw Error('Next request must identify one selected request');
        stepIndex=exact>=0?exact:names[0].i;
      };
      if(signal?.aborted){summary.status='stopped';break outer;}
      const started=Date.now();
      const row={id:`${iteration}:${request.id}:${summary.completed}`,name:String(request.requestName||request.name||'Request').slice(0,160),
        method:String(request.method||'GET').toUpperCase(),iteration,status:null,elapsedMs:null,passed:false,
        tests:[],logs:[],error:''};
      try{
        const dynamicScope=dynamicVariableScope();
        const info={iteration:iteration-1,iterationCount:iterations,requestId:request.id,requestName:row.name};
        const origin=allowScriptHttp?scriptRequestOrigin(request.url,dynamicVariableScope({...globals,...collection,...env,...dataVars,...local},dynamicScope)):null;
        const cookieVars=dynamicVariableScope({...globals,...collection,...env,...dataVars,...local},dynamicScope);
        const cookieOrigin=allowScriptCookies&&cookieAccess?scriptRequestOrigin(request.url,cookieVars):null;
        const cookieApi=cookieOrigin?createScriptCookies(cookieAccess,cookieOrigin,resolveVars(request.url,cookieVars).value):null;
        const rootOrigin=scriptRequestOrigin(request.url,cookieVars);
        const runRequest=allowSavedScriptRequests&&rootOrigin?createSavedScriptRequestExecutor({load:async id=>steps.find(r=>r.id===id),sandbox:script,send,approve:({origin})=>origin===rootOrigin,isCurrent:()=>!signal?.aborted,collectionPre:collectionPreScript,collectionPost:collectionPostScript,currentId:request.id}):undefined;
        const vaultOperation=vaultAccess&&allowScriptVault?createScriptVault(vaultAccess,()=>true,()=>!signal?.aborted):undefined;
        const options=(response,actualUrl,hasScript=true)=>({signal,runRequest,...(vaultOperation?{vaultOperation}:{}),...(cookieApi?{cookieSnapshot:cookieApi.snapshot(response,actualUrl),cookieOperation:(...args)=>{if(signal?.aborted)throw Error('Request cancelled');return cookieApi.call(...args);}}:{}),globalVariables:globals,dynamicValues:hasScript?dynamicScriptValues(dynamicScope):{},...(origin?{sendRequest:async (config,active=()=>true,operationSignal)=>{
          if(signal?.aborted||!active())throw Error('Request cancelled');
          const response=await send(scriptHttpCommand(config,origin),operationSignal);
          if(signal?.aborted||!active())throw Error('Script request cancelled or timed out');
          return scriptHttpResponse(response);
        }}:{})});
        const pre=await runCollectionPhase(script,collectionPreScript,request.preScript||'','pre',env,
          postmanRequestSnapshot({method:row.method,url:request.url,headers:Object.fromEntries((request.rows||[]).filter(r=>r.key&&r.enabled!==false).map(r=>[r.key,r.value])),body:request.body||'',format:request.format,params:request.params,formFields:request.formFields},dynamicVariableScope(resolvedScriptVariables({...globals,...collection},{...env,...dataVars},local),dynamicScope)),
          null,local,collection,data,info,{},options(undefined,undefined,Boolean(collectionPreScript?.trim()||request.preScript?.trim())));
        const logs=[...(pre.logs||[])];
        if(pre.error){row.logs=logs.slice(-MAX_VISIBLE_LOGS).map(safeText);throw Error('Pre-request: '+pre.error);}
        env={...pre.environmentVariables};collection={...pre.collectionVariables};local={...pre.localVariables};globals=pre.globalVariables||globals;
        next=pre.nextRequest;
        if(pre.skipRequest){row.skipped=true;row.logs=logs.slice(-MAX_VISIBLE_LOGS).map(safeText);next=undefined;}
        else {
        const variables=dynamicVariableScope(resolvedScriptVariables({...globals,...collection},{...env,...dataVars},local),dynamicScope);
        const command=applyScriptRequest(prepareRequest(pre.requestBodyOverride===undefined?request:{...request,body:pre.requestBodyOverride},variables),pre,variables);
        if(command.bodyMode==='raw'){const problem=syntaxProblem(command.body,languageFromMime(request.format||'application/json'));if(problem)throw Error('Invalid request body: '+problem.message);}
        if(signal?.aborted)throw Error('Request cancelled');
        if(script===runSandbox&&typeof Worker==='function'&&(collectionPostScript?.trim()||request.postScript?.trim()))preparedPost=prepareSandboxWorker(signal);
        const response=await send(command);
        row.status=response.statusCode;
        row.elapsedMs=Number.isFinite(response.elapsedMs)?response.elapsedMs:Date.now()-started;
        const post=await runCollectionPhase(script,collectionPostScript,request.postScript||'','post',env,command,response,local,collection,data,info,pre.legacyHelpers||{},{...options(response,command.url,Boolean(collectionPostScript?.trim()||request.postScript?.trim())),preparedWorker:preparedPost});
        logs.push(...(post.logs||[]));
        row.logs=logs.slice(-MAX_VISIBLE_LOGS).map(safeText);
        row.tests=[...(pre.tests||[]),...(post.tests||[])].slice(0,100).map(test=>({
          name:safeText(test.name),passed:test.passed!==false,...(test.error?{error:safeText(test.error)}:{})}));
        summary.assertionsPassed+=row.tests.filter(t=>t.passed).length;
        summary.assertionsFailed+=row.tests.filter(t=>!t.passed).length;
        if(post.error)throw Error('Post-response: '+post.error);
        env={...post.environmentVariables};collection={...post.collectionVariables};local={...post.localVariables};globals=post.globalVariables||globals;
        if(post.nextRequest!==undefined)next=post.nextRequest;
        // HTTP errors and failing pm.test() assertions fail a step. Successful
        // pm.test() blocks do not require an explicit assertion to run.
        // Like Postman, explicit passing pm.test assertions can validate an
        // intentionally expected 4xx response. Without assertions, 4xx/5xx fail.
        row.passed=row.tests.length?row.tests.every(t=>t.passed):response.statusCode<400;
        if(!row.passed)row.error=row.tests.some(t=>!t.passed)?'Assertion failed':`HTTP ${response.statusCode}`;
        }
        advance();
      }catch(error){
        row.error=safeText(error?.message||error);
        row.passed=false;row.skipped=false;stepIndex++;
      }finally{preparedPost?.dispose();}
      if(row.elapsedMs===null)row.elapsedMs=Date.now()-started;
      summary.completed++;
      if(row.skipped)summary.skipped++;else if(row.passed)summary.passed++;else summary.failed++;
      summary.total=Math.max(summary.total,summary.completed);
      summary.rows.push(row);
      onStep({...row,runId});publish();
      if(!row.skipped&&!row.passed&&stopOnFailure){summary.status='failed';break outer;}
      if(stepIndex<steps.length||iteration<iterations){await sleep(delayMs,signal);}
    }
  }
  if(summary.status==='running')summary.status=signal?.aborted?'stopped':summary.failed?'failed':'completed';
  if(summary.status==='completed')summary.total=summary.completed;
  publish();
  // Intentionally do NOT return mutated env/collection/local values; these may
  // contain secrets and are never persisted to Cloud, browser storage, or reports.
  return summary;
}
