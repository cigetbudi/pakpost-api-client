import {sanitizeResponseExamples} from '../../requests/services/responseExamples.js';
import {sanitizeRecoveryDraft} from './recoveryPrivacy.js';
/** Local-only recovery. Cloud request contents must never be persisted to browser storage. */
const SESSION_KEY='pakpost_workbench_v4_live';
const LOCAL_KEY='pakpost_workbench_v4_recovery';
const MAX_BYTES=2*1024*1024;
const isCloudTab=tab=>tab?.source?.scope==='workspace';
function safeDraft(d){
  return sanitizeRecoveryDraft(d,sanitizeResponseExamples);
}
export function readWorkbenchCache(){
  if(typeof sessionStorage==='undefined')return null;
  let restored=null;
  // Inspect both legacy storage locations: recovering from sessionStorage must not
  // leave an old Cloud plaintext copy behind in localStorage.
  for(const [store,key] of [[sessionStorage,SESSION_KEY],[localStorage,LOCAL_KEY]]){
    try{
      const data=JSON.parse(store.getItem(key)||'null');
      if(data?.version!==1||!Array.isArray(data.openTabs)||!data.openTabs.length||data.openTabs.length>100)continue;
      const localTabs=data.openTabs.filter(t=>t&&!isCloudTab(t)&&typeof t.id==='string');
      const validIds=new Set(localTabs.map(tab=>tab.id));
      const legacyCloudData=localTabs.length!==data.openTabs.length ||
        Object.keys(data.drafts||{}).some(id=>!validIds.has(id)) ||
        (Array.isArray(data.recent)&&data.recent.length>0);
      if(legacyCloudData)store.removeItem(key);
      if(!localTabs.length)continue;
      const activeTabId=validIds.has(data.activeTabId)?data.activeTabId:localTabs[0].id;
      const drafts=Object.fromEntries(localTabs.map(tab=>[tab.id,safeDraft(data.drafts?.[tab.id]||{})]));
      const safe={...data,openTabs:localTabs,activeTabId,drafts,recent:[]};
      // Rewrite both legacy caches, including the one not selected for recovery.
      if(!legacyCloudData){const serialized=JSON.stringify(safe);if(serialized.length<MAX_BYTES)store.setItem(key,serialized);else store.removeItem(key);}
      if(!restored)restored=safe;
    }catch{/* Storage disabled or malformed; start clean. */}
  }
  return restored;
}
export function writeWorkbenchCache({openTabs,activeTabId,drafts,active,recent,split,explorerTab,sidebarCollapsed,activeEnvId,envScope,sandboxTabIds=[]}){
  try{
    const excluded=new Set(sandboxTabIds);
    // All Workspace requests stay in React memory only, even when the user can edit.
    const available=openTabs.filter(tab=>!isCloudTab(tab)&&!excluded.has(tab.id)).slice(0,100);
    // If all open tabs belong to QA's temporary Cloud sandbox, recover to an empty tester.
    const tabList=(available.length?available:[{id:'t0',name:'Untitled Request',method:'GET',source:null}])
      .map(t=>({id:t.id,name:t.name,method:t.method,status:t.status,source:t.source||null,pendingCopy:!!t.pendingCopy,savedFingerprint:t.savedFingerprint??null}));
    const safeActive=tabList.some(tab=>tab.id===activeTabId)?activeTabId:tabList[0].id;
    const all={...drafts,[activeTabId]:active};
    const clean=Object.fromEntries(tabList.map(t=>[t.id,safeDraft(all[t.id]) ]));
    // V6 persists Cloud environment selections in account+workspace keys, not the legacy global ID.
    const base={version:1,openTabs:tabList,activeTabId:safeActive,drafts:clean,split,explorerTab,sidebarCollapsed,activeEnvId:envScope==='local'?activeEnvId:'',envScope,recent:[]};
    const live=JSON.stringify(base);
    for(const [store,key] of [[sessionStorage,SESSION_KEY],[localStorage,LOCAL_KEY]]){
      try{if(live.length<MAX_BYTES)store.setItem(key,live);else store.removeItem(key);}catch{try{store.removeItem(key);}catch{}}
    }
  }catch{/* Don't break request execution if browser storage is full or unavailable. */}
}
export function clearWorkbenchCache(){
  try{sessionStorage.removeItem(SESSION_KEY);localStorage.removeItem(LOCAL_KEY)}catch{/*noop*/}
}
