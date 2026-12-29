import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {History} from 'lucide-react';
import {MenuActionItem} from '../../../components/ui/MenuActionItem.jsx';
import {historyEntryId,historyTabTarget,findHistoryEntry,historyDraft} from '../services/historyWorkbenchView.js';

// Keep only the history ID in menu state. Resolve the live payload each render.
export function HistoryExplorerList({recent,activeHistoryId,canOpenDraft,onOpen,onOpenDraft}) {
  const [menu,setMenu]=useState(null);
  const menuRef=useRef(null),triggerRef=useRef(null);
  const entry=menu?findHistoryEntry(recent,menu.id):null;
  const draftAllowed=canOpenDraft&&!!historyDraft(entry);
  function close(restore=false){
    setMenu(null);
    if(restore&&triggerRef.current?.isConnected)triggerRef.current.focus({preventScroll:true});
    triggerRef.current=null;
  }
  function show(e,item,keyboard=false){
    e.preventDefault();e.stopPropagation();
    const row=e.currentTarget,rect=row.getBoundingClientRect();
    triggerRef.current=row;
    setMenu({id:historyEntryId(item),x:Math.max(8,Math.min(keyboard?rect.left:e.clientX,window.innerWidth-232)),y:Math.max(8,Math.min(keyboard?rect.bottom:e.clientY,window.innerHeight-110))});
  }
  useEffect(()=>{
    if(!menu)return;
    if(!entry){setMenu(null);triggerRef.current=null;return;}
    menuRef.current?.querySelector('[role="menuitem"]')?.focus({preventScroll:true});
    const outside=e=>{if(!menuRef.current?.contains(e.target))close();};
    const dismiss=()=>close();
    const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',key,true);
    window.addEventListener('resize',dismiss);
    window.addEventListener('scroll',dismiss,true);
    return()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',key,true);
      window.removeEventListener('resize',dismiss);
      window.removeEventListener('scroll',dismiss,true);
    };
  },[menu,entry]);
  function menuKeys(e){
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();
    const items=[...menuRef.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    if(!items.length)return;
    const i=items.indexOf(document.activeElement);
    items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus({preventScroll:true});
  }
  return <>
    {recent.length?<div className="pp-side-scroll">{recent.map(r=>{
      const id=historyEntryId(r);
      return <button type="button" key={id} className="pp-history-item" aria-current={activeHistoryId===id?'page':undefined} aria-haspopup="menu" onClick={()=>{close();onOpen(r);}} onContextMenu={e=>show(e,r)} onKeyDown={e=>{if((e.shiftKey&&e.key==='F10')||e.key==='ContextMenu')show(e,r,true);}}>
        <span className={`pp-http-label ${r.method.toLowerCase()}`}>{r.method}</span><span className="pp-history-main"><strong>{historyTabTarget(r).name}</strong><small>{r.url}</small></span><span className={r.status<400?'pp-history-ok':'pp-history-bad'}>{r.status}</span>
      </button>;
    })}</div>:<div className="pp-explorer-empty"><History size={23}/><strong>No history yet</strong><span>Requests you send during this session will appear here.</span></div>}
    {menu&&entry&&createPortal(<div ref={menuRef} className="pp-collection-popup" role="menu" aria-label="History actions" style={{'--pp-menu-x':`${menu.x}px`,'--pp-menu-y':`${menu.y}px`}} onKeyDown={menuKeys}>
      <MenuActionItem action="versionHistory" onClick={()=>{close(true);onOpen(entry);}}>Open</MenuActionItem>
      <MenuActionItem action="newRequest" disabled={!draftAllowed} onClick={()=>{if(!draftAllowed)return;close(true);onOpenDraft(menu.id);}}>Open as new request</MenuActionItem>
    </div>,document.body)}
  </>;
}
