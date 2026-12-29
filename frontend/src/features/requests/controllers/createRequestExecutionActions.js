import {rememberVisualization} from '../services/scriptVisualizer.js';
import {scriptGlobalSessionKey} from '../../collections/services/collectionVariableSession.js';
import {createSessionHistoryEntry,retainSessionHistory} from '../services/sessionHistory.js';
// Request workbench actions. Stateless factory: shared logic remains scoped to the mounted App.
// Dependencies are passed from the current render; no singleton store or persist middleware.
export function createRequestExecutionActions(dependencies) {
  const {
    activeEnvironment,
    activeSessionEnvironmentKey,
    activeTabRef,
    api,
    appendConsoleEvent,
    applyScriptVariables,
    binaryFile,
    body,
    buildOutgoing,
    canEditCloud,
    canWriteEnvironment,
    collectionVariableKey,
    currentTokenRef,
    executionRef = {current:null},
    dispatchRequest,
    draftsRef,
    envScope,
    executeWorkbenchRequest,
    formFields,
    format,
    getMessage,
    interceptorMode,
    isReadOnlyCloudTab,
    loading,
    me,
    method,
    params = [],
    openTabsRef,
    postScript,
    preScript,
    readCollectionVariables,
    readSavedCollectionVariables,
    refreshSessionEnvironment = () => {},
    rows,
    savedCollectionVariableMap,
    scriptDiagnostic,
    scriptError,
    selectedWs,
    sessionCollectionVariables,
    setLoading,
    setNotice,
    setOpenTabs,
    setPrettyResponse,
    setRecent,
    setResTab,
    setResponsePretty,
    setResult,
    setScriptDiagnostic,
    setScriptError,
    setScriptJump,
    setScriptLog,
    setScriptTests,
    stashActive,
    url,
    varsFromEnv,
    writeCollectionVariables
  } = dependencies;

  async function sendRequest() {
      if(!url.trim()){setNotice('Enter a request URL first');return;}
      if(loading||executionRef.current)return;
      const controller=new AbortController();
      const canCancel=interceptorMode==='browser'||interceptorMode==='native'||(interceptorMode==='proxy'&&!globalThis.window?.__TAURI_INTERNALS__);
      const tabId=activeTabRef.current;
      const historyEpochAtSend=dependencies.historyEpoch?.current;
      const runtimePreviewTicket=dependencies.beginRuntimePreview?.();
      executionRef.current={controller,canCancel,tabId};
      setOpenTabs(tabs=>tabs.some(t=>t.id===tabId&&(t.preview||t.implicitFallback))?tabs.map(t=>t.id===tabId?{...t,preview:false,implicitFallback:false}:t):tabs);
      const executionId=globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const startedAt=performance.now();
      const trace=(level,phase,message,details={})=>appendConsoleEvent({executionId,tabId,level,phase,message,...details});
      const runToken=currentTokenRef.current;
      try {
      trace('info','request','Execution started',{method});
      stashActive();
      // The old response is no longer shown while sending; release the stale
      // draft copy too, including manually formatted text and script output.
      draftsRef.current[tabId]={...draftsRef.current[tabId],result:null,prettyResponse:'',scriptLog:[],scriptTests:[],scriptError:'',scriptDiagnostic:null};
      setLoading(true);setResult(null);setPrettyResponse('');setResponsePretty(true);
      setScriptError('');setScriptDiagnostic(null);setScriptJump(null);setScriptLog([]);setScriptTests([]);
      // Freeze the account, workspace, environment and Collection for this Send.
      const environmentValues=varsFromEnv();
      const isCurrent=()=>runToken===currentTokenRef.current&&!controller.signal.aborted;
      const runEnvironment={environment:activeEnvironment,scope:envScope,sessionKey:activeSessionEnvironmentKey,
        canWrite:canWriteEnvironment,initialValues:{...environmentValues}};
      const sourceAtSend=openTabsRef.current.find(t=>t.id===tabId)?.source;
      const collectionKey=collectionVariableKey(sourceAtSend,tabId,me?.id||'guest');
      const collectionValues=readCollectionVariables(sessionCollectionVariables.current,collectionKey);
      const globalKey=scriptGlobalSessionKey(me?.id,sourceAtSend?.scope||envScope,sourceAtSend?.workspaceId||selectedWs);
      const globalsCurrent=()=>isCurrent()&&(!dependencies.historyIsCurrent||dependencies.historyIsCurrent());
        const executed=await executeWorkbenchRequest({
          request:{method,url,rows,params,body,format,formFields,binaryFile,preScript,postScript,interceptorMode,auth:draftsRef.current[tabId],requestName:draftsRef.current[tabId]?.requestName,requestId:sourceAtSend?.requestId},
          environmentValues,collectionValues,trace,signal:controller.signal,
          cookieAccess:dependencies.networkSession?.supported?dependencies.networkSession.cookieAccess(sourceAtSend):undefined,
          loadSavedScriptRequest:sourceAtSend?.collectionId?async id=>{
            if(!isCurrent()||(dependencies.historyIsCurrent&&!dependencies.historyIsCurrent()))throw Error('Request cancelled');
            if(sourceAtSend.scope==='local')return dependencies.localCollections?.find(c=>c.id===sourceAtSend.collectionId)?.requests?.find(r=>r.id===id);
            if(sourceAtSend.scope!=='workspace'||sourceAtSend.workspaceId!==selectedWs||!runToken)throw Error('Saved request unavailable in this workspace');
            const item=await api(`/api/workspaces/${encodeURIComponent(selectedWs)}/collections/${encodeURIComponent(sourceAtSend.collectionId)}/requests/${encodeURIComponent(id)}`,'GET',undefined,runToken);
            if(!isCurrent()||(dependencies.historyIsCurrent&&!dependencies.historyIsCurrent()))throw Error('Request cancelled');
            return dependencies.workspaceDraft(item);
          }:undefined,
          authorizeSavedScriptRequest:({origin})=>typeof globalThis.confirm==='function'&&globalThis.confirm(`Allow this Send to run up to 3 additional saved requests per phase in this collection, only to ${origin}? These requests may change real data.`),
          vaultAccess:dependencies.networkSession?.vaultAccess?.(sourceAtSend),
          authorizeScriptVault:()=>typeof globalThis.confirm==='function'&&globalThis.confirm('Allow scripts in this Send to read and change all current session vault secrets? Approved scripts can disclose secret values. Only approve trusted scripts.'),
          authorizeScriptCookies:origin=>typeof globalThis.confirm==='function'&&globalThis.confirm(`Allow scripts for this Send to read and change cookies (including HttpOnly) for ${origin}?`),
          readScriptAdditionalOrigins:origin=>typeof globalThis.prompt==='function'?globalThis.prompt(`Optional: allow this Send to send script HTTP requests to additional origins besides ${origin}. Enter up to 4 comma-separated HTTP(S) origins, including ports. Leave blank to deny cross-origin requests. Credentials may be disclosed to approved destinations.`,''):null,
          authorizeScriptHttp:origin=>typeof globalThis.confirm==='function'&&globalThis.confirm(`Allow this Send to execute up to 5 extra HTTP calls per script phase to ${origin}? These calls may change real data.`),
          globalValues:readCollectionVariables(sessionCollectionVariables.current,globalKey),
          saveGlobalValues:values=>{if(globalsCurrent()){writeCollectionVariables(sessionCollectionVariables.current,globalKey,values);refreshSessionEnvironment(v=>v+1);}},
          onRuntimePreview:dependencies.publishRuntimePreview?(preview,collectionPre)=>{
            if(isCurrent()&&historyEpochAtSend===dependencies.historyEpoch?.current&&(!dependencies.historyIsCurrent||dependencies.historyIsCurrent())&&openTabsRef.current.some(t=>t.id===tabId))dependencies.publishRuntimePreview(runtimePreviewTicket,preview,collectionPre);
          }:undefined,
          loadCollectionSettings:sourceAtSend?.collectionId?async()=>{
            if(sourceAtSend.scope==='workspace'&&sourceAtSend.workspaceId!==selectedWs)throw Error('Select the request workspace before sending.');
            const savedData=await readSavedCollectionVariables(sourceAtSend);
            return {values:readCollectionVariables(sessionCollectionVariables.current,collectionKey,savedCollectionVariableMap(savedData.variables)),
              preScript:savedData.preScript||'',postScript:savedData.postScript||''};
          }:null,
          // In-flight responses from a previous account must never restore data
          // or write variables after logout/account switch.
          isCurrent:()=>isCurrent()&&(!dependencies.historyIsCurrent||dependencies.historyIsCurrent()),
          saveCollectionValues:values=>{if(isCurrent()){writeCollectionVariables(sessionCollectionVariables.current,collectionKey,values);refreshSessionEnvironment(v=>v+1);}},
          saveEnvironmentValues:values=>isCurrent()?applyScriptVariables(values,runEnvironment):undefined,
          buildOutgoing:(vars,script)=>buildOutgoing(vars,script),
          prepareTransport:command=>dependencies.networkSession?.prepare(command,sourceAtSend),
          sanitizeTransportResponse:response=>dependencies.networkSession?.publicResponse(response)??response,
          dispatch:async(command,ticket,operationSignal)=>{
            if(!isCurrent())throw Error('Request cancelled');
            const options={signal:operationSignal||controller.signal};
            const response=await (interceptorMode==='proxy'?api('/api/proxy/send','POST',command,'',options):dispatchRequest(command,interceptorMode,options));
            if(!isCurrent()||operationSignal?.aborted)throw Error('Request cancelled');
            return dependencies.networkSession?.receive(command,response,ticket)??response;
          },
        });
        if(runToken!==currentTokenRef.current)return;
        if(controller.signal.aborted)throw Error('Request cancelled');
        const {response,command,logs,tests,scriptError,scriptDiagnostic,visualization,effectiveHeaders}=executed;
        const r=Array.isArray(effectiveHeaders)?{...response,effectiveHeaders}:response;
        if(visualization)rememberVisualization(r,visualization);
        draftsRef.current[tabId]={...draftsRef.current[tabId],result:r,prettyResponse:'',responsePretty:true,resTab:'body',scriptLog:logs,scriptTests:tests,scriptError,scriptDiagnostic};
        if(tabId===activeTabRef.current){setResult(r);setPrettyResponse('');setResponsePretty(true);setResTab('body');setScriptLog(logs);setScriptTests(tests);setScriptError(scriptError);setScriptDiagnostic(scriptDiagnostic);}
        setOpenTabs(t=>t.map(x=>x.id===tabId?{...x,status:r.statusCode}:x));
        if(historyEpochAtSend===dependencies.historyEpoch?.current&&(!dependencies.historyIsCurrent||dependencies.historyIsCurrent())&&!isReadOnlyCloudTab({source:sourceAtSend},canEditCloud,selectedWs)){
          try{const entry=createSessionHistoryEntry(command,r,dependencies.historyScope,{localDraftAllowed:dependencies.storageScope==='local'&&envScope==='local'&&sourceAtSend?.scope!=='workspace'});
            setRecent(old=>retainSessionHistory([entry,...old]));
          }catch{/* History capture must not change a successful HTTP response. */}
        }
      }catch(e){
        if(runToken!==currentTokenRef.current)return;
        if(controller.signal.aborted){
          trace('info','request','Request cancelled by user');
          const result={cancelled:true,error:'Stopped waiting for the response. The server may already have processed the request.'};
          if(openTabsRef.current.some(t=>t.id===tabId))draftsRef.current[tabId]={...draftsRef.current[tabId],result};
          if(tabId===activeTabRef.current)setResult(result);
          return;
        }
        trace('error','request','Execution failed',{errorCode:e?.name||'Error'});
        const error={error:getMessage(e)};
        const diagnostic=e?.scriptDiagnostic||null;
        const logs=e?.executionLogs||[];
        const tests=e?.executionTests||[];
        draftsRef.current[tabId]={...draftsRef.current[tabId],result:error,scriptLog:logs,scriptTests:tests,scriptError:getMessage(e),scriptDiagnostic:diagnostic};
        if(tabId===activeTabRef.current){setResult(error);setScriptLog(logs);setScriptTests(tests);setScriptError(getMessage(e));setScriptDiagnostic(diagnostic);}
      }finally{if(executionRef.current?.controller===controller)executionRef.current=null;trace('info','request','Execution finished',{elapsedMs:Math.round(performance.now()-startedAt)});setLoading(false)}
    }
  function cancelRequest(){const run=executionRef.current;if(run?.canCancel)run.controller.abort();}
  return { sendRequest,cancelRequest };
}
