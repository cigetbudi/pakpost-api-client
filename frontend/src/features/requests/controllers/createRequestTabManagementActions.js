import {releaseInactiveResponses} from '../services/responseRetention.js';
import {planMixedTabClose} from '../../collections/services/mixedTabClose.js';
// Close, duplicate, unsaved confirmation and tab context menu.
export function createRequestTabManagementActions(dependencies) {
  const {
    activeTabRef, binaryFile, draftsRef, freshRequest, method,
    needsCloseConfirmation, openTabs, planTabClose, requestFingerprint, result,
    scriptError, scriptLog, scriptTests, setCloseConfirmation, setOpenTabs,
    setTabMenu, tabSequence, stashActive, selectTabFromDraft,
  } = dependencies;

  function closeTab(id){performTabAction('close',id);}
  function performTabAction(action,id,confirmed=false){
      setTabMenu(null);
      if(action==='pin'){if(dependencies.collectionWorkbench?.tabs.some(t=>t.id===id))dependencies.collectionWorkbench.pin(id);else setOpenTabs(tabs=>tabs.map(tab=>tab.id===id?{...tab,pinned:!tab.pinned,preview:false}:tab));return;}
      if(action==='releaseResponses'){
        const count=releaseInactiveResponses(draftsRef.current,activeTabRef.current,dependencies.executionRef?.current?.tabId);
        dependencies.setNotice?.(count?`Released cached responses from ${count} inactive tab(s). Request drafts are unchanged.`:'No inactive responses to release.');return;
      }
      if(action==='duplicate'){
        stashActive();const source=draftsRef.current[id];if(!source)return;
        const newId=`t${++tabSequence.current}`;
        // Never clone response bodies, formatted output or script logs merely to discard them.
        const {result:_result,prettyResponse:_pretty,scriptLog:_logs,scriptTests:_tests,scriptError:_error,scriptDiagnostic:_diagnostic,...requestOnly}=source;
        const cloned=JSON.parse(JSON.stringify({...requestOnly,binaryFile:{name:source.binaryFile?.name||'',base64:''}}));
        draftsRef.current[newId]={...cloned,binaryFile:{name:cloned.binaryFile?.name||'',base64:''},result:null,prettyResponse:'',scriptLog:[],scriptTests:[],scriptError:'',scriptDiagnostic:null};
        const sourceTab=openTabs.find(t=>t.id===id);
        const index=openTabs.findIndex(t=>t.id===id);
        const copyName=`${sourceTab?.name||'Request'} (copy)`;
        setOpenTabs(t=>[...t.slice(0,index+1),{id:newId,name:copyName,savedName:copyName,method:cloned.method,source:null,pendingCopy:true,savedFingerprint:requestFingerprint(cloned,copyName)},...t.slice(index+1)]);
        selectTabFromDraft(newId);return;
      }
      stashActive();
      const collection=dependencies.collectionWorkbench;
      if(collection?.tabs.length){
        const mixed=planMixedTabClose(collection.activeId?openTabs.filter(t=>!t.implicitFallback):openTabs,collection.tabs,collection.orderRef.current,id,collection.activeId||activeTabRef.current,action);
        if(mixed.blocked.length||dependencies.executionRef?.current&&mixed.requestIds.includes(dependencies.executionRef.current.tabId||activeTabRef.current)){dependencies.setNotice?.('Wait for the active operation before closing tabs.');return;}
        const unsaved=mixed.requestIds.filter(key=>needsCloseConfirmation(openTabs.find(t=>t.id===key),draftsRef.current[key])).concat(mixed.collectionIds.filter(key=>collection.tabs.find(t=>t.id===key)?.dirty));
        if(!confirmed&&unsaved.length){setCloseConfirmation({action,id,unsaved,names:Object.fromEntries(collection.tabs.map(t=>[t.id,t.target.name]))});return;}
        setCloseConfirmation(null);
        const remaining=openTabs.filter(t=>!mixed.requestIds.includes(t.id));
        for(const key of mixed.requestIds)delete draftsRef.current[key];
        const nextCollection=collection.tabs.some(t=>t.id===mixed.nextActiveId)?mixed.nextActiveId:null;
        if(!remaining.length){
          const blank=freshRequest('Untitled Request'),blankId=`t${++tabSequence.current}`;
          draftsRef.current[blankId]=blank;
          setOpenTabs([{id:blankId,name:'Untitled Request',savedName:'Untitled Request',method:'GET',implicitFallback:!!nextCollection,savedFingerprint:requestFingerprint(blank,'Untitled Request')}]);
          selectTabFromDraft(blankId);
        }else{
          setOpenTabs(remaining);
          const next=remaining.find(t=>t.id===mixed.nextActiveId)||remaining.find(t=>t.id===activeTabRef.current)||remaining[0];
          if(next.id!==activeTabRef.current)selectTabFromDraft(next.id);
        }
        collection.closeMany(mixed.collectionIds,nextCollection);
        return;
      }
      const plan=planTabClose(openTabs,id,activeTabRef.current,action);
      if(dependencies.executionRef?.current&&plan.removedIds.includes(dependencies.executionRef.current.tabId)){dependencies.setNotice?.('Wait for the active operation before closing tabs.');return;}
      if(!confirmed){
        const unsaved=plan.removedIds.filter(tabId=>{
          const tab=openTabs.find(t=>t.id===tabId);
          return needsCloseConfirmation(tab,draftsRef.current[tabId]);
        });
        if(unsaved.length){setCloseConfirmation({action,id,unsaved});return;}
      }
      setCloseConfirmation(null);
      if(plan.reset){
        const blank=freshRequest('Untitled Request');const blankId=id;
        draftsRef.current={[blankId]:blank};
        setOpenTabs([{id:blankId,name:'Untitled Request',savedName:'Untitled Request',method:'GET',savedFingerprint:requestFingerprint(blank,'Untitled Request')}]);
        selectTabFromDraft(blankId);return;
      }
      const removed=new Set(plan.removedIds);
      for(const key of removed)delete draftsRef.current[key];
      setOpenTabs(plan.remaining);
      if(plan.nextActiveId!==activeTabRef.current)selectTabFromDraft(plan.nextActiveId);
    }
  function showTabContext(e,id){
      e.preventDefault();e.stopPropagation();
      setTabMenu({id,x:Math.max(8,Math.min(e.clientX,window.innerWidth-224)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-190))});
    }

  return { closeTab, performTabAction, showTabContext };
}
