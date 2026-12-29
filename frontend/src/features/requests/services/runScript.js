import {createSandboxWorker} from './sandboxPreparation.js';
import {validateScriptInput} from './sandboxLimits.js';
export async function runSandbox(code,phase,variables,request,response,localVariables={},collectionVariables={},iterationData={},iterationInfo={},legacyHelpers={},options={}) {
  if(options.signal?.aborted){options.preparedWorker?.dispose();throw Error('Script execution cancelled');}
  if(!code?.trim()){options.preparedWorker?.dispose();return {variables:{...options.globalVariables,...collectionVariables,...variables,...iterationData,...localVariables},globalVariables:{...options.globalVariables},environmentVariables:{...variables},collectionVariables:{...collectionVariables},localVariables:{...localVariables},logs:[],tests:[],error:null};}
  const input={code,phase,variables,request,response,localVariables,collectionVariables,iterationData,iterationInfo,legacyHelpers,globalVariables:options.globalVariables||{},dynamicValues:options.dynamicValues||{},allowScriptVault:typeof options.vaultOperation==='function',allowSavedRequest:typeof options.runRequest==='function',allowScriptHttp:typeof options.sendRequest==='function',allowScriptCookies:typeof options.cookieOperation==='function',cookieSnapshot:options.cookieSnapshot||{}};
  try{validateScriptInput(input);}catch(error){options.preparedWorker?.dispose();throw error;}
  let worker=options.preparedWorker?.take()||createSandboxWorker();
  const id=Date.now().toString(36);
  return new Promise((resolve,reject)=>{
    let settled=false,httpCalls=0,cookieCalls=0,savedCalls=0,vaultCalls=0;
    const operation=new AbortController();
    const phaseStarted=Date.now(),phaseActive=()=>!settled&&!operation.signal.aborted&&Date.now()-phaseStarted<3500;
    const cancel=()=>finish(new Error('Script execution cancelled'));
    const finish=(error,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timeout);clearTimeout(operationTimeout);options.signal?.removeEventListener('abort',cancel);operation.abort();
      // Pending host capability promises may outlive the guest. Their guarded
      // reply closures must not keep the terminated Worker reachable.
      const current=worker;worker=null;
      current.onmessage=current.onerror=current.onmessageerror=null;current.terminate();
      if(error)reject(error);else resolve(value);
    };
    const timeout=setTimeout(()=>finish(new Error('Script worker timed out.')),9000);
    const operationTimeout=setTimeout(()=>operation.abort(),3500);
    options.signal?.addEventListener('abort',cancel,{once:true});
    if(options.signal?.aborted){cancel();return;}
    worker.onmessage=({data})=>{
      if(data?.id!==id)return;
      if(data.kind==='script-cookie'){
        const reply=(response,error)=>{if(!settled)worker.postMessage({id,kind:'script-http-result',callId:data.callId,response,error});};
        if(typeof options.cookieOperation!=='function'||++cookieCalls>40||!Array.isArray(data.args)){reply(undefined,'Cookie operation not authorized or quota exceeded');return;}
        Promise.resolve().then(()=>{if(!phaseActive())throw Error('Script operation cancelled or timed out');return options.cookieOperation(...data.args);}).then(response=>reply(response),error=>reply(undefined,String(error?.message||'Cookie operation failed').slice(0,500))).catch(()=>{});return;
      }
      if(data.kind==='script-vault'){
        const reply=(response,error)=>{if(!settled)worker.postMessage({id,kind:'script-http-result',callId:data.callId,response,error});};
        if(typeof options.vaultOperation!=='function'||++vaultCalls>20||!Array.isArray(data.args)){reply(undefined,'Vault access not authorized or quota exceeded');return;}
        Promise.resolve().then(()=>{if(!phaseActive())throw Error('Script operation cancelled or timed out');return options.vaultOperation(data.args,phaseActive);}).then(response=>reply(response),error=>reply(undefined,String(error?.message||'Vault access failed').slice(0,500))).catch(()=>{});return;
      }
      if(data.kind==='script-saved'){
        const reply=(response,error)=>{if(!settled)worker.postMessage({id,kind:'script-http-result',callId:data.callId,response,error});};
        if(typeof options.runRequest!=='function'||++savedCalls>3){reply(undefined,'Saved request not authorized or quota exceeded');return;}
        Promise.resolve().then(()=>{if(!phaseActive())throw Error('Script operation cancelled or timed out');return options.runRequest(data.request,phaseActive,operation.signal);}).then(response=>reply(response),error=>reply(undefined,String(error?.message||'Saved request failed').slice(0,500))).catch(()=>{});return;
      }
      if(data.kind==='script-http'){
        const reply=(response,error)=>{if(!settled)worker.postMessage({id,kind:'script-http-result',callId:data.callId,response,error});};
        if(typeof options.sendRequest!=='function'||++httpCalls>5){reply(undefined,'Script HTTP request not authorized or quota exceeded');return;}
        Promise.resolve().then(()=>{if(!phaseActive())throw Error('Script operation cancelled or timed out');return options.sendRequest(data.request,phaseActive,operation.signal);}).then(response=>reply(response),error=>reply(undefined,String(error?.message||'Script HTTP request failed').slice(0,500))).catch(()=>{});
        return;
      }
      data.ok ? finish(null,data.data) : finish(new Error(data.error));
    };
    worker.onerror=event=>finish(new Error('Sandbox worker failed to load or crashed'+(event?.message?': '+String(event.message).slice(0,500):'.')));
    worker.onmessageerror=()=>finish(new Error('Sandbox worker message could not be decoded'));
    try{worker.postMessage({id,...input});}catch{finish(new Error('Sandbox worker input could not be sent'));}
  });
}
