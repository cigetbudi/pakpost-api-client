import {validateScriptInput} from './sandboxLimits.js';
export async function runSandbox(code,phase,variables,request,response,localVariables={},collectionVariables={},iterationData={},iterationInfo={},legacyHelpers={},options={}) {
  if(!code?.trim())return {variables:{...options.globalVariables,...collectionVariables,...variables,...iterationData,...localVariables},globalVariables:{...options.globalVariables},environmentVariables:{...variables},collectionVariables:{...collectionVariables},localVariables:{...localVariables},logs:[],tests:[],error:null};
  const input={code,phase,variables,request,response,localVariables,collectionVariables,iterationData,iterationInfo,legacyHelpers,globalVariables:options.globalVariables||{},dynamicValues:options.dynamicValues||{},allowScriptHttp:typeof options.sendRequest==='function'};
  validateScriptInput(input);
  const worker=new Worker(new URL('./sandbox.worker.js',import.meta.url),{type:'module'});
  const id=Date.now().toString(36);
  return new Promise((resolve,reject)=>{
    let settled=false,httpCalls=0;
    const finish=(error,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timeout);worker.terminate();
      if(error)reject(error);else resolve(value);
    };
    const timeout=setTimeout(()=>finish(new Error('Script worker timed out.')),9000);
    worker.onmessage=({data})=>{
      if(data?.id!==id)return;
      if(data.kind==='script-http'){
        const reply=(response,error)=>{if(!settled)worker.postMessage({id,kind:'script-http-result',callId:data.callId,response,error});};
        if(typeof options.sendRequest!=='function'||++httpCalls>5){reply(undefined,'Script HTTP request not authorized or quota exceeded');return;}
        Promise.resolve().then(()=>options.sendRequest(data.request)).then(response=>reply(response),error=>reply(undefined,String(error?.message||'Script HTTP request failed').slice(0,500))).catch(()=>{});
        return;
      }
      data.ok ? finish(null,data.data) : finish(new Error(data.error));
    };
    worker.onerror=event=>finish(new Error('Sandbox worker failed to load or crashed'+(event?.message?': '+String(event.message).slice(0,500):'.')));
    worker.onmessageerror=()=>finish(new Error('Sandbox worker message could not be decoded'));
    try{worker.postMessage({id,...input});}catch{finish(new Error('Sandbox worker input could not be sent'));}
  });
}
