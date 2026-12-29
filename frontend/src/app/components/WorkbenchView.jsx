import {findHistoryEntry,historyDraft} from '../../features/requests/services/historyWorkbenchView.js';
import {HistoryDraftDialog} from '../../features/requests/components/HistoryDraftDialog.jsx';
import {useWorkbenchPreferences} from '../../features/settings/services/useWorkbenchPreferences.js';
import {applyExplorerRendering,readExplorerRendering} from '../../features/settings/services/explorerRendering.js';
import {Spinner} from '../../components/ui/AsyncFeedback.jsx';
import { WorkbenchOverlays } from './WorkbenchOverlays.jsx';
import React, { useEffect, useState } from 'react';
import { Play, Terminal, Cookie, KeyRound, Eraser } from 'lucide-react';
import { WorkbenchButton } from '../../components/ui/WorkbenchButton.jsx';
const VaultManager=React.lazy(()=>import('../../features/requests/components/VaultManager.jsx'));
const ProtocolWorkbench=React.lazy(()=>import('../../features/protocols/ProtocolWorkbench.jsx'));
const AdvancedWorkbench=React.lazy(()=>import('../../features/advanced-workbench/AdvancedWorkbench.jsx'));
const CookieManager=React.lazy(()=>import('../../features/requests/components/CookieManager.jsx').then(m=>({default:m.CookieManager})));
const CollectionWorkbenchPanel=React.lazy(()=>import('../../features/collections/components/CollectionWorkbenchPanel.jsx'));
const ExampleWorkbenchPanel=React.lazy(()=>import('../../features/requests/components/ExampleWorkbenchPanel.jsx'));
const LocalMockWorkbench=React.lazy(()=>import('../../features/requests/components/LocalMockControls.jsx'));

