import {planCollectionDeletion,planCollectionMove} from '../services/collectionGroup.js';
import {readRequestDrag} from '../services/requestDrag.js';
import {arrangeCollections} from '../services/collectionHierarchy.js';

// Dedicated collection/folder/request placement actions.
// Keep local unsaved drafts and Cloud revision updates in their original flow.
export function createCollectionMoveActions(dependencies) {
  const {
    WORKSPACE_DRAG, api, applyLocalAction, canEditCloud, collections,
    currentTokenRef, getMessage, localCollections, refreshCloudCollection,
    selectedCol, selectedWorkspaceRef, selectedWs, setCollections,
    setLocalCollections, setNotice, setOpenTabs, setSavedRequests, setSelectedCol,
    setWorkspaceRequestLists, setWorkspaceSorted, token, updateLocal,
    validateLibrary, workspaceCollectionKey, workspaceRequestLists,
  } = dependencies;

  function invalidateWorkspaceRequestLists(workspaceId,ids) {
      setWorkspaceRequestLists(previous => {
        const next={...previous};
        for(const id of ids)delete next[workspaceCollectionKey(workspaceId,id)];
        return next;
      });
    }

  function moveLocalRequest({collectionId,requestId,targetCollectionId,targetFolderPath,beforeRequestId,placement}){
      updateLocal({type:'moveRequest',collectionId,requestId,targetCollectionId,targetFolderPath,beforeRequestId,placement});
      setOpenTabs(tabs=>tabs.map(tab=>tab.source?.scope==='local'&&
        tab.source.collectionId===collectionId&&tab.source.requestId===requestId?
        {...tab,source:{...tab.source,collectionId:targetCollectionId,
          folderPath:[...(targetFolderPath||[])]}}:tab));
    }

  function moveLocalFolder({collectionId,folderPath,targetCollectionId,targetFolderPath}) {
      const action={type:'moveFolder',collectionId,folderPath,targetCollectionId,targetFolderPath};
      try {
        const from=localCollections.find(item=>item.id===collectionId);
        const affected=new Set((from?.requests||[]).filter(request=>
          folderPath.every((name,index)=>request.folderPath?.[index]===name)).map(request=>request.id));
        setLocalCollections(applyLocalAction(localCollections,action));
        // Update open tabs and unsaved drafts too. Their source.folderPath is used
        // when saving, so leaving the old path would silently recreate the folder.
        const destination=[...targetFolderPath,folderPath.at(-1)];
        setOpenTabs(tabs=>tabs.map(tab=>{
          const source=tab.source;
          if(source?.scope!=='local'||source.collectionId!==collectionId)return tab;
          const path=Array.isArray(source.folderPath)?source.folderPath:[];
          const inMovedPath=folderPath.every((name,index)=>path[index]===name);
          if(!inMovedPath&&!affected.has(source.requestId))return tab;
          return {...tab,source:{...source,collectionId:targetCollectionId,
            folderPath:[...destination,...(inMovedPath?path.slice(folderPath.length):[])]}};
        }));
        setNotice('Local folder and its contents moved.');
      }catch(error){setNotice(getMessage(error));}
    }

  function moveLocalCollection(sourceId,targetId,placement){
      try{
        const next=arrangeCollections(localCollections,sourceId,targetId,placement);
        setLocalCollections(validateLibrary(next));
        setNotice('Local collection organization saved.');
      }catch(error){setNotice(getMessage(error));}
    }

  async function moveWorkspaceCollection(sourceId,targetId,placement){
      if(sourceId&&typeof sourceId==='object'){
        const operation=sourceId,workspaceId=selectedWs,auth=token;
        const valid=()=>currentTokenRef.current===auth&&selectedWorkspaceRef.current===workspaceId;
        if(!auth||!workspaceId||!canEditCloud||operation.workspaceId!==workspaceId||!valid())throw Error('Cloud collection operation is not permitted');
        const deleting=operation.action==='delete';
        const steps=deleting?planCollectionDeletion(collections,operation.ids).map(sourceId=>({sourceId})):planCollectionMove(collections,operation.ids,operation.targetId,operation.placement).steps;
        let completed=0,failure=null;
        for(const step of steps){
          if(!valid()){failure=Error('Workspace changed');break;}
          try{
            const base=`/api/workspaces/${workspaceId}/collections/${step.sourceId}`;
            if(deleting)await api(base,'DELETE',undefined,auth);
            else await api(`${base}/placement`,'PATCH',{targetCollectionId:step.targetId||null,placement:step.placement},auth);
            completed++;
            if(deleting&&valid()){
              invalidateWorkspaceRequestLists(workspaceId,[step.sourceId]);
              if(selectedCol===step.sourceId)setSelectedCol?.('');
              setOpenTabs(tabs=>tabs.map(t=>t.source?.scope==='workspace'&&t.source.workspaceId===workspaceId&&t.source.collectionId===step.sourceId?{...t,source:null}:t));
            }
          }catch(error){failure=error;break;}
        }
        if(valid()){
          try{const latest=await api(`/api/workspaces/${workspaceId}/collections`,'GET',undefined,auth);if(valid())setCollections(latest);}catch(error){failure ||= error;}
        }
        if(!valid())failure ||= Error('Workspace changed');
        const message=`${deleting?'Deleted':'Moved'} ${completed}/${steps.length} collection(s).`;
        if(failure)throw Error(`${message} Refresh Cloud before retrying. ${getMessage(failure)}`);
        if(valid())setNotice(message);return true;
      }

      if(!token||!selectedWs||!canEditCloud)return;
      try{
        // Optimistically preserve nothing until the server confirms. A failed
        // authorization/cycle/concurrent write cannot corrupt the sidebar.
        await api(`/api/workspaces/${selectedWs}/collections/${sourceId}/placement`,
          'PATCH',{targetCollectionId:targetId||null,placement},token);
        const latest=await api(`/api/workspaces/${selectedWs}/collections`,'GET',undefined,token);
        if(selectedWorkspaceRef.current===selectedWs&&currentTokenRef.current===token)setCollections(latest);
        setNotice('Cloud collection organization saved.');
      }catch(error){setNotice(getMessage(error));}
    }

  async function moveWorkspaceFolder({workspaceId,collectionId,folderId,version,targetCollectionId,targetParentId=null}){
      if(!token||!selectedWs||!canEditCloud||workspaceId!==selectedWs)return;
      try{
        const moved=await api(`/api/workspaces/${selectedWs}/collections/${collectionId}/folders/${folderId}/move`,
          'PATCH',{parentFolderId:targetParentId,version,targetCollectionId},token);
        if(targetCollectionId!==collectionId){
          const revisionById=new Map((moved.movedRequests||[]).map(item=>[item.id,item.revision]));
          if(revisionById.size)setOpenTabs(tabs=>tabs.map(tab=>tab.source?.scope==='workspace'&&
            tab.source.workspaceId===selectedWs&&tab.source.collectionId===collectionId&&
            revisionById.has(tab.source.requestId)?
            {...tab,source:{...tab.source,collectionId:targetCollectionId,
              revision:revisionById.get(tab.source.requestId)}}:tab));
        }
        invalidateWorkspaceRequestLists(selectedWs,[collectionId,targetCollectionId]);
        for(const id of new Set([collectionId,targetCollectionId])){
          window.dispatchEvent(new CustomEvent('pakpost:cloud-folders-changed',
            {detail:{workspaceId:selectedWs,collectionId:id}}));
          window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',
            {detail:{workspaceId:selectedWs,collectionId:id}}));
        }
        const destinationIds=[...new Set([collectionId,targetCollectionId])];
        await Promise.all(destinationIds.map(async id=>{
          if(Number(collections.find(item=>item.id===id)?.requestCount)>800)return;
          const updated=await api(`/api/workspaces/${selectedWs}/collections/${id}/requests/index`,
            'GET',undefined,token);
          if(selectedWorkspaceRef.current!==selectedWs||currentTokenRef.current!==token)return;
          setWorkspaceRequestLists(old=>({...old,[workspaceCollectionKey(selectedWs,id)]:updated}));
          if(selectedCol===id)setSavedRequests(updated);
        }));
        const fresh=await api(`/api/workspaces/${selectedWs}/collections`,'GET',undefined,token);
        if(selectedWorkspaceRef.current===selectedWs&&currentTokenRef.current===token)setCollections(fresh);
        setNotice('Cloud folder and all nested requests moved.');
      }catch(error){setNotice(getMessage(error));throw error;}
    }

  async function reorderWorkspaceRequest(collectionId,requestId,targetRequestId,placement,folderId=null){
      if(!token||!selectedWs||!canEditCloud||requestId===targetRequestId)return;
      const workspaceId=selectedWs,auth=token;
      const valid=()=>selectedWorkspaceRef.current===workspaceId&&currentTokenRef.current===auth;
      const bulk=Array.isArray(requestId);
      try{
        const base=`/api/workspaces/${workspaceId}/collections/${collectionId}/requests`;
        if(bulk){
          if(requestId.length<2||requestId.length>200||requestId.includes(targetRequestId))throw Error('Choose 2 to 200 requests and an unselected target');
          // A separate route prevents an older server silently moving only one item.
          await api(`${base}/reorder-items`,'PATCH',{requestIds:requestId,targetRequestId,placement},auth);
        }else await api(`${base}/${requestId}/reorder`,'PATCH',{targetRequestId,placement},auth);
        if(!valid())return;
        setWorkspaceSorted(old=>({...old,[collectionId]:'manual'}));
        window.dispatchEvent(new CustomEvent('pakpost:cloud-request-order-saved',{detail:{workspaceId,collectionId,folderId}}));
        invalidateWorkspaceRequestLists(selectedWs,[collectionId]);
        await refreshCloudCollection(collectionId);
        if(!valid())return;
        window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',
          {detail:{workspaceId:selectedWs,collectionId}}));
        setNotice(bulk?'Selected endpoint order saved.':'Endpoint order saved.');
      }catch(error){if(valid())setNotice(getMessage(error));}
    }

  async function moveWorkspaceRequests({workspaceId,collectionId,requestIds,selectedFolders=[],targetCollectionId,targetFolderId=null}){
      if(!token||!selectedWs||!canEditCloud||workspaceId!==selectedWs)throw Error('Cloud move is not permitted');
      const ids=[...new Set(requestIds||[])];
      if(!Array.isArray(selectedFolders)||!ids.length&&!selectedFolders.length||ids.length+selectedFolders.length>200||ids.some(id=>typeof id!=='string'||!id)||selectedFolders.some(f=>!f.id||!Number.isInteger(f.version)))throw Error('Select between 1 and 200 valid Cloud items');
      const total=ids.length+selectedFolders.length;
      if(!collections.some(c=>c.id===collectionId)||!collections.some(c=>c.id===targetCollectionId))throw Error('Source or destination collection missing');
      const auth=token,valid=()=>currentTokenRef.current===auth&&selectedWorkspaceRef.current===workspaceId;
      let moved=0,failure=null;
      for(const folder of selectedFolders){
        if(!valid()){failure=Error('Workspace changed during move');break;}
        try{
          if(collectionId===targetCollectionId&&(folder.parentFolderId||null)===targetFolderId){moved++;continue;}
          const saved=await api(`/api/workspaces/${workspaceId}/collections/${collectionId}/folders/${folder.id}/move`,'PATCH',{parentFolderId:targetFolderId,version:folder.version,targetCollectionId},auth);
          moved++;
          if(!valid()){failure=Error('Workspace changed during move');break;}
          const revisions=new Map((saved.movedRequests||[]).map(item=>[item.id,item.revision]));
          const subtree=new Set(folder.subtreeIds||[folder.id]);
          if(collectionId!==targetCollectionId)setOpenTabs(tabs=>tabs.map(tab=>{
            const source=tab.source;
            if(source?.scope!=='workspace'||source.workspaceId!==workspaceId||source.collectionId!==collectionId)return tab;
            if(revisions.has(source.requestId))return {...tab,source:{...source,collectionId:targetCollectionId,revision:revisions.get(source.requestId)}};
            if(source.pending&&subtree.has(source.folderId))return {...tab,source:{...source,collectionId:targetCollectionId}};
            return tab;
          }));
        }catch(error){failure=error;break;}
      }
      for(const requestId of failure?[]:ids){
        if(!valid()){failure=Error('Workspace changed during move');break;}
        try{
          const saved=await api(`/api/workspaces/${workspaceId}/collections/${collectionId}/requests/${requestId}/move`,'PATCH',{targetCollectionId,targetFolderId},auth);
          moved++;
          if(!valid()){failure=Error('Workspace changed during move');break;}
          setOpenTabs(tabs=>tabs.map(tab=>tab.source?.scope==='workspace'&&tab.source.workspaceId===workspaceId&&tab.source.collectionId===collectionId&&tab.source.requestId===requestId?
            {...tab,source:{...tab.source,collectionId:targetCollectionId,folderId:targetFolderId,revision:saved.revision}}:tab));
        }catch(error){failure=error;break;}
      }
      if(valid()){
        const affected=[...new Set([collectionId,targetCollectionId])];
        invalidateWorkspaceRequestLists(workspaceId,affected);
        for(const id of affected){
          if(selectedFolders.length)window.dispatchEvent(new CustomEvent('pakpost:cloud-folders-changed',{detail:{workspaceId,collectionId:id}}));
          window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',{detail:{workspaceId,collectionId:id}}));
        }
        for(const id of affected){
          if(!valid())break;
          try{await refreshCloudCollection(id);}catch(error){failure ||= error;}
        }
        if(valid())setNotice(failure?`Moved ${moved} of ${total} Cloud items. ${getMessage(failure)}`:`Moved ${moved} Cloud items.`);
      }
      return {moved,total,complete:!failure&&moved===total};
    }

  async function moveWorkspaceRequest(e,targetCollectionId,targetFolderId=null){
      e.preventDefault();e.stopPropagation();
      if(!token)return;
      try{
        const moved=readRequestDrag(e.dataTransfer,WORKSPACE_DRAG);
        if(!moved)return;
        const {collectionId,requestId}=moved;
        if(Array.isArray(moved.requestIds)&&moved.requestIds.length>1){
          await moveWorkspaceRequests({workspaceId:moved.workspaceId,collectionId,requestIds:moved.requestIds,targetCollectionId,targetFolderId});return;
        }
        const sourceItem=(workspaceRequestLists[workspaceCollectionKey(selectedWs,collectionId)]||[])
          .find(item=>item.id===requestId);
        if(collectionId===targetCollectionId&&(sourceItem?.folderId||null)===(targetFolderId||null))return;
        const saved=await api(`/api/workspaces/${selectedWs}/collections/${collectionId}/requests/${requestId}/move`,'PATCH',
          {targetCollectionId,targetFolderId},token);
        setOpenTabs(ts=>ts.map(t=>t.source?.scope==='workspace'&&t.source.workspaceId===selectedWs&&t.source.requestId===requestId?
          {...t,source:{...t.source,collectionId:targetCollectionId,revision:saved.revision}}:t));
        invalidateWorkspaceRequestLists(selectedWs,[collectionId,targetCollectionId]);
        if(selectedCol===collectionId&&Number(collections.find(col=>col.id===collectionId)?.requestCount)>800){
          window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',
            {detail:{workspaceId:selectedWs,collectionId}}));
        }else if(selectedCol===collectionId){
          const latest=await api(`/api/workspaces/${selectedWs}/collections/${collectionId}/requests/index`,'GET',undefined,token);
          setSavedRequests(latest);
          setWorkspaceRequestLists(old=>({...old,[workspaceCollectionKey(selectedWs,collectionId)]:latest}));
        }
        setNotice('Request moved in workspace');
      }catch(err){setNotice(getMessage(err));}
    }

  return {
    invalidateWorkspaceRequestLists,
    moveLocalRequest, moveLocalFolder, moveLocalCollection,
    moveWorkspaceCollection, moveWorkspaceFolder, reorderWorkspaceRequest, moveWorkspaceRequest, moveWorkspaceRequests,
  };
}
