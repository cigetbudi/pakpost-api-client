// A prepared worker has not received user code, variables or capabilities. It
// belongs to one request phase, is consumed once and is never returned to a pool.
export const createSandboxWorker=()=>new Worker(new URL('./sandbox.worker.js',import.meta.url),{type:'module'});
export function prepareSandboxWorker(signal,{factory=createSandboxWorker,ttlMs=4000}={}){
  if(signal?.aborted)return null;
  let worker,timer;
  const detach=()=>{clearTimeout(timer);signal?.removeEventListener('abort',dispose);};
  function dispose(){detach();const value=worker;worker=null;if(value){value.onmessage=value.onerror=value.onmessageerror=null;value.terminate();}}
  try{
    worker=factory();
    worker.onerror=worker.onmessageerror=dispose;
    timer=setTimeout(dispose,ttlMs);
    signal?.addEventListener('abort',dispose,{once:true});
    if(signal?.aborted){dispose();return null;}
    worker.postMessage({kind:'prepare'});
  }catch{dispose();return null;}
  return {take(){const value=worker;worker=null;detach();if(value)value.onmessage=value.onerror=value.onmessageerror=null;return value;},dispose};
}
