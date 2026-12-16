import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import {selectCloudItem} from '../services/cloudSelection.js';
import {EXPLORER_CLEAR_EVENT} from '../services/explorerKeyboard.js';
import {collectionGroupDrag,planCollectionDeletion,planCollectionMove} from '../services/collectionGroup.js';
import {startCollectionDrag,collectionParentChain} from '../services/collectionHierarchy.js';

export function useCollectionGroup({collections,visibleIds,scopeKey,enabled=true,onApply,onNotice,onSelect}){
  const [ids,setIds]=useState([]),[dialog,setDialog]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const anchor=useRef(''),locked=useRef(false),epoch=useRef(0);
  useEffect(()=>{epoch.current++;setIds([]);setDialog(null);anchor.current='';},[scopeKey,enabled]);
  useEffect(()=>{setIds(old=>old.filter(id=>collections.some(c=>c.id===id)));},[collections]);
  const clear=()=>{setIds(old=>old.length?[]:old);anchor.current='';};
  useEffect(()=>{
    const dismiss=event=>{if(event.detail?.kind!=='collection')clear();};
    window.addEventListener(EXPLORER_CLEAR_EVENT,dismiss);
    return()=>window.removeEventListener(EXPLORER_CLEAR_EVENT,dismiss);
  },[]);
  function choose(e,id){
    if(!enabled)return true;
    if(locked.current)return false;onSelect?.();e.currentTarget.focus({preventScroll:true});
    const modified=e.ctrlKey||e.metaKey||e.shiftKey;
    const next=selectCloudItem(ids,anchor.current,id,visibleIds,{toggle:e.ctrlKey||e.metaKey,range:e.shiftKey});
    setIds(next.keys);anchor.current=next.anchor;return !modified;
  }
  function open(action,selected=ids){
    if(!enabled||locked.current||!selected.length)return;
    setError('');setDialog({action,ids:[...selected],placement:'root',targetId:''});
  }
  function keys(e,id){
    if(!enabled||dialog||locked.current||e.defaultPrevented)return;
    const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
    if(key==='escape'||mod&&key==='a'||mod&&key==='m'||key==='delete'||key==='backspace'||key===' '||e.shiftKey&&['arrowup','arrowdown'].includes(key)){
      e.preventDefault();e.stopPropagation();onSelect?.();
      if(key==='escape')clear();else if(mod&&key==='a'){setIds([...visibleIds]);anchor.current=id;}
      else if(key===' '){const next=selectCloudItem(ids,anchor.current,id,visibleIds,{toggle:true});setIds(next.keys);anchor.current=next.anchor;}
      else if(e.shiftKey&&['arrowup','arrowdown'].includes(key)){
        const target=visibleIds[visibleIds.indexOf(id)+(key==='arrowup'?-1:1)];
        if(target){const next=selectCloudItem(ids,anchor.current||id,target,visibleIds,{range:true});setIds(next.keys);anchor.current=next.anchor;
          const rows=e.currentTarget.closest('.pp-explorer')?.querySelectorAll('[data-collection-select-key]')||[];
          Array.from(rows).find(row=>row.dataset.collectionSelectKey===target)?.focus();}
      }
      else open(mod&&key==='m'?'move':'delete',ids.includes(id)?ids:[id]);
    }
  }
  function start(e,id,payload){
    if(!enabled||locked.current){e.preventDefault();return;}
    e.stopPropagation();onSelect?.();
    try{startCollectionDrag(e.dataTransfer,{...payload,...collectionGroupDrag(collections,ids,id)});}catch(err){e.preventDefault();onNotice?.(err.message);}
  }
  async function apply(operation,fromDialog=false){
    if(!enabled||locked.current)return;
    const runEpoch=epoch.current;locked.current=true;setBusy(true);setError('');
    try{
      if(operation.action==='delete')planCollectionDeletion(collections,operation.ids);else planCollectionMove(collections,operation.ids,operation.targetId,operation.placement);
      const result=await onApply(operation);
      if(result===false)throw Error('Operation failed. Review the notification and refresh before retrying.');
      if(epoch.current===runEpoch){clear();setDialog(null);}
    }catch(err){if(epoch.current===runEpoch){if(fromDialog)setError(err.message);else onNotice?.(err.message);}}
    finally{locked.current=false;setBusy(false);}
  }
  const controls=enabled?<>
    {ids.length>1&&<div className="pp-cloud-selection-toolbar"><span>{ids.length} collection(s) selected</span><button type="button" disabled={busy} onClick={()=>open('move')}>Move</button><button type="button" disabled={busy} onClick={()=>open('delete')}>Delete</button><button type="button" onClick={clear}>Clear</button></div>}
    {dialog&&createPortal(<Dialog title={dialog.action==='delete'?'Delete selected collections?':'Move selected collections'} subtitle={dialog.action==='delete'?'All requests in the selected collections will be deleted. Unselected subcollections are protected.':'Move the selected collections with their entire subtree.'} onClose={()=>{if(!busy)setDialog(null);}}>
      <form className="pp-folder-move-form" onSubmit={e=>{e.preventDefault();apply(dialog,true);}}>
        <p>{dialog.ids.length} collection(s) selected.</p>
        {dialog.action==='move'&&<><label>Placement<select value={dialog.placement} disabled={busy} onChange={e=>setDialog(old=>({...old,placement:e.target.value,targetId:''}))}><option value="root">Collection root (last)</option><option value="inside">Inside collection</option><option value="before">Before collection</option><option value="after">After collection</option></select></label>
        {dialog.placement!=='root'&&<label>Destination<select required value={dialog.targetId} disabled={busy} onChange={e=>setDialog(old=>({...old,targetId:e.target.value}))}><option value="">Choose collection…</option>{collections.filter(c=>!collectionParentChain(collections,c.id).some(id=>dialog.ids.includes(id))).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}</>}
        {error&&<p role="alert" className="form-error">{error}</p>}
        <div className="pp-action-dialog-buttons"><button type="button" disabled={busy} onClick={()=>setDialog(null)}>Cancel</button><button type="submit" className={dialog.action==='delete'?'pp-modal-submit pp-destructive-confirm':'pp-modal-submit'} disabled={busy||dialog.action==='move'&&dialog.placement!=='root'&&!dialog.targetId}>{busy?'Working…':dialog.action==='delete'?'Delete selected':'Move selected'}</button></div>
      </form>
    </Dialog>,document.body)}
  </>:null;
  return {ids,clear,choose,keys,start,apply,controls,row:id=>({'data-collection-select-key':id,'aria-pressed':ids.includes(id)})};
}
