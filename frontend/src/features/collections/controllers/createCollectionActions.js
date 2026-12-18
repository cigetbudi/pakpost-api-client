import {serializeExportDocument,exportDocumentMime} from '../../import-export/services/exportDocument.js';
import {planCollectionDeletion,planCollectionMove} from '../services/collectionGroup.js';
import { createCollectionOpenActions } from './createCollectionOpenActions.js';
import { createCollectionCreationActions } from './createCollectionCreationActions.js';
import {collectionParentChain} from '../services/collectionHierarchy.js';
import {applyLocalBulk,localSourceAfterBulk,localDeletedExampleIds} from '../services/localBulkSelection.js';
import {createCollectionMoveActions} from './createCollectionMoveActions.js';
import {createCollectionExampleActions} from './createCollectionExampleActions.js';
import {createCollectionDialogActions} from './createCollectionDialogActions.js';
import {createWorkspaceCollectionMenuActions} from './createWorkspaceCollectionMenuActions.js';
// Collections workbench actions. Stateless factory: shared logic remains scoped to the mounted App.
// Dependencies are passed from the current render; no singleton store or persist middleware.
export function createCollectionActions(dependencies) {
  const {
    EMPTY_HEADER, STORAGE_WORKSPACE, WORKSPACE_DRAG, actionDialog, actionName,
    activeSource, activeTabRef, addTab, adoptSavedRevision, api,
    applyLocalAction, blankDraft, canEditCloud, currentTokenRef, selectedWorkspaceRef,
    collections, collectionsScope, decodeStoredHeaders, doAction, draftsRef,
    encodeStoredHeaders, freshRequest, getMessage, loadSavedRequest, localCollections,
    openCollectionRunner, openCollectionVariables, openDocumentation, openExportChoice, openRequestHistory,
    openTabs, openTabsRef, pendingSource, readSavedCollectionVariables, renameResponseExample,
    requestFingerprint, responseExamples, rows, sanitizeResponseExamples, savedRequests,
    selectedCol, selectedWs, setActionDialog, setActionName, setAllWorkspaceCollections,
    setCollections, setExpandedCollections, setExplorerTab, setLocalCollections, setLocalExpandAllSignal,
    setNotice, setOpenTabs, setResponseExamples, setRevealLocalDraft, setSavedRequests,
    setSelectedCol, setSidebarCollapsed, setWorkspaceCollectionDocs, setWorkspaceMenu, setWorkspaceRequestLists,
    setWorkspaceSorted, snapshot, toggleWorkspaceCollection, token, url,
    validateLibrary, workspaceCollectionKey, workspaceDocKey, workspaceRequestLists, setUndoLocalDelete,
  } = dependencies;
  const creationActions = createCollectionCreationActions(dependencies);
  const createExplorerCollection = creationActions.createExplorerCollection;
  const openCollectionImport = creationActions.openCollectionImport;
  const submitCollectionImport = creationActions.submitCollectionImport;
  // workspaceDraft comes from the Cloud menu factory below. Resolve it lazily
  // when the user opens an example, after all factories have been initialized.
  const openActions = createCollectionOpenActions(Object.assign(Object.create(dependencies), {
    workspaceDraft: (...args) => workspaceDraft(...args),
  }));
  const openBoundRequest = openActions.openBoundRequest;
  const openLocalRequest = openActions.openLocalRequest;
  const previewSavedExample = openActions.previewSavedExample;
  const openLocalExample = openActions.openLocalExample;
  const openWorkspaceExample = openActions.openWorkspaceExample;

  function downloadJson(data,filename){
      const blob=new Blob([serializeExportDocument(data,filename)],{type:exportDocumentMime(filename)});
      const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;
      anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    }

  function updateLocal(action){
      try{let removed=null;
        setLocalCollections(old=>{
          if(action.type==='deleteRequest'){
            const collection=old.find(c=>c.id===action.collectionId);
            const index=collection?.requests.findIndex(r=>r.id===action.requestId)??-1;
            if(index>=0)removed={collectionId:collection.id,index,request:structuredClone(collection.requests[index]),expires:Date.now()+30000};
          }
          return applyLocalAction(old,action);
        });
        if(removed)setUndoLocalDelete?.(removed);
        if(action.type==='deleteRequest'||action.type==='deleteCollection')setOpenTabs(ts=>ts.map(t=>t.source?.scope==='local'&&(action.type==='deleteCollection'?t.source.collectionId===action.collectionId:(t.source.collectionId===action.collectionId&&t.source.requestId===action.requestId))?{...t,source:null}:t));
        if(action.type==='renameRequest')setOpenTabs(ts=>ts.map(t=>t.source?.scope==='local'&&t.source.collectionId===action.collectionId&&t.source.requestId===action.requestId?{...t,name:action.name,savedName:action.name}:t));
        if(action.type==='deleteExample'){
          const source=activeSource();
          if(source?.scope==='local'&&source.collectionId===action.collectionId&&source.requestId===action.requestId){
            const current=sanitizeResponseExamples(responseExamples).filter(example=>example.id!==action.exampleId);
            setResponseExamples(current);
            draftsRef.current[activeTabRef.current]={...snapshot(),responseExamples:current};
          }
        }
        if(action.type==='deleteRequest'||action.type==='deleteCollection')setNotice('Deleted from local collection. Open drafts are preserved.');
      }catch(e){setNotice(getMessage(e));}
    }

  function createCollectionDraft(scope,collectionId,folderPath=[],folderId=null){
      const draft=freshRequest('New Request');
      const source=pendingSource(scope,collectionId,{
        workspaceId:scope==='workspace'?selectedWs:'',folderPath,folderId,
        pendingId:typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'
          ?crypto.randomUUID():`draft-${Date.now()}-${Math.random().toString(36).slice(2)}`
      });
      addTab(draft,source,{focusName:true});
      setExplorerTab('collections');setSidebarCollapsed(false);
      if(scope==='workspace'){
        setSelectedCol(collectionId);
        setExpandedCollections(previous=>({...previous,...Object.fromEntries(
          collectionParentChain(collections,collectionId).map(id=>[workspaceCollectionKey(selectedWs,id),true]))}));
      }else setRevealLocalDraft({collectionId,folderPath,nonce:Date.now()});
      setNotice('Draft created in collection. Save to persist it.');
    }

  function handleLocalBulk(operation){
      try{
        const previous=localCollections;
        const result=applyLocalBulk(previous,operation,applyLocalAction,validateLibrary);
        // Validate and resolve all changes before publishing any Local state.
        const updatedTabs=openTabs.map(tab=>({tab,source:localSourceAfterBulk(tab.source,previous,result.targets,operation)}));
        setLocalCollections(result.collections);
        setOpenTabs(tabs=>tabs.map(tab=>{
          const update=updatedTabs.find(item=>item.tab.id===tab.id);
          return update&&update.source!==tab.source?{...tab,source:update.source}:tab;
        }));
        if(operation.action==='bulkDelete'){
          for(const tab of openTabs){
            const ids=localDeletedExampleIds(tab.source,result.targets);
            if(!ids.size)continue;
            const active=tab.id===activeTabRef.current;
            const draft=active?snapshot():draftsRef.current[tab.id];
            if(!draft)continue;
            const examples=(draft.responseExamples||[]).filter(example=>!ids.has(example.id));
            draftsRef.current[tab.id]={...draft,responseExamples:examples};
            if(active)setResponseExamples(examples);
          }
          if(result.targets.length===1&&result.targets[0].type==='request'){
            const item=result.targets[0],collection=previous.find(c=>c.id===item.collectionId);
            const index=collection.requests.findIndex(r=>r.id===item.requestId);
            setUndoLocalDelete?.({collectionId:collection.id,index,request:structuredClone(collection.requests[index]),expires:Date.now()+30000});
          }else setUndoLocalDelete?.(null);
        }
        setNotice(operation.action==='bulkDelete'?'Selected Local items deleted. Open drafts are preserved.':'Selected Local items moved.');
        return true;
      }catch(error){setNotice(getMessage(error));return false;}
    }

  function handleLocalMenu(item){
      if(item.action==='moveCollectionGroup'||item.action==='deleteCollectionGroup'){
        try{
          const deleting=item.action==='deleteCollectionGroup';
          const ids=deleting?new Set(planCollectionDeletion(localCollections,item.ids)):null;
          const next=deleting?localCollections.filter(c=>!ids.has(c.id)):planCollectionMove(localCollections,item.ids,item.targetId,item.placement).collections;
          setLocalCollections(validateLibrary(next));
          if(deleting){setOpenTabs(tabs=>tabs.map(t=>t.source?.scope==='local'&&ids.has(t.source.collectionId)?{...t,source:null}:t));setUndoLocalDelete?.(null);}
          setNotice(deleting?'Selected Local collections deleted. Open drafts are preserved.':'Selected Local collections moved.');return true;
        }catch(error){setNotice(getMessage(error));return false;}
      }
      if(item.action==='bulkDelete'||item.action==='bulkMove')return handleLocalBulk(item);
      const {action,collectionId,requestId,folderPath}=item;
      const collection=localCollections.find(c=>c.id===collectionId);
      if(!collection)return;
      if(action==='versionHistory'){
        const tab=openTabsRef.current.find(t=>t.source?.scope==='workspace'&&t.source?.requestId===item.requestId);
        if(tab){openRequestHistory(tab.id);return;}
        const rows=workspaceRequestLists[workspaceCollectionKey(selectedWs,item.collectionId)]||savedRequests;
        const request=rows.find(x=>x.id===item.requestId);
        if(!request){setNotice('Open the Cloud request first, then select Versions.');return;}
        const source={scope:'workspace',workspaceId:selectedWs,collectionId:item.collectionId,requestId:item.requestId,revision:request.revision};
        if(request.isIndex){
          Promise.resolve(loadSavedRequest({...request,collectionId:item.collectionId}))
            .then(opened=>{if(opened)openRequestHistory(activeTabRef.current,source);});
        }else{
          loadSavedRequest({...request,collectionId:item.collectionId});
          openRequestHistory(activeTabRef.current,source);
        }
        return;
      }
      if(action==='variables'){openCollectionVariables({scope:'local',collectionId,name:collection.name});return;}
      if(action==='runCollection'){openCollectionRunner({scope:'local',collectionId,name:collection.name});return;}
      if(action==='exportFolder'){openExportChoice({kind:'collection',scope:'local',collectionId,folderPath,name:item.name});return;}
      if(action==='exportCollection'){openExportChoice({kind:'collection',scope:'local',collectionId,name:collection.name});return;}
      if(action==='documentation'){openDocumentation({scope:'local',type:requestId?'request':folderPath?.length?'folder':'collection',collectionId,requestId,folderPath,name:item.name||collection.name});return;}
      if(action==='newFolder'){
        updateLocal({...item,type:'newFolder'});
        setRevealLocalDraft({collectionId,folderPath:[...(folderPath||[]),item.name],nonce:Date.now()});return;
      }
      if(action==='newRequest'){
        createCollectionDraft('local',collectionId,folderPath||[]);
        return;
      }
      if(action==='renameExample'){
        setActionName(item.name||'');setActionDialog({scope:'local',...item});return;
      }
      const immediate={duplicateCollection:'duplicateCollection',duplicateFolder:'duplicateFolder',duplicateRequest:'duplicateRequest',sortCollection:'sortCollection',sortMethod:'sortCollection',sortFolder:'sortFolder',sortFolderMethod:'sortFolder',deleteExample:'deleteExample'};
      if(immediate[action]){updateLocal({...item,type:immediate[action],sort:action==='sortMethod'||action==='sortFolderMethod'?'method':'name'});return;}
      setActionName(item.name||'');setActionDialog({scope:'local',...item});
    }

  function expandOrCollapseAllCollections(open) {
      setLocalExpandAllSignal(previous => ({open, nonce: (previous?.nonce||0)+1,
        scope:collectionsScope, workspaceId:selectedWs,
        collectionIds:(collectionsScope===STORAGE_WORKSPACE?collections:localCollections).map(c=>c.id)}));
      if(token && selectedWs && collectionsScope===STORAGE_WORKSPACE)
        setExpandedCollections(previous => setAllWorkspaceCollections(previous,selectedWs,collections.map(c=>c.id),open));
    }

  function toggleWorkspaceCollectionById(id) {
      setExpandedCollections(previous => toggleWorkspaceCollection(previous,selectedWs,id,selectedCol));
      setSelectedCol(id);
    }

  async function refreshCloudCollection(collectionId) {
      const workspaceId=selectedWs,auth=token;
      const valid=()=>selectedWorkspaceRef.current===workspaceId&&currentTokenRef.current===auth;
      const base=`/api/workspaces/${workspaceId}/collections`;
      if(!valid())return;
      try {
        const collection=collections.find(item=>item.id===collectionId);
        if(Number(collection?.requestCount)>800){
          window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',
            {detail:{workspaceId,collectionId}}));
          const fresh=await api(base,'GET',undefined,auth);
          if(valid())setCollections(fresh);
          return;
        }
        const latest=await api(`${base}/${collectionId}/requests/index`,'GET',undefined,auth);
        if(!valid())return;
        const current=workspaceRequestLists[workspaceCollectionKey(workspaceId,collectionId)]||[];
        const retained=new Set(latest.map(r=>r.id));
        const removed=new Set(current.filter(r=>!retained.has(r.id)).map(r=>r.id));
        // Detach deleted saved sources, preserve the editor's unsaved contents.
        if(removed.size)setOpenTabs(tabs=>tabs.map(tab=>tab.source?.scope==='workspace'&&
          tab.source.workspaceId===workspaceId&&tab.source.collectionId===collectionId&&
          removed.has(tab.source.requestId)?{...tab,source:null}:tab));
        setWorkspaceRequestLists(prev=>({...prev,[workspaceCollectionKey(workspaceId,collectionId)]:latest}));
        if(selectedCol===collectionId)setSavedRequests(latest);
        const fresh=await api(base,'GET',undefined,auth);
        if(valid())setCollections(fresh);
      }catch(error){if(valid())setNotice(getMessage(error));}
    }

  const {
    invalidateWorkspaceRequestLists,
    moveLocalRequest, moveLocalFolder, moveLocalCollection,
    moveWorkspaceCollection, moveWorkspaceFolder, reorderWorkspaceRequest, moveWorkspaceRequest, moveWorkspaceRequests,
  } = createCollectionMoveActions({
    WORKSPACE_DRAG, api, applyLocalAction, canEditCloud, collections, currentTokenRef,
    getMessage, localCollections, refreshCloudCollection, selectedCol,
    selectedWorkspaceRef, selectedWs, setCollections, setLocalCollections,
    setNotice, setOpenTabs, setSavedRequests, setWorkspaceRequestLists,
    setWorkspaceSorted, token, updateLocal, validateLibrary,
    workspaceCollectionKey, workspaceRequestLists,
  });

  const { showWorkspaceMenu, workspaceDraft, handleWorkspaceMenu } = createWorkspaceCollectionMenuActions({
    EMPTY_HEADER, api, blankDraft, collections, createCollectionDraft,
    decodeStoredHeaders, doAction, invalidateWorkspaceRequestLists,
    openCollectionRunner, openCollectionVariables, openDocumentation,
    openExportChoice, readSavedCollectionVariables, selectedCol, selectedWs,
    setActionDialog, setActionName, setCollections, setExpandedCollections,
    setSavedRequests, setWorkspaceCollectionDocs, setWorkspaceMenu,
    setWorkspaceRequestLists, setWorkspaceSorted, token,
    workspaceCollectionKey, workspaceDocKey,
  });

  const { synchronizeSavedExamples, renameSavedExample } = createCollectionExampleActions({
    activeTabRef, adoptSavedRevision, api, applyLocalAction, decodeStoredHeaders,
    draftsRef, encodeStoredHeaders, localCollections, openTabs, renameResponseExample,
    savedRequests, selectedCol, selectedWs, setLocalCollections, setResponseExamples,
    setSavedRequests, setWorkspaceRequestLists, snapshot, token,
    workspaceCollectionKey,
  });

  const { executeActionDialog } = createCollectionDialogActions({
    actionDialog, actionName, activeTabRef, adoptSavedRevision, api, collections,
    decodeStoredHeaders, doAction, draftsRef, encodeStoredHeaders, getMessage,
    localCollections, openTabs, renameSavedExample, requestFingerprint,
    savedRequests, selectedCol, selectedWs, setActionDialog, setCollections,
    setNotice, setOpenTabs, setResponseExamples, setSavedRequests, setSelectedCol,
    setWorkspaceRequestLists, snapshot, token, updateLocal, workspaceCollectionKey,
    workspaceRequestLists,
  });
  return { refreshCloudCollection, createExplorerCollection, openCollectionImport, submitCollectionImport, openBoundRequest, openLocalRequest, previewSavedExample, openLocalExample, openWorkspaceExample, downloadJson, updateLocal, createCollectionDraft, handleLocalMenu, expandOrCollapseAllCollections, toggleWorkspaceCollectionById, invalidateWorkspaceRequestLists, moveLocalRequest, moveLocalFolder, moveLocalCollection, moveWorkspaceCollection, moveWorkspaceFolder, reorderWorkspaceRequest, moveWorkspaceRequest, moveWorkspaceRequests, showWorkspaceMenu, workspaceDraft, handleWorkspaceMenu, synchronizeSavedExamples, renameSavedExample, executeActionDialog };
}
