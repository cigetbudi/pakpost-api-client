import {WorkbenchTabActions,SavedExampleTabIcon} from '../../components/workbench/WorkbenchTabActions.jsx';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Copy,FolderClosed,Pin,PinOff,Plus,X} from 'lucide-react';
import {activeTabScrollDelta} from '../requests/services/tabActions.js';

export function protocolTag(protocol,draft){return protocol==='graphql'?(draft.mode==='subscription'?'SUB':'GQL'):({websocket:'WS',grpc:'gRPC',sse:'SSE'})[protocol];}

export function ProtocolTabs({protocol,tabs,active,limit,onSelect,onNew,onClose,onDuplicate,onPin,onReorder,storageLabel='Local',storageStatus,storageStatusTitle,onVersions,versionsDisabled}){
  const strip=useRef(null),drag=useRef(null),menuRef=useRef(null);
  const [drop,setDrop]=useState(null),[menu,setMenu]=useState(null);
  const signature=tabs.map(t=>`${t.id}:${t.draft.name}:${t.draft.mode}:${t.pinned}`).join('|');
  useLayoutEffect(()=>{
    const el=strip.current;if(!el)return;
    const reveal=()=>{const selected=el.querySelector('[aria-selected="true"]');if(!selected)return;const plus=el.querySelector('.pp-new-tab');const delta=activeTabScrollDelta(el.getBoundingClientRect(),selected.getBoundingClientRect(),selected===plus?.previousElementSibling?plus.getBoundingClientRect():null);if(delta)el.scrollLeft+=delta;};
    reveal();const observer=typeof ResizeObserver==='function'?new ResizeObserver(reveal):null;observer?.observe(el);return()=>observer?.disconnect();
  },[active,signature]);
  useEffect(()=>{if(!menu)return;const dismiss=e=>{if(!menuRef.current?.contains(e.target))setMenu(null);};const key=e=>{if(e.key==='Escape')setMenu(null);};document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',key);};},[menu]);
  function openMenu(e,id){e.preventDefault();e.stopPropagation();const rect=e.currentTarget.getBoundingClientRect();setMenu({id,x:e.clientX||rect.left,y:e.clientY||rect.bottom});}
  const placement=e=>e.clientX<e.currentTarget.getBoundingClientRect().left+e.currentTarget.getBoundingClientRect().width/2?'before':'after';
  const target=tabs.find(t=>t.id===menu?.id);
  const others=target&&tabs.some(t=>t.id!==target.id&&!t.pinned);
  const right=target&&tabs.slice(tabs.indexOf(target)+1).some(t=>!t.pinned);
  function action(fn){setMenu(null);fn();}
  return <div className="pp-tabs-bar pp-proto-tabbar"><div ref={strip} className="pp-open-tabs" role="tablist" aria-label="Protocol request tabs" onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY;}}>
    {tabs.map(t=><div key={t.id} role="tab" tabIndex={t.id===active?0:-1} aria-selected={t.id===active} aria-label={t.draft.name||'Untitled'} className={`pp-open-tab ${t.example||t.collectionSettings?'pp-collection-tab':''} ${t.id===active?'current':''} ${drop?.id===t.id?`pp-tab-drop-${drop.where}`:''}`} draggable onClick={()=>onSelect(t.id)} onContextMenu={e=>openMenu(e,t.id)} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(t.id);}else if(e.key==='F10'&&e.shiftKey)openMenu(e,t.id);else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const i=tabs.findIndex(x=>x.id===t.id),next=tabs[e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];onSelect(next.id);strip.current?.querySelectorAll('[role=tab]')[tabs.indexOf(next)]?.focus({preventScroll:true});}}} onDragStart={e=>{drag.current=t.id;e.dataTransfer.setData('text/plain',t.id);e.dataTransfer.effectAllowed='move';}} onDragOver={e=>{if(drag.current&&drag.current!==t.id){e.preventDefault();e.dataTransfer.dropEffect='move';setDrop({id:t.id,where:placement(e)});}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrop(null);}} onDrop={e=>{e.preventDefault();if(drag.current)onReorder(drag.current,t.id,placement(e));drag.current=null;setDrop(null);}} onDragEnd={()=>{drag.current=null;setDrop(null);}}>
      {t.example?<SavedExampleTabIcon/>:t.collectionSettings?<FolderClosed size={14} className="pp-collection-tab-icon"/>:<span className="pp-http-label pp-proto-type">{protocolTag(protocol,t.draft)}</span>}{t.pinned&&<Pin size={12} aria-label="Pinned tab"/>}<span className="pp-tab-name" title={t.draft.name}>{t.draft.name||'Untitled'}</span>{t.dirty&&<span className="pp-unsaved-dot" aria-label="Unsaved changes" title="Unsaved changes"/>}{!!(t.example?.statusCode||t.statusCode)&&<span className={`pp-tab-status ${(t.example?.statusCode||t.statusCode)>=400?'error':''}`}>{t.example?.statusCode||t.statusCode}</span>}<button type="button" className="pp-tab-x" aria-label={`Close ${t.draft.name}`} title="Close tab" onClick={e=>{e.stopPropagation();onClose(t.id,'close');}}><X size={13}/></button>
    </div>)}<button type="button" className="pp-new-tab" aria-label="New protocol tab" title="New request tab" disabled={tabs.length>=limit} onClick={onNew}><Plus size={17}/></button>
  </div><WorkbenchTabActions status={storageStatus||storageLabel} statusTitle={storageStatusTitle} online={storageStatus==='Synced'} onVersions={onVersions} versionsDisabled={versionsDisabled} versionsTitle="Protocol library versions"/>
  {target&&createPortal(<div ref={menuRef} className="pp-tab-context" role="menu" aria-label="Protocol tab actions" style={{'--pp-menu-x':`${menu.x}px`,'--pp-menu-y':`${menu.y}px`}}>
    <button role="menuitem" onClick={()=>action(()=>onPin(target.id))}>{target.pinned?<PinOff size={14}/>:<Pin size={14}/>} {target.pinned?'Unpin tab':'Pin tab'}</button>
    <button role="menuitem" disabled={tabs.length>=limit||!!target.example||!!target.collectionSettings} onClick={()=>action(()=>onDuplicate(target.id))}><Copy size={14}/> Duplicate tab</button>
    <button role="menuitem" onClick={()=>action(()=>onClose(target.id,'close'))}><X size={14}/> Close tab</button>
    <button role="menuitem" disabled={!others} onClick={()=>action(()=>onClose(target.id,'others'))}>Close others</button>
    <button role="menuitem" disabled={!right} onClick={()=>action(()=>onClose(target.id,'right'))}>Close tabs to the right</button>
  </div>,document.body)}</div>;
}
