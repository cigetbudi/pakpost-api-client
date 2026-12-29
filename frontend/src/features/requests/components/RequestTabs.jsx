import {WorkbenchTabActions,SavedExampleTabIcon} from '../../../components/workbench/WorkbenchTabActions.jsx';
import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import { useStore } from 'zustand';
import { AlertTriangle, FolderClosed, History, Layers3, Plus, Pin, X } from 'lucide-react';
import {exampleTabLabel} from '../services/exampleWorkbenchView.js';
import { hasUnsavedMarker, freshRequest } from '../services/draftLifecycle';
import { activeTabScrollDelta } from '../services/tabActions';
import {mixedTabOrder,moveMixedTab} from '../../collections/services/collectionWorkbenchTabs.js';
import { STORAGE_WORKSPACE } from '../../import-export/services/storageScope';

const EMPTY_COLLECTION_TABS=Object.freeze([]);

export function RequestTabs({ store, page, remoteAlerts, snapshot, draftsRef,
  tabDragRef, selectTab, closeTab, showTabContext, setTabMenu, addTab,
  navigate, token, collectionsScope, realtimeStatus, openRequestHistory, collectionWorkbench, onActivateCollection }) {
  // Select individual store slices so only relevant tab mutations notify this UI.
  const openTabs = useStore(store, state => state.openTabs);
  const activeTabId = useStore(store, state => state.activeTabId);
  const setOpenTabs = useStore(store, state => state.setOpenTabs);
  const [dropTarget,setDropTarget]=useState(null);
  const [order,setOrder]=useState([]);
  const collectionTabs=collectionWorkbench?.tabs||EMPTY_COLLECTION_TABS;
  const activeCollectionId=collectionWorkbench?.activeId;
  const visibleRequests=useMemo(()=>activeCollectionId?openTabs.filter(t=>!t.implicitFallback):openTabs,[openTabs,activeCollectionId]);
  const ordered=useMemo(()=>mixedTabOrder(visibleRequests,collectionTabs,collectionWorkbench?.orderRef?.current||order),[visibleRequests,collectionTabs,order,collectionWorkbench?.orderRef]);
  useLayoutEffect(()=>{if(collectionWorkbench?.orderRef)collectionWorkbench.orderRef.current=ordered;},[ordered,collectionWorkbench?.orderRef]);
  const requestsById=useMemo(()=>new Map(openTabs.map(tab=>[tab.id,tab])),[openTabs]);
  const collectionsById=useMemo(()=>new Map(collectionTabs.map(tab=>[tab.id,tab])),[collectionTabs]);
  useLayoutEffect(()=>{if(order.length!==ordered.length||order.some((id,i)=>id!==ordered[i]))setOrder(ordered);},[order,ordered]);
  function dropTab(from,to,placement){
    const next=moveMixedTab(ordered,from,to,placement);
    if(collectionWorkbench?.orderRef)collectionWorkbench.orderRef.current=next;
    setOrder(next);
    const positions=new Map(next.map((id,i)=>[id,i]));
    setOpenTabs(tabs=>[...tabs].sort((a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity)));
  }
  const tabStripRef=useRef(null);
  // Scroll only the horizontal tab strip, never the workbench/page itself.
  useLayoutEffect(()=>{
    const strip=tabStripRef.current;
    if(!strip||page!=='tester')return;
    const active=strip.querySelector('[aria-selected="true"]');
    if(!active)return;
    const bounds=strip.getBoundingClientRect(),tab=active.getBoundingClientRect();
    const plus=strip.querySelector('.pp-new-tab');
    const plusBounds=active===plus?.previousElementSibling?plus.getBoundingClientRect():null;
    const delta=activeTabScrollDelta(bounds,tab,plusBounds);
    if(delta)strip.scrollLeft+=delta;
  },[activeTabId,activeCollectionId,openTabs.length,collectionTabs.length,page]);
  const position=e=>{
    const bounds=e.currentTarget.getBoundingClientRect();
    return e.clientX < bounds.left + bounds.width/2?'before':'after';
  };
  return (
        <div className="pp-tabs-bar">
          <div ref={tabStripRef} className="pp-open-tabs" role="tablist" aria-label="Open requests"
            onDragEnd={()=>setDropTarget(null)} onDrop={()=>setDropTarget(null)}>
            {ordered.map(id=>{
              const collection=collectionsById.get(id);
              if(collection)return <button type="button" role="tab" key={id} aria-selected={page==='tester'&&activeCollectionId===id}
                className={`pp-open-tab pp-collection-tab ${page==='tester'&&activeCollectionId===id?'current':''} ${dropTarget?.id===id?`pp-tab-drop-${dropTarget.placement}`:''}`}
                onClick={()=>onActivateCollection(id)} onContextMenu={e=>showTabContext(e,id)} onKeyDown={e=>{if(e.key==='F10'&&e.shiftKey){e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();setTabMenu({id,x:Math.max(8,Math.min(rect.left,window.innerWidth-224)),y:Math.max(8,Math.min(rect.bottom,window.innerHeight-190))});}}} draggable
                onDragStart={e=>{tabDragRef.current=id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);}}
                onDragOver={e=>{if(!tabDragRef.current||tabDragRef.current===id)return;e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget({id,placement:position(e)});}}
                onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget(null);}}
                onDrop={e=>{e.preventDefault();e.stopPropagation();if(tabDragRef.current)dropTab(tabDragRef.current,id,position(e));tabDragRef.current=null;setDropTarget(null);}}
                onDragEnd={()=>{tabDragRef.current=null;setDropTarget(null);}}>
                {collection.target.kind==='history'?<History size={14} style={{color:'var(--accent)',flexShrink:0}} aria-label="Request history"/>:collection.target.kind==='example'?<SavedExampleTabIcon/>:<FolderClosed size={14} className="pp-collection-tab-icon"/>}{collection.pinned&&<Pin size={12} aria-label="Pinned tab"/>}<span className="pp-tab-name" title={collection.target.kind==='history'?collection.target.url:collection.target.kind==='example'?exampleTabLabel(collection.target):undefined}>{collection.target.kind==='example'?exampleTabLabel(collection.target):collection.target.name}</span>{collection.target.kind==='history'&&!!collection.target.status&&<span className={`pp-tab-status ${collection.target.status>=400?'error':''}`}>{collection.target.status}</span>}{collection.target.kind==='example'&&!!collection.target.result?.statusCode&&<span className={`pp-tab-status ${collection.target.result.statusCode>=400?'error':''}`}>{collection.target.result.statusCode}</span>}
                {collection.dirty&&<span className="pp-unsaved-dot" title="Unsaved collection settings" aria-label="Unsaved changes"/>}
                <span className="pp-tab-x" title={collection.target.kind==='history'?'Close history tab':collection.target.kind==='example'?'Close example tab':'Close collection tab'} onClick={e=>{e.stopPropagation();closeTab(id);}}><X size={13}/></span>
              </button>;
              const t=requestsById.get(id);if(!t)return null;
              return <button role="tab" aria-selected={page === 'tester' && !activeCollectionId && activeTabId === t.id} key={t.id} className={`pp-open-tab ${page === 'tester' && !activeCollectionId && activeTabId === t.id ? 'current' : ''} ${dropTarget?.id===t.id?`pp-tab-drop-${dropTarget.placement}`:''}`} onClick={() => selectTab(t.id)} draggable onDragStart={e=>{tabDragRef.current=t.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',t.id);}} onDragOver={e=>{if(!tabDragRef.current||tabDragRef.current===t.id)return;
              e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget({id:t.id,placement:position(e)});}}
              onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget(null);}}
              onDrop={e=>{e.preventDefault();e.stopPropagation();const from=tabDragRef.current;
                if(from&&from!==t.id)dropTab(from,t.id,position(e));
                tabDragRef.current=null;setDropTarget(null);}}
              onDragEnd={()=>{tabDragRef.current=null;setDropTarget(null);}} onContextMenu={e=>showTabContext(e,t.id)} onKeyDown={e=>{if(e.key==='F10'&&e.shiftKey){e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();setTabMenu({id:t.id,x:Math.max(8,Math.min(rect.left,window.innerWidth-224)),y:Math.max(8,Math.min(rect.bottom,window.innerHeight-190))});}}}><span className={`pp-http-label ${t.method.toLowerCase()}`}>{t.method}</span>{t.pinned&&<Pin size={12} aria-label="Pinned tab"/>}<span className="pp-tab-name" style={t.preview?{fontStyle:'italic'}:undefined} title={t.preview?'Preview tab — click the editor to keep it':undefined}>{t.name}</span>{remoteAlerts[t.id]&&<AlertTriangle size={13} className="pp-conflict-conflict-icon" aria-label="Cloud changed elsewhere"/>}{hasUnsavedMarker(t,t.id===activeTabId?snapshot:draftsRef.current[t.id]) && <span className="pp-unsaved-dot" title="Unsaved changes" aria-label="Unsaved changes"/>}{t.status && <span className={`pp-tab-status ${t.status >= 400 ? 'error' : ''}`}>{t.status}</span>}<span className="pp-tab-x" title="Close tab" onClick={e => { e.stopPropagation(); closeTab(t.id); }}><X size={13}/></span></button>;})}
            {page === 'workspace' && <button className="pp-open-tab current pp-manage-tab" onClick={() => navigate('workspace')}><Layers3 size={14}/> Workspace</button>}
            <button className="pp-new-tab" title="New request tab" onClick={() => addTab(freshRequest('Untitled Request'))}><Plus size={17}/></button>
          </div>
          <WorkbenchTabActions status={token&&collectionsScope===STORAGE_WORKSPACE?({'live':'Live','syncing':'Auto-sync ~5s','connecting':'Connecting…','reconnecting':'Reconnecting…','offline':'Offline'}[realtimeStatus]||'Offline'):token?'Local':'Guest'} onVersions={()=>openRequestHistory(activeTabId)} versionsDisabled={!!activeCollectionId||openTabs.find(t=>t.id===activeTabId)?.source?.scope!=='workspace'||openTabs.find(t=>t.id===activeTabId)?.source?.pending}/>
        </div>
  );
}
