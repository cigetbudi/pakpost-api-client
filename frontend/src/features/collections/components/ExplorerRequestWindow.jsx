import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {EXPLORER_ROW,focusExplorerRow,registerExplorerNavigationWindow} from '../services/explorerKeyboard.js';
import {subscribeExplorerScroll} from '../services/explorerScrollScheduler.js';
import {registerCloudVirtualKeys} from '../services/cloudVirtualSelection.js';
import {requestWindowSegments,sameRequestSegments} from '../services/explorerRequestWindow.js';

// A branch-local window shares its scroll scheduler with every other branch.
// Collection/folder controls stay mounted, while only visible request rows and
// small overscan are mounted. Standard mode retains the original DOM.
export function ExplorerRequestWindow({rows,enabled,renderRow,cloudKeys=null}){
  if(!enabled||!rows.length)return <>{rows.map(renderRow)}</>;
  return <WindowedRows rows={rows} renderRow={renderRow} cloudKeys={cloudKeys}/>;
}
function WindowedRows({rows,renderRow,cloudKeys}){
  const anchorRef=useRef(null),scheduleRef=useRef(null),pointerPin=useRef(null);
  const keyIndex=useMemo(()=>new Map(rows.map((row,index)=>[String(row.windowKey??row.id),index])),[rows]);
  const cloudIndex=useMemo(()=>{const map=new Map();if(cloudKeys)rows.forEach((row,index)=>{for(const key of [String(row.id),`request:${row.id}`])if(!map.has(key))map.set(key,index);});return map;},[rows,cloudKeys]);
  const [windowState,setWindowState]=useState({height:28,segments:[]});
  const measured=useRef(windowState);
  useLayoutEffect(()=>{
    const anchor=anchorRef.current,root=anchor?.closest('.pp-side-scroll');
    if(!root)return;
    const doc=anchor.ownerDocument,win=doc.defaultView;
    const rowKey=target=>{const row=target?.closest?.('[data-pp-request-window-key]');return row&&row.parentElement===anchor?row.dataset.ppWindowIdentity:null;};
    const measure=viewport=>{
      const bounds=anchor.getBoundingClientRect();
      const height=win.matchMedia('(max-width:760px) and (pointer:coarse)').matches?40:28;
      const pins=[keyIndex.get(rowKey(doc.activeElement)),keyIndex.get(pointerPin.current)];
      const segments=requestWindowSegments(rows.length,viewport.top-bounds.top,viewport.height,height,pins);
      const previous=measured.current;
      if(previous.height===height&&sameRequestSegments(previous.segments,segments))return;
      return ()=>{const next={height,segments};measured.current=next;setWindowState(next);};
    };
    measure(root.getBoundingClientRect())?.();
    const subscription=subscribeExplorerScroll(root,measure);
    subscription.observe(anchor);scheduleRef.current=subscription.schedule;
    const observer=typeof win.IntersectionObserver==='function'?new win.IntersectionObserver(subscription.schedule,{root,rootMargin:'300px'}):null;
    observer?.observe(anchor);
    const down=e=>{if(e.button===0){pointerPin.current=rowKey(e.target);subscription.schedule();}};
    // The pointer drag transport dispatches drop/dragend from its own listeners.
    // Clear only after that event has finished; do not unmount the drag source.
    const release=()=>{pointerPin.current=null;subscription.schedule();};
    anchor.addEventListener('pointerdown',down,true);
    anchor.addEventListener('focusin',subscription.schedule);
    anchor.addEventListener('focusout',subscription.schedule);
    for(const event of ['pointerup','pointercancel','dragend','blur'])win.addEventListener(event,release);
    return()=>{
      scheduleRef.current=null;observer?.disconnect();subscription.unsubscribe(anchor);
      anchor.removeEventListener('pointerdown',down,true);
      anchor.removeEventListener('focusin',subscription.schedule);
      anchor.removeEventListener('focusout',subscription.schedule);
      for(const event of ['pointerup','pointercancel','dragend','blur'])win.removeEventListener(event,release);
    };
  },[rows.length,keyIndex]);
  useLayoutEffect(()=>{scheduleRef.current?.();});
  useLayoutEffect(()=>cloudKeys?registerCloudVirtualKeys(anchorRef.current,cloudKeys):undefined,[cloudKeys]);
  useLayoutEffect(()=>{
    const anchor=anchorRef.current,root=anchor?.closest('.pp-side-scroll');
    if(!root)return;
    return registerExplorerNavigationWindow(anchor,{
      count:rows.length,
      indexForCloudKey:key=>cloudKeys?(cloudIndex.get(key)??-1):rows.findIndex(row=>String(row.id)===key||`request:${row.id}`===key),
      focus(index){
        if(index<0||index>=rows.length||!anchor.isConnected)return false;
        const find=()=>anchor.querySelector(`[data-pp-window-index="${index}"]`)?.querySelector(EXPLORER_ROW);
        let target=find();
        if(!target){
          const current=anchor.ownerDocument.activeElement?.closest('[data-pp-window-index]');
          const currentIndex=current?.parentElement===anchor?Number(current.dataset.ppWindowIndex):-1;
          const viewport=root.getBoundingClientRect(),bounds=anchor.getBoundingClientRect();
          const height=measured.current.height;
          const segments=requestWindowSegments(rows.length,viewport.top-bounds.top,viewport.height,height,[index,currentIndex,keyIndex.get(pointerPin.current)]);
          const next={height,segments};
          measured.current=next;
          // Called from a native keyboard event, not React render/effect.
          flushSync(()=>setWindowState(next));
          target=find();
        }
        return focusExplorerRow(target);
      },
    });
  },[rows,keyIndex,cloudKeys,cloudIndex]);
  const {height,segments}=windowState;
  // After a filter/delete, a previously committed range may exceed the new count.
  // Clamp it before rendering; the layout effect recalculates the new window.
  const children=[];let cursor=0;
  const spacer=(start,end)=>{if(end>start)children.push(<div key={`gap:${start}:${end}`} aria-hidden="true" data-pp-window-spacer="true" style={{height:(end-start)*height}}/>);};
  for(const [rawStart,rawEnd] of segments){
    const start=Math.min(rows.length,rawStart),end=Math.min(rows.length,rawEnd);
    spacer(cursor,start);
    for(let i=start;i<end;i++){
      const row=rows[i];children.push(<div className="pp-request-window-row" key={row.windowKey??row.id} data-pp-window-index={i} data-pp-window-identity={String(row.windowKey??row.id)} data-pp-request-window-key={String(row.id)}>{renderRow(row,i)}</div>);
    }
    cursor=end;
  }
  spacer(cursor,rows.length);
  return <div ref={anchorRef} className={`pp-explorer-request-window${cloudKeys?' pp-cloud-windowed-list':''}`} data-windowed="true" data-pp-total-rows={rows.length} style={{'--pp-request-window-height':`${height}px`}}>{children}</div>;
}
