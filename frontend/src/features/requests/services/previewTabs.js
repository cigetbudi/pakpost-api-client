import {hasUnsavedChanges} from './draftLifecycle.js';
export function reusablePreview(tabs,activeId,draft,{busy=false,conflict=false}={}){
  const tab=tabs.find(t=>t.id===activeId);
  return !busy&&!conflict&&tab?.preview===true&&!tab.pinned&&tab.source?.requestId&&!tab.source.pending&&draft&&!draft.result&&!hasUnsavedChanges(tab,draft)?tab:null;
}
export function keepPreview(tabs,id){return tabs.some(t=>t.id===id&&(t.preview||t.implicitFallback))?tabs.map(t=>t.id===id?{...t,preview:false,implicitFallback:false}:t):tabs;}