/** Pure workbench renderer. No data fetching or workspace mutations. */
export function WorkbenchView({ model }) {
  const {
    X, AppHeader, GOOGLE_CLIENT_ID, Link2, LogIn, LogOut,
    RetroSelect, STORAGE_LOCAL, STORAGE_WORKSPACE, Search, Settings2, activeEnvId,
    activeWorkspace, currentEnvironments, envScope, googleLinked, isDarkAppearance, logout,
    me, openContext, selectedWs, setActiveEnvId, setAuthOpen, setCommandIndex,
    setCommandOpen, setCommandQuery, setGoogleLinkError, setGoogleLinkOpen, setGoogleLinkPassword, storageScope,
    theme, token, updateStorageScope, workspaces, page, settingsCategory, setSettingsCategory, sidebarCollapsed,
    rightWidth, WorkbenchNavigation, Code2, FileUp, History, Layers3,
    PanelLeftClose, PanelLeftOpen, Variable, endRightResize, explorerTab,
    resizeRight, resizingRight, setPage, setRightWidth, setSidebarCollapsed, WorkbenchExplorer,
    environmentContext, selfMember, openTabs, activeTabId, localEnvironments, localCollections,
    recent, collectionsScope, explorerSearch, collectionSort,
    busyAction, canEditCloud, creatingLocalCollection, localCollectionName, collections, visibleLocalCollections,
    localExpandAllSignal, revealLocalDraft, visibleCollections, expandedCollections, selectedCol, workspaceRequestLists,
    WORKSPACE_DRAG, workspaceSorted, expandedWorkspaceExamples, setSelectedWs, setExpandedCollections, navigate, setAuthMode,
    persistEnvironment, createEnvironment, deleteEnvironment, duplicateEnvironment, openExportChoice, importEnvironmentFile,
    codePreviewRequest, buildCodeRequest, snapshot, importRequestsAndEnvironments, setNotice, loadRequest,
    setWsTab, setExplorerSearch, setCollectionSort, expandOrCollapseAllCollections, openCollectionImport,
    setCreatingLocalCollection, createExplorerCollection, setLocalCollectionName, openLocalRequest, openLocalExample, handleLocalMenu,
    moveLocalRequest, moveLocalFolder, moveLocalCollection, moveWorkspaceCollection, selectTab, moveWorkspaceFolder, reorderWorkspaceRequest, moveWorkspaceRequest, moveWorkspaceRequests, showWorkspaceMenu, refreshCloudCollection, toggleWorkspaceCollectionById, createCollectionDraft,
    setExpandedWorkspaceExamples, loadSavedRequest, openWorkspaceExample, draftsRef, CodeSidebar, ImportExportSidebar,
    WorkbenchSettings, setTheme, split, setSplit, interceptorMode, setInterceptorMode,
    extensionStatus, refreshExtensionStatus, RequestTabs, requestWorkbenchStore, remoteAlerts, tabDragRef,
    closeTab, showTabContext, setTabMenu, addTab, runnerLoading, openRunnerForCurrentCollection,
    runnerTarget, CollectionRunner, closeRunner, api, dispatchRequest, networkSession,
    consoleOpen, setConsoleOpen, PakpostConsole, consoleEvents, clearConsoleEvents, navigateConsoleEvent, realtimeStatus, openRequestHistory, workspaceMenu, MenuActionItem,
    handleWorkspaceMenu, setWorkspaceMenu, tabMenu, performTabAction, Copy, openSaveAs, Save,
    ArrowRight, AlertTriangle, showConflictDialog, RequestWorkbench, AUTH_OPTIONS, ChevronRight,
    Columns2, KeyValueEditor, LayoutPanelTop, METHODS, Pencil, RequestBody,
    ResponsePane, ScriptEditor, Send, ShieldCheck, Suspense, TextEditor,
    VariableAwareInput, VariableUrlInput, activeRequestName, apiKeyIn, apiKeyName, apiKeyValue,
    authType, basicPassword, basicUsername, bearerToken, beautifyBody, beautifyResult,
    beginRequestRename, binaryFile, body, cancelRequestRename, draggingRef, editingRequestName,
    finishRequestRename, formFields, format, headerCount, importCurlIntoCurrent, isCurl,
    isReadOnlyCloudTab, loading, method, onSplitterEnd, onSplitterMove, openSaveExampleDialog,
    panesRef, params, postScript, preScript, reqTab, requestNameInputRef,
    resTab, resetSandboxRequest, responseExamples, responsePretty, prettyResponse,
    result, rows, saveCurrent, scriptDiagnostic, scriptError, scriptJump,
    scriptLog, scriptTests, selectFormat, sendRequest, cancelRequest, canCancelRequest, setApiKeyIn, setApiKeyName,
    setApiKeyValue, setAuthType, setBasicPassword, setBasicUsername, setBearerToken, setBinaryFile,
    setBody, setCurrentRequestName, setFormFields, setMethod, setOpenTabs, setParams,
    setPostScript, setPreScript, setReqTab, setResTab, setResponsePretty, setRows,
    setScriptDiagnostic, setScriptError, setScriptJump, setUrl, splitPercent, setSplitPercent, url,
    variableUi, environmentUi, WorkspaceManager, canCreateWorkspace, newWs, wsTab, newCollection,
    savedRequests, canManageMembers, showMemberAdd, inviteOpen, workspaceMemberStats, newMember, newMemberRoles,
    assignableRoles, inviteEmail, inviteRoles, invitationBusy, invitationRows, invitationError,
    memberSearch, memberRoleFilter, visibleWorkspaceMembers, canAssignRoles, expandedMemberAccess, editingMemberId,
    editingMemberRoles, doAction, setNewWs, loadWorkspaces, setNewCollection, setCollections,
    setSelectedCol, setSavedRequests,
    setShowMemberAdd, setInviteOpen, setNewMember, setNewMemberRoles, setMembers, inviteMember,
    setInviteEmail, setInviteRoles, actOnInvitation, setMemberSearch, setMemberRoleFilter, setExpandedMemberAccess,
    setEditingMemberId, setEditingMemberRoles, removeWorkspaceMember, selectedWorkspaceRef, currentTokenRef,
  } = model;
  const {collectionWorkbench,collectionPanelContext,openHistoryEntry,openHistoryDraft}=model;
  const [historyDraftPrompt,setHistoryDraftPrompt]=useState(null);
  const canOpenHistoryDraft=storageScope===STORAGE_LOCAL&&envScope===STORAGE_LOCAL;
  const pendingHistoryEntry=historyDraftPrompt?.scope===collectionWorkbench.scopeKey&&canOpenHistoryDraft
    ?findHistoryEntry(recent,historyDraftPrompt.id):null;
  const historyDraftReady=!!historyDraft(pendingHistoryEntry);
  useEffect(()=>{if(historyDraftPrompt&&!historyDraftReady)setHistoryDraftPrompt(null);},[historyDraftPrompt,historyDraftReady]);
  function requestHistoryDraft(id){
    if(!canOpenHistoryDraft||collectionWorkbench.scopeRef.current!==collectionWorkbench.scopeKey||!historyDraft(findHistoryEntry(recent,id)))return;
    setHistoryDraftPrompt({id,scope:collectionWorkbench.scopeKey});
  }
  function confirmHistoryDraft(){
    if(!historyDraftReady||collectionWorkbench.scopeRef.current!==collectionWorkbench.scopeKey)return;
    setHistoryDraftPrompt(null);openHistoryDraft(historyDraftPrompt.id);
  }
  const protocolPage=['graphql','websocket','grpc','sse'].includes(page);
  const [protocolOpened,setProtocolOpened]=useState(false);
  const [protocolContextRequest,setProtocolContextRequest]=useState(null);
  useEffect(()=>{if(protocolPage)setProtocolOpened(true);},[protocolPage]);
  const collectionActive=page==='tester'&&!!collectionWorkbench.activeId;
  const tabMenuCollection=collectionWorkbench.tabs.find(t=>t.id===tabMenu?.id);
  const tabMenuOrder=collectionWorkbench.orderRef.current;
  const tabMenuPinned=id=>!!(openTabs.find(t=>t.id===id)?.pinned||collectionWorkbench.tabs.find(t=>t.id===id)?.pinned);
  const tabMenuIndex=tabMenuOrder.indexOf(tabMenu?.id);
  const canCloseOtherTabs=tabMenuOrder.some(id=>id!==tabMenu?.id&&!tabMenuPinned(id));
  const canCloseRightTabs=tabMenuIndex>=0&&tabMenuOrder.slice(tabMenuIndex+1).some(id=>!tabMenuPinned(id));
  const compareScope=collectionWorkbench.scopeKey;
  const [compareCaptures,setCompareCaptures]=useState(()=>({scope:compareScope,left:null,right:null}));
  useEffect(()=>{setCompareCaptures(old=>old.scope===compareScope?old:{scope:compareScope,left:null,right:null});},[compareScope]);
  const captures=compareCaptures.scope===compareScope?compareCaptures:{left:null,right:null};
  const [responseMode, setResponseMode] = useState(() => window.matchMedia('(max-width: 760px)').matches ? 'collapsed' : 'expanded');
  useEffect(()=>{applyExplorerRendering(readExplorerRendering());},[]);
  const density=useWorkbenchPreferences(prefs=>prefs.density);
  const motion=useWorkbenchPreferences(prefs=>prefs.motion);
  const autoExpandResponse=useWorkbenchPreferences(prefs=>prefs.autoExpandResponse);
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.ppDensity=density;
    root.dataset.ppMotion=motion?'on':'off';
    return()=>{delete root.dataset.ppDensity;delete root.dataset.ppMotion;};
  },[density,motion]);
  useEffect(()=>{
    if(loading&&autoExpandResponse){
      setResponseMode(previous=>window.matchMedia('(max-width: 760px)').matches?'maximized':previous==='collapsed'?'expanded':previous);
    }
  },[loading,autoExpandResponse]);
  const [wideLayout, setWideLayout] = useState(() => window.matchMedia('(min-width: 981px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 981px)');
    const update = () => setWideLayout(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);
  const effectiveSplit = wideLayout ? split : 'horizontal';
  // Collapse once when entering a narrow window; manual toggles remain available.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 960px)');
    const adapt = () => { if (query.matches) setSidebarCollapsed(true); };
    adapt();
    query.addEventListener('change', adapt);
    return () => query.removeEventListener('change', adapt);
  }, [setSidebarCollapsed]);
  const [runnerMinimized, setRunnerMinimized] = useState(false);
  const [cookieSession,setCookieSession]=useState(null);
  const [vaultSession,setVaultSession]=useState(null);
  useEffect(()=>{setCookieSession(null);setVaultSession(null);},[networkSession]);
  // A newly opened Runner opens in the bottom dock. Switching to Console
  // hides (rather than unmounts) Runner so its run state and results survive.
  useEffect(() => { if (runnerTarget) { setRunnerMinimized(false); setConsoleOpen(false); } }, [runnerTarget, setConsoleOpen]);
  const renderExplorer=(contextTab,collapseSidebar)=><WorkbenchExplorer
  data={{
    explorerTab:contextTab, token, envScope, selectedWs, workspaces,
    environmentContext, currentEnvironments, activeEnvId, activeWorkspace, selfMember,
    theme, openTabs, activeTabId, localEnvironments, localCollections,
    activeCollectionTarget:collectionActive?collectionWorkbench.tabs.find(t=>t.id===collectionWorkbench.activeId&&t.target.kind!=='example'&&t.target.kind!=='history')?.target||null:null,
    activeHistoryId:collectionActive?collectionWorkbench.tabs.find(t=>t.id===collectionWorkbench.activeId&&t.target.kind==='history')?.target.historyId||null:null,
    recent, collectionsScope, explorerSearch, canOpenHistoryDraft,
    collectionSort, busyAction, canEditCloud, creatingLocalCollection, localCollectionName,
    storageScope, collections, visibleLocalCollections, localExpandAllSignal, revealLocalDraft,
    visibleCollections, expandedCollections, selectedCol, workspaceRequestLists, WORKSPACE_DRAG,
    workspaceSorted, expandedWorkspaceExamples,
  }}
  actions={{
    setSidebarCollapsed:collapseSidebar, setSelectedWs, setExpandedCollections, navigate, setAuthMode, setAuthOpen,
    setActiveEnvId, persistEnvironment, createEnvironment, deleteEnvironment, duplicateEnvironment,
    openExportChoice, importEnvironmentFile, codePreviewRequest, buildCodeRequest, snapshot,
    importRequestsAndEnvironments, setNotice, loadRequest,
    setExplorerSearch, setCollectionSort, expandOrCollapseAllCollections, openCollectionImport, setCreatingLocalCollection,
    createExplorerCollection, setLocalCollectionName, openLocalRequest, openLocalExample, handleLocalMenu,
    moveLocalRequest, moveLocalFolder, moveLocalCollection, moveWorkspaceCollection, selectTab, moveWorkspaceFolder, reorderWorkspaceRequest, moveWorkspaceRequest, moveWorkspaceRequests, showWorkspaceMenu, handleWorkspaceMenu, refreshCloudCollection, toggleWorkspaceCollectionById,
    createCollectionDraft, setExpandedWorkspaceExamples, loadSavedRequest, openWorkspaceExample, openHistoryEntry, requestHistoryDraft,
  }}
  refs={{
    draftsRef,
  }}
  deferred={{
    CodeSidebar, ImportExportSidebar,
  }}
