import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {visibleCloudKeys} from '../services/cloudVirtualSelection.js';
import {EXPLORER_CLEAR_EVENT} from '../services/explorerKeyboard.js';
import {createPortal} from 'react-dom';
import {FolderPlus,Plus,X,Check,RefreshCw,Trash2} from 'lucide-react';
import {renderCloudFolderNodes} from './renderCloudFolderNodes.jsx';
import {api} from '../../../services/httpClient.js';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import {MenuActionItem} from '../../../components/ui/MenuActionItem.jsx';
import {makeCloudFolderTree,canMoveCloudFolder} from '../services/cloudFolderTree.js';
import {folderKey,requestKey,selectCloudItem,buildCloudDeletePayload,focusedCloudTargets} from '../services/cloudSelection.js';
import {chooseCloudExample,cloudExampleDeleteIds,emptyCloudExamples} from '../services/cloudExampleSelection.js';
import {cloudFolderNameError} from '../services/renameValidation.js';
import {restoreCloudFolderFocus} from '../services/cloudFocus.js';
import {CloudFolderMoveDialog} from './CloudFolderMoveDialog.jsx';
import {CloudBulkMoveDialog} from './CloudBulkMoveDialog.jsx';
import {cloudRequestDragDetails} from '../services/groupDrag.js';
import {planCloudBulkMove} from '../services/cloudBulkMove.js';
import {useCloudMoveTargetFolders} from '../hooks/useCloudMoveTargetFolders.js';
import {startFolderDrag,isFolderDrag,readFolderDrag,endFolderDrag} from '../services/folderDrag.js';

