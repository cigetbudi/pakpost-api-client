import {useSyncExternalStore} from 'react';
import {normalizeWorkbenchPreferences,readWorkbenchPreferences,WORKBENCH_PREFERENCES_KEY} from './workbenchPreferences.js';
let current;
try{current=readWorkbenchPreferences(globalThis.localStorage);}catch{current=readWorkbenchPreferences();}
const listeners=new Set();
function samePreferences(a,b){return Object.keys(a).every(key=>Object.is(a[key],b[key]));}
function notify(value){const next=normalizeWorkbenchPreferences(value);if(samePreferences(current,next))return;current=next;listeners.forEach(fn=>fn());}
function subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{
  if(event.key===WORKBENCH_PREFERENCES_KEY||event.key===null){try{notify(readWorkbenchPreferences(window.localStorage));}catch{}}
});
export function updateWorkbenchPreferences(patch){
  const next=normalizeWorkbenchPreferences({...current,...patch});
  if(samePreferences(current,next))return;
  try{globalThis.localStorage?.setItem(WORKBENCH_PREFERENCES_KEY,JSON.stringify(next));}catch{}
  notify(next);
}
const identity=value=>value;
export const getWorkbenchPreferences=()=>current;
export function useWorkbenchPreferences(select=identity){return useSyncExternalStore(subscribe,()=>select(current),()=>select(current));}
