import {reusablePreview,keepPreview} from '../services/previewTabs.js';
// Tab navigation, new drafts and Console link navigation.
export function createRequestTabNavigationActions(dependencies) {
  const {
    EMPTY_HEADER, activeTabRef, binaryFile, cancelledRequestNameRef, draftsRef,
    formFields, freshRequest, method, openBoundRequest, openTabs,
    originalRequestNameRef, params, requestFingerprint, result, rows,
    scriptError, scriptLog, scriptTests, selectedCol, selectedWs,
    setActiveTabId, setConsoleOpen, setEditingRequestName, setNotice, setOpenTabs,
    setPage, setReqTab, setScriptJump, tabSequence, workspaceDraft,
    stashActive, restoreDraft,
  } = dependencies;

  function selectTab(id) {
      setOpenTabs(tabs=>keepPreview(tabs,id).map(t=>t.id===id?{...t,lastOpenedAt:Date.now()}:t));
      setEditingRequestName(false);
      if (id === activeTabRef.current) { setPage('tester'); return; }
      if(dependencies.snapshotRef?.current)draftsRef.current[activeTabRef.current]=dependencies.snapshotRef.current();else stashActive();
      const next = draftsRef.current[id];
      if (!next) return;
      activeTabRef.current = id; setActiveTabId(id);
      restoreDraft(next);

      setPage('tester');
    }
  function navigateConsoleEvent(event) {
      if (!event?.line || !['pre-script','post-script'].includes(event.phase)) return;
      if (!openTabs.some(tab => tab.id === event.tabId)) {
        setNotice('The request tab for this Console event is no longer open.');
        return;
      }
      selectTab(event.tabId);
      setReqTab(event.phase==='post-script'?'post-script':'pre-script');
      setScriptJump({phase:event.phase==='pre-script'?'pre':'post',line:event.line,column:event.column||1,serial:Date.now()});
      setConsoleOpen(false);
    }
  function addTab(request, source = null, { focusName = false, preview = false } = {}) {
      if(dependencies.snapshotRef?.current)draftsRef.current[activeTabRef.current]=dependencies.snapshotRef.current();else stashActive();
      const currentTabs=dependencies.openTabsRef?.current||openTabs;
      const previousId=activeTabRef.current;
      const fallback=currentTabs.find(t=>t.id===previousId&&t.implicitFallback&&!t.pinned&&!draftsRef.current[previousId]?.result&&t.savedFingerprint===requestFingerprint(draftsRef.current[previousId],t.name));
      const reusable=fallback||preview&&reusablePreview(currentTabs,previousId,draftsRef.current[previousId],{busy:!!dependencies.executionRef?.current||!!dependencies.loading,conflict:!!dependencies.remoteAlerts?.[previousId]});
      const id = `t${++tabSequence.current}`;
      const draft = { ...freshRequest(request?.name || 'Untitled Request'), ...request, binaryFile:{name:request?.binaryFile?.name||'',base64:''},
        params:request?.params||[{...EMPTY_HEADER}],rows:request?.rows||[{...EMPTY_HEADER}],
        formFields:request?.formFields||[{...EMPTY_HEADER}],result:null,scriptLog:[],scriptTests:[],scriptError:''};
      draftsRef.current[id] = draft; activeTabRef.current = id;
      const name = request?.name || 'Untitled Request';
      const tab={ id, name, savedName:name, lastOpenedAt:Date.now(), method:draft.method, source, preview:!!preview, savedFingerprint:requestFingerprint(draft,name) };
      if(reusable){
        delete draftsRef.current[previousId];
        const order=dependencies.collectionWorkbench?.orderRef;
        if(order)order.current=order.current.map(key=>key===previousId?id:key);
      }
      setOpenTabs(t=>reusable?t.map(item=>item.id===previousId?tab:item):[...t.map(item=>item.preview?{...item,preview:false}:item),tab]);
      originalRequestNameRef.current=name; cancelledRequestNameRef.current=false; setEditingRequestName(focusName);
      setActiveTabId(id); restoreDraft(draft); setPage('tester');
    }
  function selectTabFromDraft(id) {
      setEditingRequestName(false);
      const next = draftsRef.current[id];
      if (!next) return;
      activeTabRef.current = id; setActiveTabId(id);
      restoreDraft(next);

      setPage('tester');
    }
  function loadSavedRequest(item) {
      openBoundRequest(workspaceDraft(item),
        {scope:'workspace',workspaceId:selectedWs,collectionId:item.collectionId||selectedCol,requestId:item.id,revision:item.revision});
    }

  return { selectTab, navigateConsoleEvent, addTab, selectTabFromDraft, loadSavedRequest };
}