export const CLOUD_FOLDER_DRAG='application/x-pakpost-cloud-folder';
const FOLDER_DRAG=CLOUD_FOLDER_DRAG;
/** The Cloud tree owns keyboard selection. No new global key handler affects the request editor. */
export function CloudFolderTree({workspaceId,collectionId,token,open,requests=[],search='',canEdit=false,activeTabId,activeRequestId,
  requestDrag,renderRequest,renderDraft,onMoveRequest,onMoveRequests,onCreateDraft,onNotice,onRefreshRequests,onRenameRequest,
  sortByName=false,paged=false,virtualize=true,windowNonPaged=false,baseDepth=0,collections=[],onMoveFolder,expandAllSignal,onExportFolder,onDeleteExamples}){
  const [folders,setFolders]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [expanded,setExpanded]=useState({}),[editing,setEditing]=useState(null),[selection,setSelection]=useState([]);
  const [exampleGroup,setExampleGroup]=useState(emptyCloudExamples);
  const clearExamples=()=>setExampleGroup(old=>old.requestId||old.ids.length?emptyCloudExamples():old);
  useEffect(()=>{clearExamples();},[workspaceId,collectionId,token,search,open]);
  const [folderDefaultOpen,setFolderDefaultOpen]=useState(false);
  const [folderSort,setFolderSort]=useState({});
  useEffect(()=>{setExpanded({});setFolderDefaultOpen(false);setFolderSort({});},[workspaceId,collectionId]);
  useEffect(()=>{
    if(expandAllSignal?.scope!=='workspace' || expandAllSignal.workspaceId!==workspaceId ||
       !expandAllSignal.collectionIds?.includes(collectionId))return;
    setExpanded({});setFolderDefaultOpen(!!expandAllSignal.open);
  },[expandAllSignal,workspaceId,collectionId]);
  const [confirmDelete,setConfirmDelete]=useState(null),[menu,setMenu]=useState(null),[dragging,setDragging]=useState(false);
  const [moveDialog,setMoveDialog]=useState(null);
  const [bulkMove,setBulkMove]=useState(null);
  const targetFolders = useCloudMoveTargetFolders({moveDialog,collectionId,workspaceId,token,onNotice});
  const [reload,setReload]=useState(0),[busy,setBusy]=useState(false),[dropTarget,setDropTarget]=useState('');
  const rootRef=useRef(null),anchorRef=useRef(''),lastEditedFolderRef=useRef('');
  const pagedRecordsRef=useRef(new Map());
  useEffect(()=>{
    const dismiss=event=>{if(event.detail?.kind==='cloud'&&event.detail.owner===rootRef.current)return;
      setSelection(old=>old.length?[]:old);anchorRef.current='';clearExamples();};
    window.addEventListener(EXPLORER_CLEAR_EVENT,dismiss);
    return()=>window.removeEventListener(EXPLORER_CLEAR_EVENT,dismiss);
  },[]);
  // Inline folder edit replaces the focused row with an auto-focused input.
  // Restore keyboard focus to the same folder after Cancel/Escape/Save.
  useEffect(()=>{
    if(editing?.mode==='rename'){
      lastEditedFolderRef.current=folderKey(editing.id);
      return;
    }
    if(editing||!lastEditedFolderRef.current)return;
    const key=lastEditedFolderRef.current;
    lastEditedFolderRef.current='';
    const frame=requestAnimationFrame(()=>restoreCloudFolderFocus(rootRef.current,key,document));
    return()=>cancelAnimationFrame(frame);
  },[editing]);
  const base=`/api/workspaces/${workspaceId}/collections/${collectionId}`;
  const refresh=useCallback(()=>setReload(x=>x+1),[]);
  useEffect(()=>{setFolders([]);setEditing(null);setConfirmDelete(null);setBulkMove(null);setSelection([]);setMenu(null);setError('');pagedRecordsRef.current.clear();anchorRef.current='';},[workspaceId,collectionId,token]);
  // A newly activated request is a single selected row; never discard the first click.
  // Ctrl/Shift bulk selection is preserved until the active tab actually changes.
  useEffect(()=>{
    const focused=rootRef.current?.ownerDocument.activeElement;
    const inside=!!focused&&rootRef.current?.contains(focused);
    const key=inside&&activeRequestId&&focused.dataset.cloudSelectKey===requestKey(activeRequestId)?requestKey(activeRequestId):'';
    if(inside&&focused.hasAttribute('data-explorer-example')&&exampleGroup.requestId===activeRequestId&&exampleGroup.ids.length){setSelection([]);anchorRef.current='';return;}
    clearExamples();setSelection(key?[key]:[]);anchorRef.current=key;
  },[activeTabId,activeRequestId]);
  useEffect(()=>{
    if((!open&&!moveDialog)||!token||!workspaceId)return;
    let alive=true;setLoading(true);
    api(`${base}/folders`,'GET',undefined,token).then(data=>{
      if(alive){setFolders(Array.isArray(data)?data:[]);setError('');}
    }).catch(e=>{if(alive)setError(e.message||'Unable to load folders');})
      .finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[open,!!moveDialog,token,workspaceId,collectionId,base,reload]);
  useEffect(()=>{
    const notify=e=>{if(e.detail?.workspaceId===workspaceId&&e.detail?.collectionId===collectionId)refresh();};
    const newFolder=e=>{if(e.detail?.workspaceId===workspaceId&&e.detail?.collectionId===collectionId&&canEdit){
      setEditing({mode:'create',parentId:null,name:''});setMenu(null);
    }};
    const organize=e=>{if(e.detail?.workspaceId===workspaceId&&e.detail?.collectionId===collectionId&&canEdit){
      setError('');setMenu(null);setMoveDialog({folderId:'',targetCollectionId:collectionId,targetParentId:null});
    }};
    window.addEventListener('pakpost:cloud-folder-organizer',organize);
    window.addEventListener('pakpost:cloud-folders-changed',notify);
    window.addEventListener('pakpost:cloud-create-folder',newFolder);
    return()=>{window.removeEventListener('pakpost:cloud-folder-organizer',organize);window.removeEventListener('pakpost:cloud-folders-changed',notify);window.removeEventListener('pakpost:cloud-create-folder',newFolder);};
  },[workspaceId,collectionId,canEdit,refresh]);
  useEffect(()=>{
    if(!menu)return;
    const close=e=>{if(!e.target.closest?.('.pp-collection-popup'))setMenu(null);};
    const escape=e=>{if(e.key==='Escape')setMenu(null);};
    window.addEventListener('pointerdown',close);window.addEventListener('keydown',escape);
    return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',escape);};
  },[menu]);
  useEffect(()=>{const end=()=>{setDragging(false);setDropTarget('');endFolderDrag();};
    window.addEventListener('dragend',end);window.addEventListener('drop',end);
    return()=>{window.removeEventListener('dragend',end);window.removeEventListener('drop',end);};
  },[]);
  const mutate=async(makeRequest)=>{
    if(busy||!canEdit)return;
    setBusy(true);setError('');
    try{await makeRequest();setEditing(null);setConfirmDelete(null);setSelection([]);refresh();}
    catch(e){setError(e.message||'Folder update failed');onNotice?.(e.message||'Folder update failed');}
    finally{setBusy(false);}
  };
  const selectedKeys=useMemo(() => new Set(selection), [selection]);
  const folderNameError=editing?cloudFolderNameError(folders,editing):'';
  const visibleFolderNameError=editing?.touched?folderNameError:'';
  const submit=()=>{
    if(!editing||cloudFolderNameError(folders,editing))return;
    if(editing.mode==='create')mutate(()=>api(`${base}/folders`,'POST',{name:editing.name.trim(),parentFolderId:editing.parentId},token));
    else mutate(()=>api(`${base}/folders/${editing.id}`,'PUT',{name:editing.name.trim(),version:editing.version},token));
  };
  const moveCloudFolder=(folderId,targetId,afterMove)=>{
    const current=folders.find(item=>item.id===folderId);
    if(!canEdit||busy||!current)return;
    if(current.parentFolderId===targetId){afterMove?.();return;}
    if(!canMoveCloudFolder(folders,folderId,targetId)){
      onNotice?.('Cannot move a folder into itself or a descendant');return;
    }
    return mutate(async()=>{
      await api(`${base}/folders/${current.id}/move`,'PATCH',
        {parentFolderId:targetId,version:current.version},token);
      afterMove?.();
    });
  };
  const folderMove=async(event,targetId)=>{
    if(!canEdit||busy)return;
    const folder=readFolderDrag(event.dataTransfer,FOLDER_DRAG);
    if(folder){
      event.preventDefault();event.stopPropagation();
      if(folder.workspaceId&&folder.workspaceId!==workspaceId){onNotice?.('Cannot move folders across workspaces');return;}
      if(folder.collectionId!==collectionId){
        try{await onMoveFolder?.({...folder,targetCollectionId:collectionId,targetParentId:targetId});}
        catch(error){onNotice?.(error.message||'Could not move folder');}
        return;
      }
      await moveCloudFolder(folder.folderId,targetId);
      return;
    }
    if(Array.from(event.dataTransfer.types||[]).includes(requestDrag)){
      event.preventDefault();event.stopPropagation();
      await onMoveRequest(event,collectionId,targetId);
      if(paged)refresh();else onRefreshRequests?.();
    }
  };
  // A collection header remains a root drop target even when its tree is collapsed.
  useEffect(()=>{
    const onRootDrop=event=>{
      if(event.detail?.collectionId!==collectionId)return;
      moveCloudFolder(event.detail.folderId,null);
    };
    window.addEventListener('pakpost:cloud-folder-drop-root',onRootDrop);
    return()=>window.removeEventListener('pakpost:cloud-folder-drop-root',onRootDrop);
  },[collectionId,folders,canEdit,busy,token,base]);
  const visibleKeys=()=>visibleCloudKeys(rootRef.current);
  const choose=(event,key)=>{
    clearExamples();
    event.currentTarget.focus({preventScroll:true});
    const result=selectCloudItem(selection,anchorRef.current,key,visibleKeys(),{
      toggle:event.ctrlKey||event.metaKey,range:event.shiftKey
    });
    setSelection(result.keys);anchorRef.current=result.anchor;
    return !event.ctrlKey&&!event.metaKey&&!event.shiftKey;
  };
  const openMenu=(event,folder)=>{
    clearExamples();
    event.preventDefault();event.stopPropagation();
    const rect=event.currentTarget.getBoundingClientRect();
    setMenu({folder,x:Math.max(8,Math.min(window.innerWidth-252,event.clientX||rect.right)),
      y:Math.max(8,Math.min(window.innerHeight-400,event.clientY||rect.bottom))});
  };
  const openBulkMove=()=>{
    try{setBulkMove(planCloudBulkMove(selection,folders,paged?[...pagedRecordsRef.current.values()]:requests));setMenu(null);}
    catch(error){onNotice?.(error.message);}
  };
  const requestDelete=keys=>{if(!canEdit||!keys.length)return;setMenu(null);setConfirmDelete([...keys]);};
  const rename=key=>{
    if(!canEdit||!key)return;
    const [kind,id]=key.split(':');
    if(kind==='folder'){
      const folder=folders.find(f=>f.id===id);
      if(folder)setEditing({mode:'rename',id,name:folder.name,version:folder.version});
    }else if(kind==='request'){
      const request=paged?(pagedRecordsRef.current.get(id)||requests.find(r=>r.id===id)):requests.find(r=>r.id===id);
      if(request)onRenameRequest?.(request);
    }
  };
  const onKeys=event=>{
    if(!canEdit||busy||confirmDelete||editing||menu||bulkMove)return;
    const element=event.target;
    if(element.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="menu"]'))return;
    if(element.closest?.('[data-explorer-example]'))return;
    const focusedKey=element.closest?.('[data-cloud-select-key]')?.dataset.cloudSelectKey;
    if(event.key==='Escape'){setSelection([]);anchorRef.current='';return;}
    // Never use a stale parent selection when focus is on a non-selectable row.
    if(!focusedKey)return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){
      event.preventDefault();event.stopPropagation();
      const keys=visibleKeys();
      if(keys.length>200){onNotice?.('Select at most 200 loaded Cloud items');return;}
      setSelection(keys);anchorRef.current=focusedKey;return;
    }
    const targets=focusedCloudTargets(selection,focusedKey);
    if((event.key==='Delete'||event.key==='Backspace')&&targets.length){
      event.preventDefault();event.stopPropagation();requestDelete(targets);
    } else if(event.key==='F2'&&targets.length===1){
      event.preventDefault();event.stopPropagation();rename(targets[0]);
    }else if(event.key==='Escape'){setSelection([]);anchorRef.current='';}
  };
  const deleteSelected=()=>{
    let payload;
    try{payload=buildCloudDeletePayload(confirmDelete,folders,paged?
      [...pagedRecordsRef.current.values()]:requests);}
    catch(e){setError(e.message);setConfirmDelete(null);return;}
    mutate(async()=>{
      await api(`${base}/folders/delete-items`,'POST',payload,token);
      if(!paged)await onRefreshRequests?.();
      onNotice?.(`Deleted ${payload.folders.length} folder(s) and ${payload.requestIds.length} directly selected request(s), including folder contents`);
    });
  };
  const node=useMemo(() => open ? makeCloudFolderTree(folders,paged?[]:requests) : null, [open,folders,requests,paged]);
  const filter=String(search||'').trim().toLowerCase();
  const trackPage=(rows,reset)=>{
    if(reset)return;
    for(const row of rows)pagedRecordsRef.current.set(row.id,row);
  };
  useEffect(()=>{
    const listener=e=>{if(paged&&e.detail?.workspaceId===workspaceId&&e.detail?.collectionId===collectionId)
      refresh();};
    window.addEventListener('pakpost:cloud-paged-refresh',listener);
    return()=>window.removeEventListener('pakpost:cloud-paged-refresh',listener);
  },[workspaceId,collectionId,paged,refresh]);
  useEffect(()=>{
    const ordered=event=>{
      if(event.detail?.workspaceId!==workspaceId||event.detail?.collectionId!==collectionId)return;
      setFolderSort(old=>({...old,[event.detail.folderId??null]:'manual'}));
    };
    window.addEventListener('pakpost:cloud-request-order-saved',ordered);
    return()=>window.removeEventListener('pakpost:cloud-request-order-saved',ordered);
  },[workspaceId,collectionId]);
  function selectExample(event,row,example,examples,all=false){
    const modified=event.ctrlKey||event.metaKey||event.shiftKey;
    event.currentTarget.focus({preventScroll:true});
    setSelection([]);anchorRef.current='';
    const next=chooseCloudExample(exampleGroup,row.id,row.name,example.id,examples.map(e=>e.id),{toggle:event.ctrlKey||event.metaKey,range:event.shiftKey,all});
    setExampleGroup(next);
    if(modified||all){event.preventDefault();event.stopPropagation();return false;}
    return true;
  }
  function deleteExamples(row,ids){
    if(!canEdit||busy||!ids.length)return;
    onDeleteExamples?.(row,ids);clearExamples();
  }
  function exampleKeys(event,row,example,examples){
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();clearExamples();return true;}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){selectExample(event,row,example,examples,true);return true;}
    if(['Delete','Backspace'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      if(!event.repeat)deleteExamples(row,cloudExampleDeleteIds(exampleGroup,row.id,example.id));return true;
    }
    return false;
  }
  const renderRequestWithDrag=(row,depth,props={})=>renderRequest(row,depth,{...props,
    exampleSelected:exampleId=>exampleGroup.requestId===row.id&&exampleGroup.ids.includes(exampleId),
    chooseExample:(event,example,examples)=>selectExample(event,row,example,examples),
    exampleKeys:(event,example,examples)=>exampleKeys(event,row,example,examples),
    exampleDeleteIds:exampleId=>cloudExampleDeleteIds(exampleGroup,row.id,exampleId),
    getDragDetails:ids=>cloudRequestDragDetails(ids,paged?pagedRecordsRef.current:requests)});
  const pageProps={workspaceId,collectionId,token,search:filter,renderRequest:renderRequestWithDrag,
    selection,choose,onContextMenu:(event,key)=>{clearExamples();if(!selectedKeys.has(key)){setSelection([key]);anchorRef.current=key;}},
    onError:onNotice,onRows:trackPage,refreshKey:reload,virtualize,windowNonPaged,sortByName};
  // Keep a single rendering context per tree render, with current selection and callbacks.
  const renderNode=(branch,depth=baseDepth)=>renderCloudFolderNodes(branch,depth,{
    paged,filter,reload,pageProps,expanded,folderDefaultOpen,folderKey,dropTarget,canEdit,setDragging,
    startFolderDrag,FOLDER_DRAG,workspaceId,collectionId,requestDrag,isFolderDrag,
    setDropTarget,folderMove,endFolderDrag,selectedKeys,openMenu,choose,setExpanded,
    renderRequest:renderRequestWithDrag,selection,setSelection,anchorRef,sortByName,folderSort,renderDraft,onNotice,
  });
  return <div ref={rootRef} className="pp-cloud-folders" onKeyDown={onKeys}
    onDragOver={e=>{if(canEdit&&isFolderDrag(e.dataTransfer,FOLDER_DRAG))setDragging(true);}}>
    {canEdit&&dragging&&<div className={`pp-cloud-root-drop ${dropTarget==='root'?'pp-folder-drop-target':''}`}
      onDragOver={e=>{e.preventDefault();e.stopPropagation();setDropTarget('root');}}
      onDragLeave={()=>setDropTarget('')}
      onDrop={e=>{setDragging(false);setDropTarget('');folderMove(e,null);endFolderDrag();}}>Drop here to move to collection root</div>}
    {editing&&<form className="pp-local-create pp-cloud-folder-editor" onSubmit={e=>{e.preventDefault();submit();}}
      onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setEditing(null);}}}>
      <input
        autoFocus
        maxLength={120}
        aria-label="Folder name"
        aria-invalid={!!visibleFolderNameError}
        placeholder="Folder name"
        value={editing.name}
        onChange={e=>setEditing(x=>({...x,name:e.target.value,touched:true}))}
      />
      <button type="submit" disabled={busy||!!folderNameError} aria-label="Save folder"><Check size={14}/></button>
      <button type="button" onClick={()=>setEditing(null)} aria-label="Cancel folder edit"><X size={14}/></button>
      {visibleFolderNameError&&<span className="pp-cloud-folder-validation" role="status">{visibleFolderNameError}</span>}
    </form>}
    {exampleGroup.ids.length>1&&canEdit&&<div className="pp-cloud-selection-toolbar">
      <span>{exampleGroup.ids.length} examples selected</span>
      <button type="button" disabled={busy} onClick={()=>deleteExamples({id:exampleGroup.requestId,name:exampleGroup.requestName},exampleGroup.ids)}><Trash2 size={13}/> Delete</button>
      <button type="button" aria-label="Clear example selection" onClick={clearExamples}><X size={13}/></button>
    </div>}
    {selection.length>1&&canEdit&&<div className="pp-cloud-selection-toolbar">
      <span>{selection.length} selected</span><button type="button" disabled={busy||selection.length>200} onClick={openBulkMove}>Move</button><button type="button" onClick={()=>requestDelete(selection)}><Trash2 size={13}/> Delete</button>
      <button type="button" aria-label="Clear selection" onClick={()=>setSelection([])}><X size={13}/></button>
    </div>}
    {!!error&&<div className="pp-tree-hint" role="alert">{error} <button type="button" onClick={refresh}><RefreshCw size={13}/></button></div>}
    {loading&&<div className="pp-tree-hint">Loading Cloud folders…</div>}
    {paged&&filter&&<div className="pp-tree-hint">Server search by request name (encrypted URLs are not indexed)</div>}
    {open && node && renderNode(node)}
    {menu&&createPortal(<div className="pp-collection-popup" role="menu" style={{'--pp-menu-x':`${menu.x}px`,'--pp-menu-y':`${menu.y}px`}}>
      <MenuActionItem action="newFolder" disabled={!canEdit||busy} onClick={()=>{setEditing({mode:'create',parentId:menu.folder.id,name:''});setMenu(null);}}>New subfolder</MenuActionItem>
      <MenuActionItem action="newRequest" disabled={!canEdit||busy} onClick={()=>{onCreateDraft(menu.folder.id);setMenu(null);}}>New request</MenuActionItem>
      {canEdit&&<MenuActionItem action="moveFolder" onClick={()=>{setError('');setMoveDialog({folderId:menu.folder.id,targetCollectionId:collectionId,targetParentId:null});setMenu(null);}}>Move to…</MenuActionItem>}
      <MenuActionItem action="renameFolder" disabled={!canEdit||busy} onClick={()=>{rename(folderKey(menu.folder.id));setMenu(null);}}>Rename (F2)</MenuActionItem>
      <MenuActionItem action="duplicateFolder" disabled={!canEdit||busy} onClick={()=>{
        const source=menu.folder;setMenu(null);
        void mutate(async()=>{
          const copy=await api(`${base}/folders/${source.id}/duplicate`,'POST',{version:source.version},token);
          await onRefreshRequests?.();
          onNotice?.(`Duplicated ${copy.name}`);
        });
      }}>Duplicate folder</MenuActionItem>
      <MenuActionItem action="sortFolder" onClick={()=>{setFolderSort(old=>({...old,[menu.folder.id]:'name'}));setMenu(null);}}>Sort by name</MenuActionItem>
      {!paged&&<MenuActionItem action="sortMethod" onClick={()=>{setFolderSort(old=>({...old,[menu.folder.id]:'method'}));setMenu(null);}}>Sort by method</MenuActionItem>}
      <MenuActionItem action="sortFolder" onClick={()=>{setFolderSort(old=>({...old,[menu.folder.id]:'manual'}));setMenu(null);}}>Reset folder sort</MenuActionItem>
      <MenuActionItem action="exportCollection" onClick={()=>{onExportFolder?.(menu.folder);setMenu(null);}}>Export folder</MenuActionItem>
      <MenuActionItem action="deleteFolder" disabled={!canEdit||busy} danger onClick={()=>requestDelete(selectedKeys.has(folderKey(menu.folder.id))?selection:[folderKey(menu.folder.id)])}>Delete folder and contents</MenuActionItem>
    </div>,document.body)}
    {bulkMove&&canEdit&&<CloudBulkMoveDialog key={`${workspaceId}:${collectionId}`} workspaceId={workspaceId} collectionId={collectionId} token={token} requestIds={bulkMove.requestIds} selectedFolders={bulkMove.folders} collections={collections} folders={folders}
      onClose={()=>setBulkMove(null)} onMove={async operation=>{
        setBusy(true);
        try{await onMoveRequests(operation);setSelection([]);anchorRef.current='';setBulkMove(null);refresh();}
        finally{setBusy(false);}
      }}/>}
    {moveDialog&&<CloudFolderMoveDialog
      moveDialog={moveDialog} setMoveDialog={setMoveDialog} busy={busy} loading={loading}
      error={error} folders={folders} collectionId={collectionId} collections={collections}
      targetFolders={targetFolders} moveCloudFolder={moveCloudFolder} mutate={mutate}
      onMoveFolder={onMoveFolder} workspaceId={workspaceId}/>}
    {confirmDelete&&createPortal(<Dialog title="Delete Cloud items?" subtitle="This action permanently deletes selected requests, all nested folder contents, and request revision history." onClose={()=>!busy&&setConfirmDelete(null)}>
      <p className="pp-cloud-delete-explainer">Delete {confirmDelete.filter(x=>x.startsWith('folder:')).length} selected folder(s) and {confirmDelete.filter(x=>x.startsWith('request:')).length} selected request(s)? Any requests and subfolders inside selected folders will also be removed. This cannot be undone.</p>
      {!!error&&<p role="alert" className="pp-env-error">{error}</p>}
      <form className="pp-action-dialog-buttons" onSubmit={event=>{event.preventDefault();if(!busy)deleteSelected();}}><button type="button" disabled={busy} onClick={()=>setConfirmDelete(null)}>Cancel</button><button autoFocus type="submit" disabled={busy} className="pp-modal-submit pp-destructive-confirm">{busy?'Deleting…':'Delete permanently'}</button></form>
    </Dialog>,document.body)}
  </div>;
}
