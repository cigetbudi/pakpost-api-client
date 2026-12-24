import {useCollectionGroup} from './CollectionGroupControls.jsx';
import {EXPLORER_CLEAR_EVENT,handleExplorerDisclosure} from '../services/explorerKeyboard.js';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,ChevronRight,FolderClosed,Settings2,Plus} from 'lucide-react';
import {LocalCollectionBranch} from './LocalCollectionBranch.jsx';
import {selectCloudItem} from '../services/cloudSelection.js';
import {localTargetKey,localTargetFromKey,collectLocalVisibleKeys,MAX_LOCAL_BULK_ITEMS,localGroupDragDetails} from '../services/localBulkSelection.js';
import {readExplorerRendering} from '../../settings/services/explorerRendering.js';
import {createCollectionTreeCache} from '../services/localCollections';
import {collectLocalExpansionKeys} from '../services/collectionExpansion';
import {MenuActionItem} from '../../../components/ui/MenuActionItem';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import {localFolderMoveTargets,localFolderPaths} from '../services/folderMoveTargets.js';
import {startFolderDrag,isFolderDrag,readFolderDrag,endFolderDrag} from '../services/folderDrag.js';
import {isRequestDrag,readRequestDrag,endRequestDrag} from '../services/requestDrag.js';
import {visibleCollectionNodes,collectionParentChain,startCollectionDrag,isCollectionDrag,readCollectionDrag,endCollectionDrag,collectionDropPosition} from '../services/collectionHierarchy.js';

import '../../../styles/features/collection-settings.css';

