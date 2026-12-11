/** Keyboard focus is independent of selection and the active request tab. */
export const EXPLORER_CLEAR_EVENT='pakpost:explorer-clear-selection';
export const EXPLORER_ROW='button.pp-explorer-tree-row,button.pp-explorer-tree-request,button.pp-explorer-tree-example';
const WINDOW='[data-windowed="true"]';
const MORE='.pp-cloud-more-requests button';
const PROTECTED='.pp-cloud-selection-toolbar,.pp-collection-popup,[role="dialog"],[role="menu"],.pp-action-dialog-buttons';
const HIDDEN='[inert],[hidden],[aria-hidden="true"]';
const windows=new WeakMap();
export function registerExplorerNavigationWindow(element,controller){
  if(!element)return;
  windows.set(element,controller);
  return ()=>{if(windows.get(element)===controller)windows.delete(element);};
}
export function focusExplorerRow(row){
  if(!row||row.disabled||!row.isConnected||row.closest(HIDDEN))return false;
  row.focus({preventScroll:true});
  row.scrollIntoView({block:'nearest',inline:'nearest'});
  return row.ownerDocument.activeElement===row;
}
export function nextExplorerIndex(entries,current,direction){
  for(let i=current+direction;i>=0&&i<entries.length;i+=direction){
    if(entries[i].kind==='more'&&direction<0)continue;
    return i;
  }
  return -1;
}
export function explorerNavigationEntries(root){
  const entries=[];
  for(const element of root.querySelectorAll(`${EXPLORER_ROW},${WINDOW},${MORE}`)){
    if(element.closest(HIDDEN))continue;
    if(element.matches(WINDOW)){
      const controller=windows.get(element);
      if(controller)for(let index=0;index<controller.count;index++)entries.push({kind:'window',element,index,controller});
      continue;
    }
    if(windows.has(element.closest(WINDOW)))continue;
    entries.push({kind:element.matches(MORE)?'more':'row',element});
  }
  return entries;
}
function rowOwner(row){
  if(row?.hasAttribute('data-collection-select-key'))return {kind:'collection',owner:null};
  const cloud=row?.closest('.pp-cloud-folders');
  if(cloud)return {kind:'cloud',owner:cloud};
  const local=row?.closest('.pp-local-collections');
  return local?{kind:'local',owner:local}:null;
}
function rowForTarget(root,target){
  const direct=target?.closest?.(EXPLORER_ROW);
  if(direct&&root.contains(direct))return direct;
  // The disclosure and action buttons belong to a row, but are not rows themselves.
  if(target?.closest?.('.pp-tree-action,.pp-endpoint-example-toggle')){
    const row=target.closest('.pp-tree-item-container')?.querySelector(EXPLORER_ROW);
    if(row&&root.contains(row))return row;
  }
  return null;
}
export function clearExplorerSelection(root,keep=null){
  const win=root.ownerDocument.defaultView;
  win.dispatchEvent(new win.CustomEvent(EXPLORER_CLEAR_EVENT,{detail:keep}));
}
/** Only the row itself handles disclosure. No synthetic click on a request. */
export function handleExplorerDisclosure(event,opened,toggle){
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key))return false;
  event.preventDefault();event.stopPropagation();
  if(typeof opened!=='boolean'||(event.key==='ArrowRight')===opened)return true;
  const row=event.currentTarget;
  const root=row.closest('.pp-explorer');
  const cloudKey=row.dataset.cloudSelectKey;
  const doc=row.ownerDocument;
  toggle();
  // Opening/closing Cloud examples switches a virtualized branch to/from the
  // standard renderer. If React remounts the request row, restore its focus.
  if(root&&cloudKey)doc.defaultView.requestAnimationFrame(()=>{
    if(row.isConnected||!root.isConnected||doc.activeElement!==doc.body)return;
    const replacement=Array.from(root.querySelectorAll(EXPLORER_ROW)).find(el=>el.dataset.cloudSelectKey===cloudKey&&!el.closest(HIDDEN));
    if(replacement){focusExplorerRow(replacement);return;}
    for(const list of root.querySelectorAll(WINDOW)){
      if(list.closest(HIDDEN))continue;
      const controller=windows.get(list),index=controller?.indexForCloudKey?.(cloudKey)??-1;
      if(index>=0&&controller.focus(index))break;
    }
  });
  return true;
}
export function installExplorerKeyboard(root){
  if(!root)return ()=>{};
  const doc=root.ownerDocument;
  const clear=(blur=false)=>{
    clearExplorerSelection(root);
    const active=doc.activeElement;
    if(blur){
      root.dataset.ppExplorerDismissed='true';
      if(root.contains(active)&&(rowForTarget(root,active)||active.closest?.('.pp-cloud-selection-toolbar')))active.blur();
    }
  };
  function pointer(event){
    const target=event.target;
    if(target?.closest?.(PROTECTED))return;
    const row=rowForTarget(root,target);
    if(!row){clear(true);return;}
    delete root.dataset.ppExplorerDismissed;
    if(target.closest('.pp-endpoint-example-toggle,[data-collection-disclosure]')){clearExplorerSelection(root);return;}
    clearExplorerSelection(root,rowOwner(row));
  }
  function focus(event){
    const target=event.target;
    if(target?.closest?.(PROTECTED))return;
    const row=rowForTarget(root,target);
    if(row){delete root.dataset.ppExplorerDismissed;clearExplorerSelection(root,rowOwner(row));}else clear();
  }
  function keys(event){
    if(event.defaultPrevented||event.isComposing)return;
    const row=event.target?.closest?.(EXPLORER_ROW);
    if(event.key==='Escape'&&(row||event.target?.closest?.('.pp-cloud-selection-toolbar'))){
      // Popup/modal Escape belongs to its own handler; do not cancel a dialog.
      if(doc.querySelector('.pp-collection-popup,[role="dialog"][aria-modal="true"]'))return;
      event.preventDefault();event.stopPropagation();clear(true);return;
    }
    if(!row||row.closest(HIDDEN)||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const entries=explorerNavigationEntries(root);
    const window=row.closest(WINDOW);
    const index=row.closest('[data-pp-window-index]')?.dataset.ppWindowIndex;
    const current=entries.findIndex(entry=>entry.kind==='window'?entry.element===window&&entry.index===Number(index):entry.element===row);
    if(current<0)return;
    const next=nextExplorerIndex(entries,current,event.key==='ArrowDown'?1:-1);
    if(next<0)return;
    const target=entries[next];
    if(target.kind==='more'){
      // Don't jump over unloaded requests. Trigger the existing paging action;
      // keep focus here until the next page arrives, then Down continues.
      target.element.scrollIntoView({block:'nearest',inline:'nearest'});
      if(!target.element.disabled)target.element.click();
      return;
    }
    const moved=target.kind==='window'?target.controller.focus(target.index):focusExplorerRow(target.element);
    if(moved)clearExplorerSelection(root);
  }
  const pointerMoved=()=>{delete root.dataset.ppExplorerDismissed;};
  root.addEventListener('pointermove',pointerMoved,{passive:true});
  doc.addEventListener('pointerdown',pointer,true);
  doc.addEventListener('focusin',focus,true);
  root.addEventListener('keydown',keys,true);
  return ()=>{
    doc.removeEventListener('pointerdown',pointer,true);
    doc.removeEventListener('focusin',focus,true);
    root.removeEventListener('keydown',keys,true);
    root.removeEventListener('pointermove',pointerMoved);
    delete root.dataset.ppExplorerDismissed;
  };
}
