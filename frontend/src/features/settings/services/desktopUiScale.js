import {normalizeUiScale} from './workbenchPreferences.js';

// Only one native IPC at a time; a fast slider cannot queue stale intermediate levels.
export function createUiScaleQueue(apply, onStatus=()=>{}) {
  let pending=null, running=false, applied=null;
  return async function request(value) {
    pending=normalizeUiScale(value);
    if(running)return;
    running=true;
    try {
      while(pending!==null){
        const scale=pending;
        pending=null;
        if(scale===applied){onStatus('');continue;}
        onStatus('Applying interface scale…');
        try {
          await apply(scale/100);
          applied=scale;
          onStatus('');
        } catch {
          onStatus('Could not apply interface scale. Try changing the value or resetting it.');
        }
      }
    } finally {running=false;}
  };
}

let status='';
const listeners=new Set();
function setStatus(next){if(next===status)return;status=next;listeners.forEach(listener=>listener());}
export const getUiScaleStatus=()=>status;
export function subscribeUiScaleStatus(listener){listeners.add(listener);return()=>listeners.delete(listener);}
export const applyDesktopUiScale=createUiScaleQueue(async factor=>{
  const {getCurrentWebview}=await import('@tauri-apps/api/webview');
  await getCurrentWebview().setZoom(factor);
},setStatus);