const menus={
  collection:[['newRequest','New request'],['organizeFolders','Move folder…'],['organizeCollection','Move collection…'],['runCollection','Run collection'],['variables','Variables'],['documentation','Documentation'],['renameCollection','Rename'],['duplicateCollection','Duplicate collection'],['sortCollection','Sort by name'],['sortMethod','Sort by method'],['exportCollection','Export collection'],['deleteCollection','Delete collection']],
  folder:[['newFolder','New subfolder'],['newRequest','New request'],['moveFolder','Move to…'],['documentation','Documentation'],['renameFolder','Rename folder'],['duplicateFolder','Duplicate folder'],['sortFolder','Sort by name'],['sortFolderMethod','Sort by method'],['exportFolder','Export folder'],['deleteFolder','Delete folder']],
  request:[['versionHistory','Version history'],['documentation','Documentation'],['renameRequest','Rename'],['duplicateRequest','Duplicate'],['deleteRequest','Delete']],
  example:[['renameExample','Rename example'],['deleteExample','Delete example']]
};
const DRAG_MIME='application/x-pakpost-local-request';
const FOLDER_DRAG_MIME='application/x-pakpost-local-folder';
const isLocalDrag=transfer=>isFolderDrag(transfer,FOLDER_DRAG_MIME)||isRequestDrag(transfer,DRAG_MIME);
function popupAt(event,setMenu,context){event.preventDefault();event.stopPropagation();
  const rect=event.currentTarget.getBoundingClientRect();
  const x=event.clientX||rect.right,y=event.clientY||rect.bottom;
  setMenu({...context,x:Math.max(8,Math.min(x,window.innerWidth-252)),y:Math.max(8,Math.min(y,window.innerHeight-440))});
}
export function LocalCollectionsTree({collections,search='',onOpen,onOpenExample,onAction,onMove,onMoveFolder,onMoveCollection,onOrganizeCollection,onNotice,collectionSort='manual',expandAllSignal,revealDraft,pendingTabs=[],onOpenPending=()=>{},activeTarget=null,menuActions=null,requestLabel=false,readOnly=false,disclosureCache=null}){
  const [expanded,setExpanded]=useState(()=>disclosureCache?.expanded||{}),[menu,setMenu]=useState(null),[dropTarget,setDropTarget]=useState('');
  // Optional workbench-owned cache survives sidebar/module unmounts. No storage writes.
  useLayoutEffect(()=>{if(disclosureCache)disclosureCache.expanded=expanded;},[disclosureCache,expanded]);
  const [moveDialog,setMoveDialog]=useState(null);
  const [newFolder,setNewFolder]=useState(null);
  const [selection,setSelection]=useState([]),[bulkDialog,setBulkDialog]=useState(null);
  function afterAction(result,success,allowUndefined=false){if(result?.then){result.then(ok=>{if(ok)success();}).catch(()=>onNotice?.('Collection operation failed'));}else if(result||allowUndefined&&result===undefined)success();}
  const selectionAnchor=useRef('');
  const selectedKeys=useMemo(()=>new Set(selection),[selection]);
  const clearSelection=()=>{setSelection(old=>old.length?[]:old);selectionAnchor.current='';};
  useEffect(()=>{
    const dismiss=event=>{if(event.detail?.kind!=='local')clearSelection();};
    window.addEventListener(EXPLORER_CLEAR_EVENT,dismiss);
    return()=>window.removeEventListener(EXPLORER_CLEAR_EVENT,dismiss);
  },[]);
  useEffect(()=>{clearSelection();},[search]);
  const [dragging,setDragging]=useState(null);
  useEffect(()=>{
    const change=e=>{setDragging(e.detail?.kind&&e.detail?.scope==='local'?e.detail:null);if(!e.detail?.kind)setDropTarget('');};
    window.addEventListener('pakpost:explorer-drag',change);
    return()=>window.removeEventListener('pakpost:explorer-drag',change);
  },[]);
  // Only opened collections build trees. Reuse each immutable Local request
  // array's tree until it changes, instead of rebuilding on every UI keystroke.
  const treeCache=useRef(null);
  if(!treeCache.current)treeCache.current=createCollectionTreeCache();
  const cachedTree=col=>treeCache.current(col.requests,col.folderDocs,col.name.toLowerCase().includes(search.toLowerCase())?'':search);
  const toggle=(key,defaultOpen=false)=>setExpanded(old=>({...old,[key]:!(old[key]??defaultOpen)}));
  useEffect(()=>{
    const reveal=event=>{const id=event.detail?.collectionId;
      if(id)setExpanded(old=>({...old,...Object.fromEntries(collectionParentChain(collections,id)
        .map(item=>[`collection:${item}`,true]))}));};
    window.addEventListener('pakpost:local-collection-reveal',reveal);
    return()=>window.removeEventListener('pakpost:local-collection-reveal',reveal);
  },[collections]);
  useEffect(()=>{
    if(!revealDraft){if(disclosureCache)disclosureCache.revealKey=null;return;}
    const {collectionId,folderPath=[]}=revealDraft;
    const keys=[...collectionParentChain(collections,collectionId).map(id=>`collection:${id}`),...folderPath.map((_,index)=>`${collectionId}:${JSON.stringify(folderPath.slice(0,index+1))}`)];
    // Returning to an unchanged active request must not undo manual collapse.
    const revealKey=JSON.stringify([keys,activeTarget?.requestId||null,activeTarget?.exampleId||null]);
    if(disclosureCache?.revealKey===revealKey)return;
    if(disclosureCache)disclosureCache.revealKey=revealKey;
    setExpanded(old=>({...old,...Object.fromEntries(keys.map(key=>[key,true]))}));
  },[revealDraft]);
  useEffect(()=>{
    if(!expandAllSignal || (expandAllSignal.scope && expandAllSignal.scope !== 'local'))return;
    const ids = expandAllSignal.collectionIds;
    const targets = ids ? collections.filter(c=>ids.includes(c.id)) : collections;
    setExpanded(old=>({...old,...Object.fromEntries(collectLocalExpansionKeys(targets).map(key=>[key,expandAllSignal.open]))}));
  },[expandAllSignal]);
  const openMenu=(event,info)=>{
    if(info.type!=='collection'){
      group.clear();
      const key=localTargetKey(info);
      if(!selectedKeys.has(key)){setSelection([key]);selectionAnchor.current=key;}
    }else clearSelection();
    popupAt(event,setMenu,info);
  };
  useEffect(()=>{if(!menu)return;const close=e=>{if(!e.target.closest?.('.pp-collection-popup'))setMenu(null)};
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setMenu(null);}};
    window.addEventListener('pointerdown',close);window.addEventListener('keydown',escape,true);
    return ()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',escape,true)};
  },[menu]);
  const drop=(e,targetCollectionId,targetFolderPath=[],beforeRequestId,placement='before')=>{
    if(readOnly)return;
    const source=readFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME);
    if(source){
      if(typeof source.collectionId==='string'&&Array.isArray(source.folderPath)){
        if(source.bulkItems){
          afterAction(onAction({action:'bulkMove',items:source.bulkItems,targetCollectionId,targetFolderPath}),clearSelection);
        }else onMoveFolder?.({...source,targetCollectionId,targetFolderPath});
      }
      endFolderDrag();
      return;
    }
    try{
      const data=readRequestDrag(e.dataTransfer,DRAG_MIME);
      if(!data || typeof data.collectionId!=='string' || typeof data.requestId!=='string')return;
      if(data.bulkItems){
        afterAction(onAction({action:'bulkMove',items:data.bulkItems,targetCollectionId,targetFolderPath,beforeRequestId,placement}),clearSelection);
      }else if(data.requestId!==beforeRequestId)onMove({...data,targetCollectionId,targetFolderPath,beforeRequestId,placement});
    }catch{/* Ignore malformed drops from outside the workbench. */}
    finally{endFolderDrag();endRequestDrag();}
  };
  const matchingCollections=useMemo(()=>{const term=search.toLowerCase();return term?new Set(collections.filter(col=>(col.requests||[]).some(r=>`${r.name||r.requestName} ${r.url||''}`.toLowerCase().includes(term))).map(col=>col.id)):null;},[collections,search]);
  const collectionNodes=useMemo(()=>visibleCollectionNodes(collections,{sort:collectionSort,search,
    isOpen:col=>expanded[`collection:${col.id}`]===true,
    requestMatches:col=>matchingCollections?.has(col.id)||false}),[collections,collectionSort,search,expanded,matchingCollections]);
  const group=useCollectionGroup({collections,visibleIds:collectionNodes.map(n=>n.collection.id),scopeKey:`local:${search}`,enabled:!readOnly,onApply:operation=>onAction({...operation,action:operation.action==='delete'?'deleteCollectionGroup':'moveCollectionGroup'}),onNotice,onSelect:clearSelection});
  const denseTree=useMemo(()=>collectionNodes.reduce((count,{collection:col})=>
    count+(search||expanded[`collection:${col.id}`]===true?(col.requests||[]).length+Object.keys(col.folderDocs||{}).length:0),0)>=400,[collectionNodes,search,expanded]);
  const moveCollection=moveDialog?collections.find(c=>c.id===moveDialog.collectionId):null;
  const destinationCollection=moveDialog?collections.find(c=>c.id===moveDialog.targetCollectionId):null;
  const sourcePaths=moveDialog?localFolderPaths(moveCollection):[];
  const moveTargets=moveDialog&&moveDialog.folderPath?.length?
    (moveDialog.targetCollectionId===moveDialog.collectionId?
      localFolderMoveTargets(moveCollection,moveDialog.folderPath):
      [[],...localFolderPaths(destinationCollection)]):[];
  const visibleKeys=()=>collectionNodes.flatMap(({collection:col})=>{
    if(!search&&expanded[`collection:${col.id}`]!==true)return [];
    const tree=cachedTree(col);
    return collectLocalVisibleKeys(tree,col.id,expanded,search);
  });
  const choose=(event,item)=>{
    group.clear();
    event.currentTarget.focus({preventScroll:true});
    const key=localTargetKey(item),modified=event.ctrlKey||event.metaKey||event.shiftKey;
    if(modified){event.preventDefault();event.stopPropagation();}
    const result=selectCloudItem(selection,selectionAnchor.current,key,event.shiftKey?visibleKeys():[key],{toggle:event.ctrlKey||event.metaKey,range:event.shiftKey});
    setSelection(result.keys);selectionAnchor.current=result.anchor;
    return !modified;
  };
  const dragDetails=(event,item)=>{
    if(readOnly){event.preventDefault();return null;}
    if(selection.length<=1||!selectedKeys.has(localTargetKey(item)))return {};
    try{return localGroupDragDetails(collections,selection.map(localTargetFromKey));}
    catch(error){event.preventDefault();onNotice?.(error.message);return null;}
  };
  const rowSelection=item=>{
    const key=localTargetKey(item);
    const current=item.type==='request'&&activeTarget?.collectionId===item.collectionId&&activeTarget.requestId===item.requestId;
    return {'data-local-select-key':key,'aria-pressed':selectedKeys.has(key),'aria-current':current?'page':undefined};
  };
  const openBulk=(action,keys=selection)=>{
    if(readOnly||!keys.length||keys.length>MAX_LOCAL_BULK_ITEMS)return;
    const items=keys.map(localTargetFromKey);
    setMenu(null);
    setBulkDialog({action,items,targetCollectionId:items[0].collectionId,targetFolderPath:[]});
  };
  const onKeys=event=>{
    if(readOnly||menu||bulkDialog||moveDialog||newFolder||event.defaultPrevented)return;
    const element=event.target;
    if(element.closest?.('[data-collection-select-key]'))return;
    if(element.closest?.('input,textarea,select,[contenteditable],[role="dialog"],[role="menu"]'))return;
    const focusedKey=element.closest?.('[data-local-select-key]')?.dataset.localSelectKey;
    if(event.key==='Escape'){clearSelection();return;}
    if(!focusedKey)return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){
      event.preventDefault();event.stopPropagation();setSelection(visibleKeys());selectionAnchor.current=focusedKey;return;
    }
    if(event.key==='Delete'||event.key==='Backspace'){
      event.preventDefault();event.stopPropagation();
      openBulk('bulkDelete',selectedKeys.has(focusedKey)?selection:[focusedKey]);
    }
  };
  const bulkAllowed=selection.length<=MAX_LOCAL_BULK_ITEMS;
  const bulkMovable=bulkAllowed&&selection.length>0&&selection.every(key=>localTargetFromKey(key).type!=='example');
  const bulkDestination=bulkDialog&&collections.find(c=>c.id===bulkDialog.targetCollectionId);
  return <div className={`pp-local-collections${denseTree?' pp-dense-tree':''}`} aria-label="Local collections" onKeyDown={onKeys}>
    {group.controls}
    {!readOnly&&selection.length>1&&<div className="pp-cloud-selection-toolbar"><span>{selection.length} selected{!bulkAllowed?` (max ${MAX_LOCAL_BULK_ITEMS})`:null}</span>
      <button type="button" disabled={!bulkMovable} onClick={()=>openBulk('bulkMove')}>Move</button>
      <button type="button" disabled={!bulkAllowed} onClick={()=>openBulk('bulkDelete')}>Delete</button>
      <button type="button" aria-label="Clear Local selection" onClick={clearSelection}>Clear</button>
    </div>}
    {dragging&&<div className={`pp-collection-root-zone ${dropTarget==='root-zone'?'pp-folder-drop-target':''}`} role="region" aria-label="Move collection or folder to Local root"
      onDragOver={e=>{if(isCollectionDrag(e.dataTransfer)||isFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME)){
        e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget('root-zone');
      }}}
      onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget(old=>old==='root-zone'?'':old);}}
      onDrop={e=>{
        e.preventDefault();e.stopPropagation();setDropTarget('');
        const item=readCollectionDrag(e.dataTransfer);
        if(item?.scope==='local'){endCollectionDrag();if(item.collectionIds?.length>1)group.apply({action:'move',ids:item.collectionIds,targetId:null,placement:'root'});else onMoveCollection?.(item.collectionId,null,'root');return;}
        const folder=readFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME);
        if(folder?.collectionId){
          if(folder.bulkItems){
            afterAction(onAction({action:'bulkMove',items:folder.bulkItems,targetCollectionId:folder.collectionId,targetFolderPath:[]}),clearSelection);
          }else onMoveFolder?.({...folder,targetCollectionId:folder.collectionId,targetFolderPath:[]});
          endFolderDrag();
        }
      }}>
      Drop a collection or folder here to move it to root
    </div>}
    {collectionNodes.map(({collection:col,depth})=>{
      const key=`collection:${col.id}`;const opened=!!search||expanded[key]===true;
      // Closed Local collections keep their expansion state, not a hidden DOM subtree.
      const tree=opened?cachedTree(col):null;
      return <div key={col.id} className="pp-local-collection" onDragOver={e=>{if(isLocalDrag(e.dataTransfer)){e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget(key);}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget(old=>old===key?'':old);}} onDrop={e=>{
        if(isCollectionDrag(e.dataTransfer))return;
        e.preventDefault();e.stopPropagation();setDropTarget('');drop(e,col.id,[]);
      }}>
        <div className={`pp-local-collection-head pp-tree-item-container ${dropTarget===key?'pp-folder-drop-target':''} ${dropTarget===`${key}:inside`?'pp-collection-drop-target':''} ${dropTarget===`${key}:before`?'pp-collection-drop-before':''} ${dropTarget===`${key}:after`?'pp-collection-drop-after':''}`} style={{'--pp-tree-depth':depth}}
          draggable onDragStart={e=>{group.start(e,col.id,{scope:'local'});}}
          onDragEnd={()=>{endCollectionDrag();setDropTarget('');}}
          onDragOver={e=>{if(isCollectionDrag(e.dataTransfer)){
            e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget(`${key}:${collectionDropPosition(e,{collections,targetId:col.id})}`);
          }else if(isLocalDrag(e.dataTransfer)){e.preventDefault();e.stopPropagation();setDropTarget(key);}}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget('');}}
          onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');
            const data=readCollectionDrag(e.dataTransfer);
            if(data){
              const placement=collectionDropPosition(e,{collections,targetId:col.id,sourceId:data.collectionId});
              endCollectionDrag();if(data.scope==='local'){if(data.collectionIds?.length>1)group.apply({action:'move',ids:data.collectionIds,targetId:col.id,placement});else onMoveCollection?.(data.collectionId,col.id,placement);}return;
            }
            drop(e,col.id,[]);
          }}>
          <button type="button" draggable onDragStart={e=>{group.start(e,col.id,{scope:'local'});}}
            className="pp-tree-row pp-explorer-tree-row" {...group.row(col.id)} data-pp-active-collection={activeTarget?.collectionId===col.id?'true':undefined} onClick={e=>{if(e.target.closest?.('[data-collection-disclosure]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){if(e.detail<2)toggle(key);return;}if(group.choose(e,col.id)&&e.detail<2)toggle(key);}} onDoubleClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.target.closest?.('[data-collection-disclosure]')&&(!menuActions||menuActions.includes('variables')))onAction({action:'variables',collectionId:col.id,name:col.name});}} onKeyDown={e=>{group.keys(e,col.id);if(e.defaultPrevented)return;handleExplorerDisclosure(e,opened,()=>toggle(key));}} title={`${col.name} · Click to expand/collapse; double-click for settings. Drag to reorder or nest`} aria-expanded={opened} onContextMenu={e=>openMenu(e,{type:'collection',collectionId:col.id,name:col.name})}>
            <span data-collection-disclosure className="pp-collection-disclosure" aria-hidden="true" title={opened?'Collapse collection':'Expand collection'}>{opened?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</span><FolderClosed className="pp-cloud-folder-icon" size={15}/><span>{col.name}</span><small>{col.requests.length}</small>
          </button>
          <div className="pp-tree-actions">
            <button className="pp-tree-action" type="button" title="New request in collection" aria-label={`New request in ${col.name}`} onClick={()=>onAction({action:'newRequest',collectionId:col.id,folderPath:[]})}><Plus size={15}/></button>
            <button className="pp-tree-action" type="button" title="Collection actions" aria-label={`Actions for collection ${col.name}`} onClick={e=>openMenu(e,{type:'collection',collectionId:col.id,name:col.name})}><Settings2 size={14}/></button>
          </div>
        </div>
        <div className={`pp-collection-motion ${opened?'is-open':''}`} aria-hidden={!opened} inert={!opened}>
          <div className="pp-collection-motion-inner">{opened&&tree&&<LocalCollectionBranch node={tree} requestLabel={requestLabel} activePendingTabId={activeTarget?.collectionId===col.id?activeTarget.pendingTabId:null} dragDetails={dragDetails} choose={choose} rowSelection={rowSelection} virtualize={denseTree&&readExplorerRendering()==='optimized'} collectionId={col.id} depth={depth} search={search} onOpen={onOpen} onOpenExample={onOpenExample} onMenu={openMenu} expanded={expanded} toggle={toggle} onMove={drop} pendingTabs={pendingTabs} onOpenPending={onOpenPending} dropTarget={dropTarget} setDropTarget={setDropTarget}/>}</div>
        </div>
      </div>;
    })}
    {bulkDialog&&createPortal(<Dialog title={bulkDialog.action==='bulkDelete'?'Delete Local items?':'Move Local items'}
      subtitle={bulkDialog.action==='bulkDelete'?'Selected folders include their contents. Open unsaved drafts are preserved.':'Move selected requests and folders into a collection or folder.'} onClose={()=>setBulkDialog(null)}>
      <form className="pp-folder-move-form" onSubmit={e=>{
        e.preventDefault();
        afterAction(onAction(bulkDialog),()=>{clearSelection();setBulkDialog(null);});
      }}>
        <p>{bulkDialog.items.filter(i=>i.type==='folder').length} folder(s), {bulkDialog.items.filter(i=>i.type==='request').length} request(s), {bulkDialog.items.filter(i=>i.type==='example').length} example(s) selected.</p>
        {bulkDialog.action==='bulkMove'&&<>
          <label>Destination collection<select aria-label="Bulk Local destination collection" value={bulkDialog.targetCollectionId} onChange={e=>setBulkDialog(old=>({...old,targetCollectionId:e.target.value,targetFolderPath:[]}))}>
            {collections.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Destination folder<select aria-label="Bulk Local destination folder" value={JSON.stringify(bulkDialog.targetFolderPath)} onChange={e=>setBulkDialog(old=>({...old,targetFolderPath:JSON.parse(e.target.value)}))}>
            {[[],...localFolderPaths(bulkDestination)].map(path=><option key={JSON.stringify(path)} value={JSON.stringify(path)}>{path.length?path.join(' / '):'Collection root'}</option>)}
          </select></label>
        </>}
        <div className="pp-action-dialog-buttons"><button type="button" onClick={()=>setBulkDialog(null)}>Cancel</button>
          <button autoFocus={bulkDialog.action==='bulkDelete'} type="submit" className={bulkDialog.action==='bulkDelete'?'pp-modal-submit pp-destructive-confirm':'pp-modal-submit'}>{bulkDialog.action==='bulkDelete'?'Delete selected':'Move selected'}</button></div>
      </form>
    </Dialog>,document.body)}
    {moveDialog&&createPortal(<Dialog title="Move Local folder" subtitle="Move a folder and all nested requests/documentation to any Local collection." onClose={()=>setMoveDialog(null)}>
      <form className="pp-folder-move-form" onSubmit={e=>{
        e.preventDefault();
        if(!moveDialog.folderPath.length)return;
        afterAction(onMoveFolder?.({collectionId:moveDialog.collectionId,folderPath:moveDialog.folderPath,
          targetCollectionId:moveDialog.targetCollectionId,targetFolderPath:moveDialog.targetFolderPath}),()=>setMoveDialog(null),true);
      }}>
        <label htmlFor="pp-local-folder-move-source">Folder to move</label>
        <select id="pp-local-folder-move-source" autoFocus value={JSON.stringify(moveDialog.folderPath)}
          onChange={e=>setMoveDialog(old=>({...old,folderPath:JSON.parse(e.target.value),targetFolderPath:[]}))}>
          <option value="[]">Select a folder…</option>
          {sourcePaths.map(path=><option key={JSON.stringify(path)} value={JSON.stringify(path)}>{path.join(' / ')}</option>)}
        </select>
        {!sourcePaths.length&&<p className="pp-folder-move-note">This collection has no folders yet. Create a folder first.</p>}
        <label htmlFor="pp-local-folder-move-collection">Destination collection</label>
        <select id="pp-local-folder-move-collection" value={moveDialog.targetCollectionId}
          onChange={e=>setMoveDialog(old=>({...old,targetCollectionId:e.target.value,targetFolderPath:[]}))}>
          {collections.map(col=><option key={col.id} value={col.id}>{col.name}</option>)}
        </select>
        <label htmlFor="pp-local-folder-move-target">Destination folder</label>
        <select id="pp-local-folder-move-target" disabled={!moveDialog.folderPath.length} value={JSON.stringify(moveDialog.targetFolderPath)}
          onChange={e=>setMoveDialog(old=>({...old,targetFolderPath:JSON.parse(e.target.value)}))}>
          {moveTargets.map(path=><option key={JSON.stringify(path)} value={JSON.stringify(path)}>{path.length?path.join(' / '):'Collection root'}</option>)}
        </select>
        <div className="pp-action-dialog-buttons"><button type="button" onClick={()=>setMoveDialog(null)}>Cancel</button>
          <button type="submit" disabled={!moveDialog.folderPath.length} className="pp-modal-submit">Move folder</button></div>
      </form>
    </Dialog>,document.body)}
    {newFolder&&createPortal(<Dialog title="New subfolder" subtitle="Create a folder inside the selected Local folder." onClose={()=>setNewFolder(null)}>
      <form className="modal-form" onSubmit={e=>{e.preventDefault();const name=newFolder.name.trim();if(!name)return;
        const col=collections.find(c=>c.id===newFolder.collectionId);
        const path=[...newFolder.folderPath,name];
        if(localFolderPaths(col).some(p=>JSON.stringify(p)===JSON.stringify(path))){setNewFolder(old=>({...old,error:'A folder with this name already exists.'}));return;}
        afterAction(onAction({...newFolder,action:'newFolder',name}),()=>setNewFolder(null),true);}}>
        <label>Folder name<input autoFocus aria-label="New subfolder name" maxLength={120} value={newFolder.name} onChange={e=>setNewFolder(old=>({...old,name:e.target.value,error:''}))}/></label>
        {newFolder.error&&<p role="alert">{newFolder.error}</p>}
        <div className="pp-action-dialog-buttons"><button type="button" onClick={()=>setNewFolder(null)}>Cancel</button><button type="submit" className="pp-modal-submit" disabled={!newFolder.name.trim()}>Create folder</button></div>
      </form>
    </Dialog>,document.body)}
    {menu&&createPortal(<div role="menu" className="pp-collection-popup" style={{'--pp-menu-x':`${menu.x}px`,'--pp-menu-y':`${menu.y}px`}}>
      {!readOnly&&menu.type!=='collection'&&selection.length>1&&selectedKeys.has(localTargetKey(menu))?<>
        <MenuActionItem action="moveFolder" disabled={!bulkMovable} onClick={()=>openBulk('bulkMove')}>Move selected</MenuActionItem>
        <MenuActionItem action="deleteRequest" disabled={!bulkAllowed} danger onClick={()=>openBulk('bulkDelete')}>Delete selected</MenuActionItem>
      </>:(menuActions?(menu.type==='collection'?[...menus.collection.slice(0,1),['newFolder','New folder'],...menus.collection.slice(1)]:menus[menu.type]).filter(([action])=>menuActions.includes(action)):menus[menu.type].filter(([action])=>action!=='versionHistory')).map(([action,label])=><MenuActionItem key={action} action={action} danger={action.startsWith('delete')} onClick={()=>{if(action==='newFolder'){setNewFolder({...menu,folderPath:menu.folderPath||[],name:''});}else if(action==='organizeCollection'){onOrganizeCollection?.(menu.collectionId);}else if(action==='moveFolder'||action==='organizeFolders'){setMoveDialog({collectionId:menu.collectionId,targetCollectionId:menu.collectionId,folderPath:action==='moveFolder'?menu.folderPath:[],targetFolderPath:[]});}else if(action==='deleteExample'){openBulk('bulkDelete',[localTargetKey(menu)]);}else onAction({...menu,action});setMenu(null);}}>{label}</MenuActionItem>)}
    </div>,document.body)}
  </div>;
}
