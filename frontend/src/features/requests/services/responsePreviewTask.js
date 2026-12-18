import {MAX_PREVIEW_INPUT,MAX_PRETTY_RESPONSE} from './requestResponseView.js';
export function startResponsePreview(body,onComplete,{createWorker=()=>new Worker(new URL('./responsePreview.worker.js',import.meta.url),{type:'module'}),timeoutMs=5000}={}){
  if(typeof body!=='string'||body.length>MAX_PREVIEW_INPUT){onComplete(null);return ()=>{};}
  let worker,timeout,finished=false;
  const stop=()=>{if(finished)return false;finished=true;clearTimeout(timeout);const current=worker;worker=null;if(current){current.onmessage=current.onerror=current.onmessageerror=null;current.terminate();}return true;};
  const finish=text=>{if(stop())onComplete(text);};
  try{
    worker=createWorker();
    worker.onmessage=({data})=>finish(typeof data?.text==='string'&&data.text.length<=MAX_PRETTY_RESPONSE?data.text:null);
    worker.onerror=worker.onmessageerror=()=>finish(null);
    timeout=setTimeout(()=>finish(null),timeoutMs);
    worker.postMessage(body);
  }catch{finish(null);}
  return stop;
}
