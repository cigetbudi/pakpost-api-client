import {useCollectionGroup} from './CollectionGroupControls.jsx';
import {Skeleton,EmptyState} from '../../../components/ui/AsyncFeedback.jsx';
import React, {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {HistoryPayloadDialog} from '../../requests/components/HistoryPayloadDialog.jsx';
import {installExplorerPointerDrag} from '../services/explorerPointerDrag.js';
import {installExplorerKeyboard,handleExplorerDisclosure} from '../services/explorerKeyboard.js';
import {createPortal} from 'react-dom';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import { PanelLeftClose, Layers3, Settings2, LockKeyhole, ChevronRight, History, Plus, Search, ChevronsUpDown, ChevronsDownUp, FileUp, X, ChevronDown, FolderClosed, ArrowRight } from 'lucide-react';
import { RetroSelect } from '../../../components/ui/RetroSelect.jsx';
import { EnvironmentExplorer } from '../../environments/components/EnvironmentExplorer.jsx';
import { LocalCollectionsTree } from './LocalCollectionsTree.jsx';
import { CloudFolderTree, CLOUD_FOLDER_DRAG } from './CloudFolderTree.jsx';
import {activeCloudTabForCollection} from '../services/cloudActiveTab.js';
import {activeExplorerTarget} from '../services/activeExplorerTarget.js';
import { isDarkAppearance } from '../../settings/services/appearance.js';
import { canWorkspace } from '../../workspace/services/workspaceRoles.js';
import { STORAGE_LOCAL, STORAGE_WORKSPACE, cloudEndpointCount } from '../../import-export/services/storageScope.js';
import { isWorkspaceCollectionOpen, workspaceCollectionKey } from '../services/collectionExpansion.js';
import { decodeStoredHeaders } from '../../requests/services/requestMetadata.js';
import {CLOUD_SERVER_PAGING_THRESHOLD} from '../services/cloudRenderBudget.js';
import {readExplorerRendering} from '../../settings/services/explorerRendering.js';
import {isFolderDrag,readFolderDrag,endFolderDrag} from '../services/folderDrag.js';
import {startRequestDrag,peekRequestDrag,isRequestDrag,readRequestDrag,endRequestDrag,dragRowPlacement} from '../services/requestDrag.js';
import {startCollectionDrag,isCollectionDrag,readCollectionDrag,endCollectionDrag,collectionDropPosition} from '../services/collectionHierarchy.js';
import { statusTone } from '../../requests/services/responseExamples.js';
import {useCollectionExplorerOrganizer} from '../hooks/useCollectionExplorerOrganizer.js';

// Only the visible explorer mounts. Code generator and import/export panels are
// still supplied lazily by the workbench; this module never fetches user data.
function WorkbenchExplorerContent({ data, actions, refs, deferred }) {
  const { explorerTab, token, envScope, selectedWs, workspaces, environmentContext } = data;
  const { currentEnvironments, activeEnvId, activeWorkspace, selfMember, theme, openTabs } = data;
  const { activeTabId, localEnvironments, localCollections, recent, activeCollectionTarget=null } = data;
  const [historyEntry,setHistoryEntry]=useState(null);
  useEffect(()=>{if(historyEntry&&(explorerTab!=='history'||!recent.includes(historyEntry)))setHistoryEntry(null);},[recent,historyEntry,explorerTab]);
  const activeRequestTabId=activeCollectionTarget?null:activeTabId;
  const activeRequestTab=openTabs.find(t=>t.id===activeRequestTabId);
  const localActive=activeExplorerTarget(activeRequestTab,activeCollectionTarget,'local');
  const cloudActive=activeExplorerTarget(activeRequestTab,activeCollectionTarget,'workspace',selectedWs);
  const { collectionsScope, explorerSearch, collectionSort, busyAction, canEditCloud, creatingLocalCollection } = data;
  const { localCollectionName, storageScope, collections, visibleLocalCollections, localExpandAllSignal, revealLocalDraft } = data;
  const { visibleCollections, expandedCollections, selectedCol, workspaceRequestLists, WORKSPACE_DRAG, workspaceSorted } = data;
  const { expandedWorkspaceExamples } = data;
  const { setSidebarCollapsed, setSelectedWs, navigate, setAuthMode, setAuthOpen, setActiveEnvId, setExpandedCollections } = actions;
  const { persistEnvironment, createEnvironment, deleteEnvironment, duplicateEnvironment, openExportChoice, importEnvironmentFile } = actions;
  const { codePreviewRequest, buildCodeRequest, snapshot, importRequestsAndEnvironments, setNotice, loadRequest } = actions;
  const { setExplorerSearch, setCollectionSort, expandOrCollapseAllCollections, openCollectionImport } = actions;
  const { setCreatingLocalCollection, createExplorerCollection, setLocalCollectionName, openLocalRequest, openLocalExample, handleLocalMenu } = actions;
  const { moveLocalRequest, moveLocalFolder, moveLocalCollection, moveWorkspaceCollection,
    moveWorkspaceFolder, reorderWorkspaceRequest, selectTab, moveWorkspaceRequest, moveWorkspaceRequests, showWorkspaceMenu,
    toggleWorkspaceCollectionById, createCollectionDraft, handleWorkspaceMenu, refreshCloudCollection } = actions;
  const { setExpandedWorkspaceExamples, loadSavedRequest, openWorkspaceExample } = actions;
  const { draftsRef } = refs;
  const { CodeSidebar, ImportExportSidebar } = deferred;
  // Request index records are immutable in React. Cache parsed response-example
  // metadata per record, not per entire Collection (which would defeat paging).
  // Weak keys are garbage-collected when a Workspace or Collection is replaced.
  const {
    collectionOrganizer,setCollectionOrganizer,organizeDestination,setOrganizeDestination,
    collectionDropTarget,setCollectionDropTarget,requestDropTarget,setRequestDropTarget,
    dragging,setDragging,localMove,cloudMove,cloudNodes,organizationList,chosen,
    organizationOptions,organize,
  } = useCollectionExplorerOrganizer({
    selectedWs,collectionSort,setCollectionSort,collections,localCollections,
    explorerSearch,expandedCollections,selectedCol,workspaceRequestLists,
    canEditCloud,setExpandedCollections,moveLocalCollection,moveWorkspaceCollection,
  });
  const cloudGroup=useCollectionGroup({collections,visibleIds:cloudNodes.map(n=>n.collection.id),scopeKey:`${selectedWs}:${collectionsScope}:${explorerSearch}:${explorerTab}`,enabled:!!token&&canEditCloud&&collectionsScope===STORAGE_WORKSPACE&&explorerTab==='collections',onApply:async operation=>{if(operation.action==='move')setCollectionSort('manual');return moveWorkspaceCollection({...operation,workspaceId:selectedWs});},onNotice:setNotice});
  const denseCloudTree=collectionsScope===STORAGE_WORKSPACE&&cloudNodes.reduce((count,{collection:col})=>
    count+(isWorkspaceCollectionOpen(expandedCollections,selectedWs,col.id,selectedCol)
      ? (Number(col.requestCount)||workspaceRequestLists[workspaceCollectionKey(selectedWs,col.id)]?.length||0):0),0)>=400;
  const explorerRef = useRef(null);
  useEffect(() => explorerTab === 'collections' ? installExplorerPointerDrag(explorerRef.current) : undefined, [explorerTab,collectionsScope,selectedWs]);
  useEffect(() => explorerTab === 'collections' ? installExplorerKeyboard(explorerRef.current) : undefined, [explorerTab,collectionsScope,selectedWs]);
  const requestMetadata = useRef(new WeakMap());
  const readRequestMetadata = request => {
    const cached = requestMetadata.current.get(request);
    if (cached?.raw === request.headersJson) return cached.value;
    const value = decodeStoredHeaders(request.headersJson);
    requestMetadata.current.set(request,{raw:request.headersJson,value});
    return value;
  };

  return (
<>
<aside ref={explorerRef} className={`pp-explorer${denseCloudTree?' pp-dense-tree':''}`}>
        <div className="pp-explorer-title"><strong>{explorerTab === 'collections' ? 'Collections' : explorerTab === 'history' ? 'History' : explorerTab === 'code' ? 'Generate Code' : explorerTab === 'exchange' ? 'Import / Export' : 'Environments'}</strong><button title="Collapse sidebar" onClick={() => setSidebarCollapsed(true)}><PanelLeftClose size={16}/></button></div>
        {explorerTab === 'environments' ? <>
          {token&&envScope===STORAGE_WORKSPACE&&<div className="pp-compact-workspace"><Layers3 size={15}/><span>Workspace</span><RetroSelect ariaLabel="Switch environment workspace" title="Switch workspace" value={selectedWs} onChange={setSelectedWs} options={workspaces.map(w=>({value:w.id,label:w.name}))}/><button type="button" title="Manage workspace" aria-label="Manage workspace" onClick={()=>navigate('workspace')}><Settings2 size={15}/></button></div>}
          {!token&&<button className="pp-link-row pp-login-hint" onClick={()=>{setAuthMode('login');setAuthOpen(true)}}><LockKeyhole size={14}/> Sign in to access Cloud environments <ChevronRight size={13}/></button>}
          <EnvironmentExplorer key={environmentContext||'cloud-pending'} items={currentEnvironments} selected={activeEnvId} onSelect={setActiveEnvId} onSave={persistEnvironment} onCreate={createEnvironment} onDelete={deleteEnvironment} onDuplicate={duplicateEnvironment} onExport={environment=>openExportChoice({kind:'environment',name:environment.name,environment})} onImportFile={importEnvironmentFile} authenticated={!!token} workspaceName={activeWorkspace?.name||''} readOnly={envScope===STORAGE_WORKSPACE&&!canWorkspace(selfMember,'environment.write')} onLogin={()=>{setAuthMode('login');setAuthOpen(true)}} scope={envScope===STORAGE_WORKSPACE?`Cloud · ${activeWorkspace?.name||'Choose workspace'}`:'Local · Browser'}/>
        </> : explorerTab === 'code' ? <CodeSidebar request={codePreviewRequest()} buildResolved={buildCodeRequest} theme={isDarkAppearance(theme)?'dark':'light'}/> : explorerTab === 'exchange' ?
          <ImportExportSidebar requests={openTabs.map(t=>({...draftsRef.current[t.id],...(t.id===activeTabId?snapshot():{}),name:t.name}))}
            environments={localEnvironments} localCollections={localCollections} canEditCloud={canEditCloud} canEditEnvironments={canWorkspace(selfMember,'environment.write')} cloudCollections={collections} cloudEnvironments={envScope===STORAGE_WORKSPACE?currentEnvironments:[]} onCloudExport={openExportChoice} onImport={importRequestsAndEnvironments} onMessage={setNotice} authenticated={!!token} workspaceName={activeWorkspace?.name||''} onLogin={()=>{setAuthMode('login');setAuthOpen(true)}} theme={isDarkAppearance(theme)?'dark':'light'}/> : explorerTab === 'history' ? <>
          <div className="pp-side-subhead"><span>RECENT REQUESTS</span><span>{recent.length}</span></div>
          {recent.length ? <div className="pp-side-scroll">{recent.map((r, i) => <button key={`${i}-${r.url}`} className="pp-history-item" onClick={() => setHistoryEntry(r)}><span className={`pp-http-label ${r.method.toLowerCase()}`}>{r.method}</span><span className="pp-history-main"><strong>{(() => { try { return new URL(r.url).pathname || '/'; } catch { return r.url; } })()}</strong><small>{r.url}</small></span><span className={r.status < 400 ? 'pp-history-ok' : 'pp-history-bad'}>{r.status}</span></button>)}</div> : <div className="pp-explorer-empty"><History size={23}/><strong>No history yet</strong><span>Requests you send during this session will appear here.</span></div>}
          {historyEntry&&recent.includes(historyEntry)&&<HistoryPayloadDialog entry={historyEntry} onClose={()=>setHistoryEntry(null)}/>}
        </> : <>
          {token&&collectionsScope===STORAGE_WORKSPACE&&<div className="pp-compact-workspace"><Layers3 size={15}/><span>Workspace</span><RetroSelect ariaLabel="Switch workspace" title="Switch workspace" value={selectedWs} onChange={setSelectedWs} options={workspaces.map(w=>({value:w.id,label:w.name}))}/><button type="button" title="Manage workspace" aria-label="Manage workspace" onClick={()=>navigate('workspace')}><Settings2 size={15}/></button></div>}
          <div className="pp-collections-toolbar">
            <div className="pp-explorer-search"><Search size={14}/><input placeholder="Search collections" aria-label="Search collections" value={explorerSearch} onChange={e => setExplorerSearch(e.target.value)}/></div>
            <div className="pp-collections-toolbar-row">
              <RetroSelect ariaLabel="Sort all collections" title="Sort collections" value={collectionSort} onChange={setCollectionSort} options={[{value:'manual',label:'Manual order'},{value:'name-asc',label:'Name A–Z'},{value:'name-desc',label:'Name Z–A'},{value:'newest',label:'Recently updated'}]}/>
              <div className="pp-collection-expand-controls" role="group" aria-label="Expand or collapse collections">
                <button type="button" aria-label="Expand all collections and folders" title="Expand all" onClick={()=>expandOrCollapseAllCollections(true)}><ChevronsUpDown size={15}/></button>
                <button type="button" aria-label="Collapse all collections and folders" title="Collapse all" onClick={()=>expandOrCollapseAllCollections(false)}><ChevronsDownUp size={15}/></button>
              </div>
              <button type="button" className="pp-env-import-action" title="Import collection" onClick={openCollectionImport}><FileUp size={15}/> Import</button>
              <button type="button" className="pp-env-primary" title="New collection" disabled={busyAction||(collectionsScope===STORAGE_WORKSPACE&&!canEditCloud)} onClick={()=>setCreatingLocalCollection(true)}><Plus size={15}/> New</button>
            </div>
          </div>
          {creatingLocalCollection&&<form className="pp-local-create" onSubmit={createExplorerCollection}><input autoFocus maxLength={120} value={localCollectionName} onChange={e=>setLocalCollectionName(e.target.value)} placeholder={storageScope===STORAGE_WORKSPACE?'Cloud collection name':'Local collection name'}/><button type="submit" disabled={busyAction} title="Create collection">Add</button><button type="button" onClick={()=>setCreatingLocalCollection(false)} title="Cancel"><X size={13}/></button></form>}
          <div className="pp-side-subhead"><span>COLLECTIONS</span><span>{collectionsScope===STORAGE_LOCAL?localCollections.length:collections.length}</span></div>
          <div className="pp-side-scroll">
            {collectionsScope===STORAGE_LOCAL&&localCollections.length>0&&<>
              <LocalCollectionsTree activeTarget={localActive} onNotice={setNotice} collections={localCollections} collectionSort={collectionSort} search={explorerSearch} onOpen={openLocalRequest} onOpenExample={openLocalExample} onAction={operation=>{if(operation.action==='moveCollectionGroup')setCollectionSort('manual');return handleLocalMenu(operation);}} onMove={moveLocalRequest} onMoveFolder={moveLocalFolder} onMoveCollection={localMove}
                onOrganizeCollection={sourceId=>{setCollectionOrganizer({scope:'local',sourceId});setOrganizeDestination('root:');}} expandAllSignal={localExpandAllSignal} revealDraft={revealLocalDraft} pendingTabs={openTabs.filter(t=>t.source?.pending&&t.source.scope==='local')} onOpenPending={selectTab}/>
            </>}
            {token && collectionsScope===STORAGE_WORKSPACE ? <>
              {cloudGroup.controls}
              {canEditCloud&&dragging&&<div className={`pp-collection-root-zone ${collectionDropTarget==='root-zone'?'pp-folder-drop-target':''}`} role="region" aria-label="Move collection or folder to Cloud root"
                onDragOver={e=>{if(isCollectionDrag(e.dataTransfer)||isFolderDrag(e.dataTransfer,CLOUD_FOLDER_DRAG)){
                  e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setCollectionDropTarget('root-zone');
                }}}
                onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setCollectionDropTarget(old=>old==='root-zone'?'':old);}}
                onDrop={e=>{
                  e.preventDefault();e.stopPropagation();setCollectionDropTarget('');
                  const collection=readCollectionDrag(e.dataTransfer);
                  if(collection?.scope==='workspace'&&collection.workspaceId===selectedWs){
                    endCollectionDrag();if(collection.collectionIds?.length>1)cloudGroup.apply({action:'move',ids:collection.collectionIds,targetId:null,placement:'root'});else cloudMove(collection.collectionId,null,'root');return;
                  }
                  const folder=readFolderDrag(e.dataTransfer,CLOUD_FOLDER_DRAG);
                  if(folder?.workspaceId===selectedWs){
                    endFolderDrag();moveWorkspaceFolder({...folder,targetCollectionId:folder.collectionId,targetParentId:null});
                  }
                }}>
                Drop a collection or folder here to move it to root
              </div>}
              {cloudNodes.map(({collection:c,depth}) => {
                const opened=isWorkspaceCollectionOpen(expandedCollections,selectedWs,c.id,selectedCol);
                const requestKey=workspaceCollectionKey(selectedWs,c.id);
                const paged=Number(c.requestCount)>CLOUD_SERVER_PAGING_THRESHOLD;
                const requests=paged?[]:(workspaceRequestLists[requestKey]||[]);
                const endpointCount=paged?Number(c.requestCount)||0:cloudEndpointCount(c,workspaceRequestLists,requestKey);
                const activeCloud=activeCloudTabForCollection(openTabs,activeRequestTabId,selectedWs,c.id);
                return <div key={c.id}>
                <div className={`pp-tree-item-container ${collectionDropTarget===`${c.id}:inside`||collectionDropTarget===`${c.id}:receive`?'pp-collection-drop-target':''} ${collectionDropTarget===`${c.id}:before`?'pp-collection-drop-before':''} ${collectionDropTarget===`${c.id}:after`?'pp-collection-drop-after':''}`} style={{'--pp-tree-depth':depth}}
                  draggable={canEditCloud}
                  onDragStart={e=>{cloudGroup.start(e,c.id,{scope:'workspace',workspaceId:selectedWs});}}
                  onDragEnd={()=>{endCollectionDrag();setCollectionDropTarget('');}}
                  onDragOver={e=>{if(canEditCloud&&isCollectionDrag(e.dataTransfer)){
                    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
                    setCollectionDropTarget(`${c.id}:${collectionDropPosition(e,{collections,targetId:c.id})}`);
                  }else if(canEditCloud&&(isRequestDrag(e.dataTransfer,WORKSPACE_DRAG)||isFolderDrag(e.dataTransfer,CLOUD_FOLDER_DRAG))){
                    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setCollectionDropTarget(`${c.id}:receive`);
                  }}}
                  onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setCollectionDropTarget(old=>old.startsWith(`${c.id}:`)?'':old);}}
                  onDrop={e=>{
                    if(!canEditCloud)return;
                    setCollectionDropTarget('');
                    const drag=readCollectionDrag(e.dataTransfer);
                    if(drag){e.preventDefault();e.stopPropagation();
                      const placement=collectionDropPosition(e,{collections,targetId:c.id,sourceId:drag.collectionId});
                      endCollectionDrag();setCollectionDropTarget('');
                      if(drag.scope==='workspace'&&drag.workspaceId===selectedWs)
                        {if(drag.collectionIds?.length>1)cloudGroup.apply({action:'move',ids:drag.collectionIds,targetId:c.id,placement});else cloudMove(drag.collectionId,c.id,placement);}
                      return;
                    }
                    if(isFolderDrag(e.dataTransfer,CLOUD_FOLDER_DRAG)){
                      e.preventDefault();e.stopPropagation();
                      const item=readFolderDrag(e.dataTransfer,CLOUD_FOLDER_DRAG);
                      endFolderDrag();if(!item)return;
                      if(item.workspaceId!==selectedWs){setNotice('Folders cannot move across workspaces');return;}
                      if(item.collectionId!==c.id)
                        moveWorkspaceFolder({...item,targetCollectionId:c.id,targetParentId:null});
                      else window.dispatchEvent(new CustomEvent('pakpost:cloud-folder-drop-root',
                        {detail:{collectionId:c.id,folderId:item.folderId}}));
                      return;
                    }
                    moveWorkspaceRequest(e,c.id);
                  }}>
                  <button type="button" draggable={canEditCloud}
                    onDragStart={e=>{cloudGroup.start(e,c.id,{scope:'workspace',workspaceId:selectedWs});}}
                    aria-expanded={opened} {...cloudGroup.row(c.id)} data-pp-active-collection={cloudActive.collectionId===c.id?'true':undefined} className={`pp-tree-row pp-cloud-collection-row pp-explorer-tree-row`} onContextMenu={e=>showWorkspaceMenu(e,{type:'collection',collectionId:c.id,name:c.name})} title={`${c.name} · Click to expand/collapse; double-click for settings. Drag to reorder or nest`} onClick={e=>{if(e.target.closest?.('[data-collection-disclosure]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){if(e.detail<2)toggleWorkspaceCollectionById(c.id);return;}if(cloudGroup.choose(e,c.id)&&e.detail<2)toggleWorkspaceCollectionById(c.id);}} onDoubleClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.target.closest?.('[data-collection-disclosure]'))handleWorkspaceMenu('variables',{type:'collection',collectionId:c.id,name:c.name});}} onKeyDown={e=>{cloudGroup.keys(e,c.id);if(e.defaultPrevented)return;handleExplorerDisclosure(e,opened,()=>toggleWorkspaceCollectionById(c.id));}}>
                    <span data-collection-disclosure className="pp-collection-disclosure" aria-hidden="true" title={opened?'Collapse collection':'Expand collection'}>{opened ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</span>
                    <FolderClosed className="pp-cloud-folder-icon" size={15}/><span>{c.name}</span><small className="pp-cloud-endpoint-count" title={`${endpointCount} saved endpoints`} aria-label={`${endpointCount} saved endpoints`}>{endpointCount}</small>
                  </button>
                  <div className="pp-tree-actions">
                    <button className="pp-tree-action" type="button" title={canEditCloud?"New request in collection":"Cannot save Cloud requests with this role"} disabled={!canEditCloud} aria-label={`New request in ${c.name}`} onClick={e=>{e.stopPropagation();createCollectionDraft('workspace',c.id)}}><Plus size={15}/></button>
                    <button className="pp-tree-action" type="button" title="Collection actions" aria-label={`Actions for ${c.name}`} onClick={e=>showWorkspaceMenu(e,{type:'collection',collectionId:c.id,name:c.name})}><Settings2 size={14}/></button>
                  </div>
                </div>
                <div className={`pp-collection-motion ${opened?'is-open':''}`} aria-hidden={!opened} inert={!opened}><div className="pp-collection-motion-inner">
                <CloudFolderTree workspaceId={selectedWs} collectionId={c.id} token={token} open={opened} requests={requests}
                  expandAllSignal={localExpandAllSignal}
                  collections={collections} onMoveFolder={moveWorkspaceFolder}
                  onExportFolder={folder=>handleWorkspaceMenu('exportFolder',{type:'folder',collectionId:c.id,folderId:folder.id,name:folder.name})}
                  onDeleteExamples={(row,ids)=>handleWorkspaceMenu('deleteExample',{type:'example',collectionId:c.id,requestId:row.id,exampleId:ids[0],exampleIds:ids,name:`${ids.length} response example${ids.length===1?'':'s'} from ${row.name}`})}
                  baseDepth={depth} paged={paged} windowNonPaged={denseCloudTree&&readExplorerRendering()==='optimized'} virtualize={!Object.entries(expandedWorkspaceExamples).some(([key,value])=>key.startsWith(`${selectedWs}:${c.id}:`)&&value)}
                  activeTabId={activeRequestTabId} activeRequestId={activeCloud.requestId}
                  search={explorerSearch} canEdit={canEditCloud} requestDrag={WORKSPACE_DRAG} sortByName={workspaceSorted[c.id]==='name'}
                  onNotice={setNotice} onCreateDraft={folderId=>createCollectionDraft('workspace',c.id,[],folderId)}
                  onMoveRequest={moveWorkspaceRequest} onMoveRequests={moveWorkspaceRequests} onRefreshRequests={()=>refreshCloudCollection(c.id)}
                  onRenameRequest={r=>handleWorkspaceMenu('renameRequest',{type:'request',collectionId:c.id,requestId:r.id,name:r.name})}
                  renderDraft={(folderId,depth)=>openTabs.filter(t=>t.source?.pending&&t.source.scope==='workspace'&&t.source.workspaceId===selectedWs&&t.source.collectionId===c.id&&
                    (t.source.folderId||null)===(folderId||null)).filter(t=>t.name.toLowerCase().includes(explorerSearch.toLowerCase()))
                    .map(t=><button key={t.id} type="button" className={`pp-tree-request pp-draft-request pp-explorer-tree-request ${t.id===activeCloud.pendingTabId?'pp-cloud-tab-active':''}`} aria-current={t.id===activeCloud.pendingTabId?'page':undefined} style={{'--pp-tree-depth':depth+1}} onClick={()=>selectTab(t.id)}>
                      <span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-http-label ${t.method.toLowerCase()}`}>{t.method}</span><span className="pp-tree-name">{t.name}</span><span className="pp-unsaved-dot"/>
                    </button>)}
                  renderRequest={(r,depth,selectionProps={})=>{
                  const meta=readRequestMetadata(r);
                  const examplesOpen=expandedWorkspaceExamples[`${selectedWs}:${c.id}:${r.id}`]??!!explorerSearch;
                  const toggleExamples=()=>setExpandedWorkspaceExamples(old=>({...old,[`${selectedWs}:${c.id}:${r.id}`]:!(old[`${selectedWs}:${c.id}:${r.id}`]??!!explorerSearch)}));
                  const tabActive=activeCloud.requestId===r.id;
                  return <React.Fragment key={r.id}><div onPointerDown={cloudGroup.clear} className={`pp-tree-item-container ${requestDropTarget===`${c.id}:${r.id}:before`?'pp-request-drop-before':''} ${requestDropTarget===`${c.id}:${r.id}:after`?'pp-request-drop-after':''}`}
                    style={{'--pp-tree-depth':depth+1}} draggable={canEditCloud}
                    onDragStart={e=>{if(!canEditCloud)return;e.stopPropagation();
                      if(selectionProps.blockBulkDrag){e.preventDefault();setNotice('Select at most 200 requests for a bulk move');return;}
                      try{
                        const ids=selectionProps.bulkDragIds;
                        const details=ids?.length>1?selectionProps.getDragDetails(ids):{};
                        startRequestDrag(e.dataTransfer,WORKSPACE_DRAG,{collectionId:c.id,folderId:r.folderId||null,requestId:r.id,workspaceId:selectedWs,requestIds:ids||undefined,...details});
                      }catch(error){e.preventDefault();setNotice(error.message);}}}
                    onDragEnd={()=>{endRequestDrag();setRequestDropTarget('');}}
                    onDragOver={e=>{
                      const drag=peekRequestDrag(WORKSPACE_DRAG);
                      if(!canEditCloud||!drag)return;
                      if(drag.requestIds?.length>1){
                        e.stopPropagation();
                        if(!drag.sameFolder||drag.collectionId!==c.id||(drag.folderId||null)!==(r.folderId||null)||drag.requestIds.includes(r.id)){setRequestDropTarget('');return;}
                      }else if(drag.collectionId!==c.id||(drag.folderId||null)!==(r.folderId||null)||drag.requestId===r.id)return;
                      e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
                      setRequestDropTarget(`${c.id}:${r.id}:${dragRowPlacement(e)}`);
                    }}
                    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setRequestDropTarget('');}}
                    onDrop={e=>{
                      const drag=readRequestDrag(e.dataTransfer,WORKSPACE_DRAG);
                      if(drag?.requestIds?.length>1){
                        e.preventDefault();e.stopPropagation();setRequestDropTarget('');endRequestDrag();
                        if(!drag.sameFolder||drag.workspaceId!==selectedWs||drag.collectionId!==c.id||(drag.folderId||null)!==(r.folderId||null)||drag.requestIds.includes(r.id)){setNotice('Choose an unselected request in the same folder');return;}
                        reorderWorkspaceRequest(c.id,drag.requestIds,r.id,dragRowPlacement(e),r.folderId||null);return;
                      }
                      if(!drag||drag.collectionId!==c.id||(drag.folderId||null)!==(r.folderId||null)||
                        drag.requestId===r.id)return;
                      e.preventDefault();e.stopPropagation();setRequestDropTarget('');endRequestDrag();
                      reorderWorkspaceRequest(c.id,drag.requestId,r.id,dragRowPlacement(e),r.folderId||null);
                    }}>
                    {!!meta.responseExamples?.length&&<button type="button" className="pp-endpoint-example-toggle pp-workspace-example-toggle" aria-expanded={examplesOpen} title={`${examplesOpen?'Hide':'Show'} ${meta.responseExamples.length} response examples`} aria-label={`${examplesOpen?'Collapse':'Expand'} examples for ${r.name}`} onClick={e=>{e.stopPropagation();e.currentTarget.parentElement?.querySelector('.pp-cloud-request-row')?.focus({preventScroll:true});toggleExamples();}}>{examplesOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>}
                    <button className={`pp-tree-request pp-cloud-request-row pp-explorer-tree-request ${tabActive?'pp-cloud-tab-active':''} ${selectionProps.className||''}`} data-cloud-select-key={selectionProps['data-cloud-select-key']} aria-pressed={selectionProps['aria-pressed']} aria-current={tabActive?'page':undefined} aria-expanded={meta.responseExamples?.length?examplesOpen:undefined} title={r.url}
                      onKeyDown={e=>handleExplorerDisclosure(e,meta.responseExamples?.length?examplesOpen:undefined,toggleExamples)}
                      onContextMenu={e=>{selectionProps.onContextMenu?.(e);showWorkspaceMenu(e,{type:'request',collectionId:c.id,requestId:r.id,name:r.name})}}
                      onClick={e=>{if(selectionProps.onClick?.(e)!==false)loadSavedRequest({...r,collectionId:c.id});}}><span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-http-label ${r.method.toLowerCase()}`}>{r.method}</span><span className="pp-tree-name">{r.name}</span></button>
                    <button className="pp-tree-action" title="Request actions" aria-label={`Actions for ${r.name}`} onClick={e=>showWorkspaceMenu(e,{type:'request',collectionId:c.id,requestId:r.id,name:r.name})}><Settings2 size={14}/></button>
                  </div>
                  {!!meta.responseExamples?.length&&<div className={`pp-collection-motion pp-example-motion ${examplesOpen?'is-open':''}`} aria-hidden={!examplesOpen} inert={!examplesOpen}><div className="pp-collection-motion-inner">{examplesOpen&&(meta.responseExamples||[]).map(example=><div key={`${r.id}:${example.id}`} className="pp-tree-item-container" style={{'--pp-tree-depth':depth+2}}>
                    <button type="button" className="pp-tree-example pp-explorer-tree-example" data-explorer-example="true" aria-pressed={!!selectionProps.exampleSelected?.(example.id)} title={example.description||example.name}
                      onPointerDown={cloudGroup.clear}
                      onKeyDown={e=>{
                        if(selectionProps.exampleKeys?.(e,example,meta.responseExamples||[]))return;
                        if(e.key!=='F2')return;
                        e.preventDefault();e.stopPropagation();
                        if(canEditCloud&&!e.repeat)handleWorkspaceMenu('renameExample',{type:'example',collectionId:c.id,requestId:r.id,exampleId:example.id,name:example.name});
                      }} onContextMenu={e=>showWorkspaceMenu(e,{type:'example',collectionId:c.id,requestId:r.id,exampleId:example.id,exampleIds:selectionProps.exampleDeleteIds?.(example.id),name:example.name})} onClick={e=>{if(selectionProps.chooseExample?.(e,example,meta.responseExamples||[])!==false)openWorkspaceExample(r,c.id,example);}}>
                      <span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-example-status ${statusTone(example.statusCode)}`}>{example.statusCode}</span><span className="pp-tree-name">{example.name}</span>
                    </button>
                    <button type="button" className="pp-tree-action" aria-label={`Actions for example ${example.name}`} onClick={e=>showWorkspaceMenu(e,{type:'example',collectionId:c.id,requestId:r.id,exampleId:example.id,exampleIds:selectionProps.exampleDeleteIds?.(example.id),name:example.name})}><Settings2 size={14}/></button>
                  </div>)}</div></div>}
                  </React.Fragment>}} />
                {opened && !paged && !Object.prototype.hasOwnProperty.call(workspaceRequestLists,workspaceCollectionKey(selectedWs,c.id)) && <Skeleton label="Loading requests…" rows={3} className="pp-ux-tree-loading"/>}
                </div></div>
              </div>})}
              {!collections.length && <EmptyState label={selectedWs?'No collections yet':'No workspace selected'} description={selectedWs?'Use New to create a collection.':'Choose or create a workspace to store Cloud collections.'}/>}
            </> : <>
              {!localCollections.length&&<div className="pp-tree-hint">No local collections yet. Create a collection or import one from a file.</div>}
              {!token&&<button className="pp-add-side pp-login-hint" onClick={() => setAuthOpen(true)}><LockKeyhole size={14}/> Sign in to access Cloud collections</button>}
            </>}
          </div>
          <div className="pp-explorer-bottom">
            {token&&collectionsScope===STORAGE_WORKSPACE ? <button onClick={() => navigate('workspace')}><Layers3 size={15}/> Workspace settings <ArrowRight size={14}/></button> : token ? <div className="pp-guest-notice"><span className="pp-guest-live"/><div><strong>Local storage</strong><small>Collections stay in this browser.</small></div></div> : <div className="pp-guest-notice"><span className="pp-guest-live"/><div><strong>You're in guest mode</strong><small>Sending requests doesn't require an account.</small></div></div>}
          </div>
        </>}
      </aside>
      {collectionOrganizer&&createPortal(<Dialog title="Move collection" subtitle="Reorder on the same level or nest a collection inside another. Its requests and folders stay unchanged." onClose={()=>setCollectionOrganizer(null)}>
        <form className="pp-folder-move-form" onSubmit={e=>{e.preventDefault();organize();}}>
          <label htmlFor="pp-collection-source">Collection to move</label>
          <select id="pp-collection-source" value={collectionOrganizer.sourceId}
            onChange={e=>{setCollectionOrganizer(old=>({...old,sourceId:e.target.value}));setOrganizeDestination('root:');}}>
            {organizationList.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <label htmlFor="pp-collection-target">Destination</label>
          <select id="pp-collection-target" value={organizeDestination} onChange={e=>setOrganizeDestination(e.target.value)}>
            {organizationOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <div className="pp-action-dialog-buttons"><button type="button" onClick={()=>setCollectionOrganizer(null)}>Cancel</button>
            <button type="submit" disabled={!chosen||collectionOrganizer.scope==='workspace'&&!canEditCloud} className="pp-modal-submit">Move collection</button>
          </div>
        </form>
      </Dialog>,document.body)}
</>
  );
}

// Explorer render boundary (scalability).
// Action factories close over the current request draft and account permissions.
// Stable forwarding keeps the latest committed action, not the first render's closure.
// Never memoize away render-time code/export snapshots.
const sameFields=(a,b)=>Object.keys(a).length===Object.keys(b).length&&
  Object.keys(a).every(key=>Object.is(a[key],b[key]));
const collectionDataKeys=[
  'explorerTab','token','envScope','selectedWs','workspaces','environmentContext',
  'activeEnvId','activeWorkspace','selfMember','theme','openTabs','activeTabId','activeCollectionTarget',
  'localCollections','collectionsScope','explorerSearch','collectionSort','busyAction',
  'canEditCloud','creatingLocalCollection','localCollectionName','storageScope','collections',
  'visibleLocalCollections','localExpandAllSignal','revealLocalDraft','visibleCollections',
  'expandedCollections','selectedCol','workspaceRequestLists','WORKSPACE_DRAG',
  'workspaceSorted','expandedWorkspaceExamples',
];
export function WorkbenchExplorer(props){
  const latest=useRef(props.actions);
  useLayoutEffect(()=>{latest.current=props.actions;},[props.actions]);
  // All actions are functions. Include the key list in the dependency so newly
  // introduced actions cannot silently disappear from the forwarding object.
  const actionKeys=Object.keys(props.actions).sort().join('|');
  const stableActions=useMemo(()=>Object.fromEntries(actionKeys.split('|').filter(Boolean)
    .map(key=>[key,(...args)=>latest.current[key](...args)])),[actionKeys]);
  // Keep the same component instance across panels (organizer, refs, etc.).
  // Only skip parent renders while both old/new views are Collections.
  return <MemoExplorer {...props} actions={props.data.explorerTab==='collections'?stableActions:props.actions}/>;
}
const MemoExplorer=React.memo(WorkbenchExplorerContent,(a,b)=>
  a.data.explorerTab==='collections'&&b.data.explorerTab==='collections'&&
  collectionDataKeys.every(key=>Object.is(a.data[key],b.data[key]))&&
  sameFields(a.refs,b.refs)&&sameFields(a.deferred,b.deferred)&&a.actions===b.actions);
