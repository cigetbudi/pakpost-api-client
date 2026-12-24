import {newDraft} from './library.js';
// Saved baseline is the in-memory editor snapshot, not the redacted storage copy.
export function updateProtocolTab(tab,key,value){
  if(tab.draft[key]===value)return tab;
  const draft={...tab.draft,[key]:value};
  const baseline=tab.savedDraft||tab.initialDraft;
  return {...tab,draft,dirty:!baseline||Object.keys(draft).some(k=>draft[k]!==baseline[k])};
}
export function canSaveProtocolTab(tab,busy=false){return !busy&&(!tab.saved||tab.dirty);}
export function markProtocolSaved(tab){return {...tab,saved:true,dirty:false,savedDraft:tab.draft};}

// Called only after an authorized, committed request restore. Never replace other drafts.
export function refreshRestoredProtocolTab(tabs,protocol,record){
  if(!record)return tabs;
  const {responseExamples,...fields}=record;
  const draft={...newDraft(protocol),...fields};
  return tabs.filter(t=>t.example?.parentId!==record.id).map(t=>t.id===record.id?{...t,draft,savedDraft:draft,initialDraft:draft,saved:true,dirty:false,statusCode:0,restoreEpoch:(t.restoreEpoch||0)+1}:t);
}