/>;
  return <div className="pp-app pp-adaptive-workbench">
<AppHeader {...{        GOOGLE_CLIENT_ID, Link2, LogIn, LogOut, RetroSelect, STORAGE_LOCAL,
        STORAGE_WORKSPACE, Search, Settings2, activeEnvId, activeWorkspace, currentEnvironments,
        envScope, googleLinked, isDarkAppearance, logout, me, openContext:protocolPage?view=>setProtocolContextRequest({view,page}):openContext,
        selectedWs, setActiveEnvId, setAuthOpen, setCommandIndex, setCommandOpen, setCommandQuery,
        setGoogleLinkError, setGoogleLinkOpen, setGoogleLinkPassword, storageScope, theme, token,
        updateStorageScope, workspaces, setPage, setSettingsCategory,
        onOpenSecurity:()=>{setSettingsCategory('security');setPage('settings');},}}/>

    <div className={`pp-main-frame ${page==='mock'?'pp-view-settings pp-view-mock':(page==='settings'||page==='advanced'||protocolPage)?'pp-view-settings':page==='workspace'?'pp-view-workspace':'pp-view-tester'} ${sidebarCollapsed?'pp-navigator-collapsed':''}`} style={{'--pp-context-panel-width':`${rightWidth}px`}}>
<WorkbenchNavigation {...{        Code2, FileUp, History, Layers3, PanelLeftClose, PanelLeftOpen,
        Settings2, Variable, endRightResize, explorerTab, openContext,
        page, resizeRight, resizingRight, setPage, setRightWidth, setSidebarCollapsed,
        sidebarCollapsed,}}/>

      {page==='tester' && !sidebarCollapsed && <button type="button" className="pp-aw-drawer-backdrop" aria-label="Dismiss context panel" onClick={()=>setSidebarCollapsed(true)}/>}
      {page==='tester' && !sidebarCollapsed && renderExplorer(explorerTab,setSidebarCollapsed)}
      <main className="pp-content">
        {(protocolPage||protocolOpened)&&<Suspense fallback={protocolPage?<div className="pp-feature-loading" role="status"><Spinner label="Opening protocol workbench…"/></div>:null}><ProtocolWorkbench key={`${collectionWorkbench.scopeKey}:${activeEnvId}:${envScope}:${me?.id||'guest'}`} protocol={protocolPage?page:null} sidebarCollapsed={sidebarCollapsed} setSidebarCollapsed={setSidebarCollapsed} rightWidth={rightWidth} setRightWidth={setRightWidth} workspacePicker={{workspaceId:selectedWs,workspaces,onChange:setSelectedWs,onManage:()=>navigate('workspace')}} cloud={storageScope===STORAGE_WORKSPACE} workspaceId={selectedWs} api={api} token={token} canWriteCloud={canEditCloud} contextRequest={protocolContextRequest} renderEnvironments={collapse=>renderExplorer('environments',collapse)} CodeSidebar={CodeSidebar} theme={isDarkAppearance(theme)?'dark':'light'} environments={currentEnvironments} activeEnvId={activeEnvId} environmentUi={environmentUi} isCurrent={()=>collectionWorkbench.scopeRef.current===compareScope&&currentTokenRef.current===token} accountId={me?.id||'guest'} desktop={!!globalThis.window?.__TAURI_INTERNALS__}/></Suspense>}
        {page==='advanced'&&<Suspense fallback={<div className="pp-feature-loading" role="status"><Spinner label="Opening API Workbench…"/></div>}><AdvancedWorkbench key={`${collectionWorkbench.scopeKey}:${activeEnvId}:${envScope}`} environments={currentEnvironments} activeEnvId={activeEnvId} isCurrent={()=>collectionWorkbench.scopeRef.current===compareScope&&currentTokenRef.current===token} activeResponse={result} activeUrl={result?.requestSnapshot?.url||''} captures={captures} onCapture={(side,value)=>setCompareCaptures(old=>collectionWorkbench.scopeRef.current!==compareScope?old:{...(old.scope===compareScope?old:{scope:compareScope,left:null,right:null}),[side]:value})} desktop={!!globalThis.window?.__TAURI_INTERNALS__}/></Suspense>}
        {globalThis.window?.__TAURI_INTERNALS__&&<Suspense fallback={page==='mock'?<div className="pp-feature-loading" role="status"><Spinner label="Opening Mock Server…"/></div>:null}><LocalMockWorkbench collections={localCollections} visible={page==='mock'} api={api} token={token} workspaceId={selectedWs} workspaceName={activeWorkspace?.name} currentTokenRef={currentTokenRef} selectedWorkspaceRef={selectedWorkspaceRef} onNotice={setNotice}/></Suspense>}
        {page==='settings'&&<WorkbenchSettings category={settingsCategory} onCategoryChange={setSettingsCategory} theme={theme} onThemeChange={setTheme} token={token} me={me} split={split} onSplitChange={setSplit} interceptorMode={interceptorMode} onInterceptorChange={setInterceptorMode} extensionStatus={extensionStatus} onCheckExtension={refreshExtensionStatus} onBack={()=>setPage('tester')} onOpenEnvironments={()=>{setPage('tester');openContext('environments')}} onOpenImportExport={()=>{setPage('tester');openContext('exchange')}}/>}
        <RequestTabs collectionWorkbench={collectionWorkbench} onActivateCollection={id=>{collectionWorkbench.activate(id);setPage('tester');}} store={requestWorkbenchStore} page={page} remoteAlerts={remoteAlerts} snapshot={snapshot} draftsRef={draftsRef} tabDragRef={tabDragRef} selectTab={selectTab} closeTab={closeTab} showTabContext={showTabContext} setTabMenu={setTabMenu} addTab={addTab} navigate={navigate} token={token} collectionsScope={collectionsScope} realtimeStatus={realtimeStatus} openRequestHistory={openRequestHistory}/>
        {workspaceMenu&&<div className="pp-collection-popup" role="menu" style={{'--pp-menu-x':`${workspaceMenu.x}px`,'--pp-menu-y':`${workspaceMenu.y}px`}}>
          {(workspaceMenu.type==='collection'?[
            ['newRequest','New request'],['newFolder','New folder'],['organizeFolders','Move folder…'],['organizeCollection','Move collection…'],['runCollection','Run collection'],['variables','Variables'],['documentation','Documentation'],['renameCollection','Rename'],['duplicateCollection','Duplicate collection'],['sortCollection','Sort by name'],['exportCollection','Export collection'],['deleteCollection','Delete collection']
          ]:workspaceMenu.type==='example'?[
            ['renameExample','Rename example'],['deleteExample','Delete example']
          ]:[['versionHistory','Version history'],['documentation','Documentation'],['renameRequest','Rename'],['duplicateRequest','Duplicate'],['deleteRequest','Delete']]).map(([id,label])=>
            <MenuActionItem key={id} action={id} disabled={!canEditCloud && !['exportCollection','documentation','variables','runCollection','versionHistory'].includes(id)} danger={id.startsWith('delete')} onClick={()=>{if(id==='organizeCollection'){
              window.dispatchEvent(new CustomEvent('pakpost:collection-organizer',
                {detail:{scope:'workspace',workspaceId:selectedWs,collectionId:workspaceMenu.collectionId}}));
              setWorkspaceMenu(null);
            }else if(id==='organizeFolders'){
              window.dispatchEvent(new CustomEvent('pakpost:cloud-folder-organizer',
                {detail:{workspaceId:selectedWs,collectionId:workspaceMenu.collectionId}}));
              setWorkspaceMenu(null);
            }else handleWorkspaceMenu(id,workspaceMenu);}}>{label}</MenuActionItem>)}
        </div>}
        {tabMenu&&<div className="pp-tab-context" role="menu" style={{'--pp-menu-x':`${tabMenu.x}px`,'--pp-menu-y':`${tabMenu.y}px`}} onContextMenu={e=>e.preventDefault()}>
          <button role="menuitem" onClick={()=>performTabAction('pin',tabMenu.id)}>{tabMenuPinned(tabMenu.id)?'Unpin tab':'Pin tab'}</button>
          {!tabMenuCollection&&<>
          <button role="menuitem" onClick={()=>performTabAction('duplicate',tabMenu.id)}><Copy size={14}/> Duplicate tab</button>
          <button role="menuitem" onClick={()=>performTabAction('releaseResponses',tabMenu.id)}><Eraser size={14}/> Release inactive responses</button>
          <button role="menuitem" onClick={()=>{selectTab(tabMenu.id);setTabMenu(null);setTimeout(()=>openSaveAs(),0);}}><Save size={14}/> Save as new request</button>
          </>}

          <div className="pp-context-divider"/>
          <button role="menuitem" onClick={()=>performTabAction('close',tabMenu.id)}><X size={14}/> Close tab</button>
          <button role="menuitem" disabled={!canCloseOtherTabs} onClick={()=>performTabAction('others',tabMenu.id)}><Layers3 size={14}/> Close other tabs</button>
          <button role="menuitem" disabled={!canCloseRightTabs} onClick={()=>performTabAction('right',tabMenu.id)}><ArrowRight size={14}/> Close tabs to the right</button>
        </div>}

        {page==='tester'&&!collectionActive&&remoteAlerts[activeTabId]&&<div className="pp-conflict-conflict-banner" role="status">
          <AlertTriangle size={17}/><span><strong>{remoteAlerts[activeTabId].kind==='deleted'?'Cloud request deleted or moved':'A newer Cloud version is available'}</strong><small>Your current draft was not overwritten. Review before saving.</small></span>
          <button type="button" onClick={()=>showConflictDialog(activeTabId)}>Review / Resync</button>
        </div>}
        {collectionWorkbench.tabs.map(tab=>{
          const history=tab.target.kind==='history';
          const historyEntry=history?findHistoryEntry(recent,tab.target.historyId):null;
          return <Suspense key={tab.id} fallback={collectionActive&&collectionWorkbench.activeId===tab.id?<div className="pp-feature-loading"><Spinner label={history?'Opening history…':tab.target.kind==='example'?'Opening example…':'Opening collection settings…'}/></div>:null}>
          {(history||tab.target.kind==='example')?(collectionActive&&collectionWorkbench.activeId===tab.id?<ExampleWorkbenchPanel target={tab.target} key={history?`${tab.id}:${!!historyEntry?.payload}`:tab.id} historyEntry={historyEntry} onOpenHistoryDraft={history&&canOpenHistoryDraft&&historyDraft(historyEntry)?()=>requestHistoryDraft(tab.target.historyId):undefined} theme={theme} isDark={isDarkAppearance(theme)} TextEditor={TextEditor} ResponsePane={ResponsePane} RetroSelect={RetroSelect} split={effectiveSplit} wideLayout={wideLayout} setSplit={setSplit} splitPercent={splitPercent} setSplitPercent={setSplitPercent} responseMode={responseMode} setResponseMode={setResponseMode} panesRef={panesRef} draggingRef={draggingRef} onSplitterMove={onSplitterMove} onSplitterEnd={onSplitterEnd} onNotice={setNotice}/>:null):<CollectionWorkbenchPanel tab={tab} active={collectionActive&&collectionWorkbench.activeId===tab.id}
            context={collectionPanelContext} onReport={collectionWorkbench.report} onClose={closeTab}/>}
        </Suspense>;})}
        {historyDraftReady&&<HistoryDraftDialog entry={pendingHistoryEntry} onClose={()=>setHistoryDraftPrompt(null)} onConfirm={confirmHistoryDraft}/>}
        {page === 'tester' ? !collectionActive&&<RequestWorkbench key={`${me?.id||'guest'}:${selectedWs||'local'}:${activeTabId}`} responseMode={responseMode} setResponseMode={setResponseMode} {...{        AUTH_OPTIONS, ChevronRight, Code2, Columns2, History, KeyValueEditor,
        LayoutPanelTop, Link2, METHODS, Pencil, RequestBody, ResponsePane,
        RetroSelect, Save, ScriptEditor, Send, ShieldCheck, Suspense,
        TextEditor, VariableAwareInput, VariableUrlInput, activeRequestName, activeTabId, apiKeyIn,
        apiKeyName, apiKeyValue, authType, basicPassword, basicUsername, bearerToken,
        beautifyBody, beautifyResult, beginRequestRename, binaryFile, body, busyAction,
        canEditCloud, cancelRequestRename, draggingRef, editingRequestName, finishRequestRename, formFields,
        format, headerCount, importCurlIntoCurrent, isCurl, isDarkAppearance, isReadOnlyCloudTab,
        loading, method, onSplitterEnd, onSplitterMove, openSaveAs, openSaveExampleDialog,
        openTabs, panesRef, params, postScript, preScript, reqTab,
        requestNameInputRef, resTab, resetSandboxRequest, responseExamples, responsePretty, prettyResponse,
        result, rows, saveCurrent, scriptDiagnostic, scriptError,
        scriptJump, scriptLog, scriptTests, selectFormat, selectedWs, sendRequest, cancelRequest, canCancelRequest,
        setApiKeyIn, setApiKeyName, setApiKeyValue, setAuthType, setBasicPassword, setBasicUsername,
        setBearerToken, setBinaryFile, setBody, setCurrentRequestName, setFormFields, setMethod,
        setNotice, setOpenTabs, setParams, setPostScript, setPreScript, setReqTab,
        setResTab, setResponsePretty, setRows, setScriptDiagnostic, setScriptError, setScriptJump,
        setSplit, setUrl, split: effectiveSplit, wideLayout, splitPercent, setSplitPercent, theme, url,
        variableUi,interceptorMode,}}/> : page === 'workspace' ? <Suspense fallback={<div className="pp-feature-loading" role="status"><Spinner label="Opening Workspace…"/></div>}><WorkspaceManager
  data={{
    activeWorkspace, workspaces, canCreateWorkspace, newWs, token,
    busyAction, selectedWs, wsTab, canEditCloud, newCollection,
    collections, selectedCol, savedRequests,
    canManageMembers, showMemberAdd, inviteOpen, workspaceMemberStats, newMember,
    newMemberRoles, assignableRoles, inviteEmail, inviteRoles, invitationBusy,
    invitationRows, invitationError, memberSearch, memberRoleFilter, visibleWorkspaceMembers,
    me, canAssignRoles, expandedMemberAccess, editingMemberId, editingMemberRoles,
  }}
  actions={{
    setPage, doAction, setNewWs, loadWorkspaces, setSelectedWs,
    setNotice, setWsTab, setNewCollection, setCollections, setSelectedCol,
    loadSavedRequest, setSavedRequests, openProtocolWorkspace:(protocol,collectionId)=>{updateStorageScope(STORAGE_WORKSPACE);setProtocolContextRequest({view:'collections',page:protocol,collectionId,workspaceId:selectedWs});setPage(protocol);}, setShowMemberAdd, setInviteOpen, setNewMember,
    setNewMemberRoles, setMembers, inviteMember, setInviteEmail, setInviteRoles,
    actOnInvitation, setMemberSearch, setMemberRoleFilter, setExpandedMemberAccess, setEditingMemberId,
    setEditingMemberRoles, removeWorkspaceMember,
  }}
  refs={{
    selectedWorkspaceRef, currentTokenRef,
  }}
/></Suspense> : null}
      </main>
    </div>
    {runnerTarget && <div className="pp-aw-runner-dock" hidden={consoleOpen||runnerMinimized}>
      <Suspense fallback={<div className="pp-adaptive-console-loading" role="status"><Spinner label="Opening Collection Runner…"/></div>}>
        <CollectionRunner key={`${runnerTarget.scope}:${runnerTarget.workspaceId||''}:${runnerTarget.collectionId}`}
          target={runnerTarget} requests={runnerTarget.requests} environmentVariables={runnerTarget.environmentVariables}
          collectionVariables={runnerTarget.collectionVariables} onClose={closeRunner}
          vaultAccess={networkSession.vaultAccess(runnerTarget)}
          cookieAccess={networkSession.supported?networkSession.cookieAccess(runnerTarget):undefined}
          send={(command,signal)=>{
            if(runnerTarget.transport!==networkSession.mode)throw Error('Interceptor changed. Reopen Collection Runner.');
            return networkSession.send(command,async prepared=>{
              if(signal?.aborted)throw Error('Script request cancelled');
              const response=await (runnerTarget.transport==='proxy'
                ?api('/api/proxy/send','POST',prepared,'',{signal})
                :dispatchRequest(prepared,runnerTarget.transport,{signal}));
              if(signal?.aborted)throw Error('Script request cancelled');
              return response;
            },runnerTarget);
          }}/>
      </Suspense>
    </div>}
    {consoleOpen && <Suspense fallback={<div className="pp-adaptive-console-loading" role="status"><Spinner label="Opening Console…"/></div>}>
      <PakpostConsole events={consoleEvents} onClose={()=>setConsoleOpen(false)} onClear={clearConsoleEvents} onNavigate={navigateConsoleEvent}/>
    </Suspense>}
    <footer className="pp-global-footer"><div className="pp-bottom-tools">
      <WorkbenchButton icon={Terminal} active={consoleOpen} aria-label="Toggle PakPost Console" aria-expanded={consoleOpen} onClick={()=>setConsoleOpen(v=>!v)}>Console</WorkbenchButton>
      <WorkbenchButton icon={Play} active={!!runnerTarget&&!consoleOpen&&!runnerMinimized} aria-expanded={!!runnerTarget&&!consoleOpen&&!runnerMinimized} disabled={runnerLoading} onClick={()=>{if(!runnerTarget){openRunnerForCurrentCollection();return;}if(consoleOpen){setRunnerMinimized(false);setConsoleOpen(false);}else setRunnerMinimized(v=>!v);}} title="Open Collection Runner">{runnerLoading?'Loading…':'Runner'}</WorkbenchButton>
      <WorkbenchButton icon={Cookie} active={cookieSession===networkSession} aria-expanded={cookieSession===networkSession} onClick={()=>setCookieSession(cookieSession===networkSession?null:networkSession)} title="Manage session cookies">Cookies</WorkbenchButton>
      <WorkbenchButton icon={KeyRound} active={vaultSession===networkSession} onClick={()=>setVaultSession(vaultSession===networkSession?null:networkSession)} title="Manage session-only script secrets">Vault</WorkbenchButton>
      <span className="pp-bottom-brand">PakPost</span>
    </div><span className="pp-footer-center">{interceptorMode==='native'?'Desktop Native · Direct from this computer':interceptorMode==='proxy'?'Secure proxy · Private networks blocked':interceptorMode==='extension'?'Browser extension · Destination access managed in popup':'Browser · CORS restrictions apply'}</span><span>UTF-8 <span className="pp-footer-divider">·</span> {effectiveSplit === 'horizontal' ? 'Stacked' : 'Side-by-side'}</span></footer>
      {cookieSession===networkSession&&<Suspense fallback={null}><CookieManager session={networkSession} onClose={()=>setCookieSession(null)}/></Suspense>}
      {vaultSession===networkSession&&<Suspense fallback={null}><VaultManager vault={networkSession.vault} onClose={()=>setVaultSession(null)}/></Suspense>}
      <WorkbenchOverlays model={model}/>
  </div>;
}
