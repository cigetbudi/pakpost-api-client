/** Pointer transport for internal explorer DnD. Existing move handlers and permission
 * checks remain authoritative. No native OS drag image or external file handling.
 * Synthetic bubbling events are scoped to this explorer and carry in-memory data.
 */
import {readGroupDragPreview} from './groupDrag.js';
import {endCollectionDrag} from './collectionHierarchy.js';
import {endFolderDrag} from './folderDrag.js';
import {endRequestDrag} from './requestDrag.js';

export function createExplorerTransfer() {
  const data = new Map();
  return {
    effectAllowed: 'move', dropEffect: 'none', files: [],
    get types() { return [...data.keys()]; },
    setData(type, value) { data.set(String(type), String(value)); },
    getData(type) { return data.get(String(type)) || ''; },
    clearData(type) { if (type == null) data.clear(); else data.delete(String(type)); },
    setDragImage() {},
  };
}
export const passedDragThreshold = (x, y, startX, startY) =>
  Math.hypot(x - startX, y - startY) >= 6;

export function installExplorerPointerDrag(root) {
  if (!root) return () => {};
  const doc = root.ownerDocument, win = doc.defaultView;
  let session = null, preview = null, frame = 0, suppressClick = false, clickTimer = 0;
  function fire(target, type, s, relatedTarget = null) {
    if (!target) return false;
    const event = new win.MouseEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      clientX: s.x, clientY: s.y, button: 0, buttons: type === 'drop' ? 0 : 1,
      relatedTarget,
    });
    Object.defineProperty(event, 'dataTransfer', {value: s.transfer});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function makePreview(source,transfer) {
    const row = source.matches('.pp-tree-row,.pp-tree-request') ? source :
      source.querySelector('.pp-tree-row,.pp-tree-request') || source;
    const node = doc.createElement('div');
    node.className = 'pp-pointer-drag-preview';
    node.setAttribute('aria-hidden', 'true');
    const group=readGroupDragPreview(transfer);
    if(group){
      node.classList.add('pp-pointer-drag-group');
      const heading=doc.createElement('div');heading.className='pp-drag-group-heading';
      heading.textContent=`${group.count} items`;node.append(heading);
      for(const item of group.rows){
        const entry=doc.createElement('div');entry.className='pp-drag-group-row';
        if(item.method){const method=doc.createElement('span');method.className=`pp-http-label ${String(item.method).toLowerCase()}`;method.textContent=item.method;entry.append(method);}
        const label=doc.createElement('span');label.className='pp-drag-label';label.textContent=item.label;entry.append(label);node.append(entry);
      }
      if(group.count>group.rows.length){const more=doc.createElement('div');more.className='pp-drag-group-more';more.textContent=`+${group.count-group.rows.length} more`;node.append(more);}
      doc.body.append(node);return node;
    }
    const badge = row.querySelector('.pp-http-label');
    if (badge) {
      const copy = doc.createElement('span');
      copy.className = badge.className;
      copy.textContent = badge.textContent;
      node.append(copy);
    }
    const label = doc.createElement('span');
    label.className = 'pp-drag-label';
    const name = row.querySelector('.pp-tree-name') ||
      [...row.querySelectorAll('span')].find(el => !el.matches('.pp-http-label,.pp-tree-disclosure-slot,[data-collection-disclosure]') && el.textContent.trim());
    label.textContent = name?.textContent?.trim() || row.textContent.trim() || 'Move item';
    node.append(label);
    doc.body.append(node);
    return node;
  }
  function updateTarget(s) {
    if (preview) {
      preview.style.left = `${Math.max(4, Math.min(s.x + 12, win.innerWidth - preview.offsetWidth - 4))}px`;
      preview.style.top = `${Math.max(4, Math.min(s.y + 12, win.innerHeight - preview.offsetHeight - 4))}px`;
    }
    const hit = doc.elementFromPoint(s.x, s.y);
    const target = hit && root.contains(hit) ? hit : null;
    if (s.target !== target) {
      fire(s.target, 'dragleave', s, target);
      s.target = target;
      fire(target, 'dragenter', s);
    }
    s.allowed = fire(target, 'dragover', s);
  }
  function scrollTick() {
    frame = 0;
    const s = session;
    if (!s?.started) return;
    const hit = doc.elementFromPoint(s.x, s.y);
    if (hit && root.contains(hit)) {
      for (let el = hit; el && root.contains(el); el = el.parentElement) {
        if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(win.getComputedStyle(el).overflowY)) continue;
        const rect = el.getBoundingClientRect();
        const delta = s.y < rect.top + 32 ? -12 : s.y > rect.bottom - 32 ? 12 : 0;
        if (delta) { const before = el.scrollTop; el.scrollTop += delta; if (el.scrollTop !== before) updateTarget(s); }
        break;
      }
    }
    frame = win.requestAnimationFrame(scrollTick);
  }
  function finish(shouldDrop) {
    const s = session;
    session = null;
    if (!s?.started) return;
    suppressClick = true;
    win.clearTimeout(clickTimer);
    clickTimer = win.setTimeout(() => { suppressClick = false; }, 350);
    try {
      if (shouldDrop) {
        updateTarget(s);
        if (s.allowed && s.target && root.contains(s.target)) fire(s.target, 'drop', s);
      }
      fire(s.target, 'dragleave', s);
      fire(s.source.isConnected ? s.source : win, 'dragend', s);
    } finally {
      try { if (root.hasPointerCapture?.(s.id)) root.releasePointerCapture(s.id); } catch {}
      endCollectionDrag(); endFolderDrag(); endRequestDrag();
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0; preview?.remove(); preview = null;
      doc.documentElement.classList.remove('pp-pointer-dragging');
    }
  }
  function down(e) {
    if (session || e.button !== 0 || !e.isPrimary || e.pointerType === 'touch' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const el = e.target;
    if (!el?.closest || el.closest('input,textarea,select,[contenteditable],.pp-tree-action,.pp-tree-example,.pp-endpoint-example-toggle,[data-collection-disclosure]')) return;
    const source = el.closest('[draggable="true"]');
    if (!source || !root.contains(source) || !source.closest('.pp-tree-item-container')) return;
    session = {id:e.pointerId, source, x:e.clientX, y:e.clientY, startX:e.clientX, startY:e.clientY,
      started:false, transfer:createExplorerTransfer(), target:null, allowed:false};
  }
  function move(e) {
    const s = session;
    if (!s || e.pointerId !== s.id) return;
    s.x = e.clientX; s.y = e.clientY;
    if (!(e.buttons & 1)) { finish(false); return; }
    if (!s.started) {
      if (!passedDragThreshold(s.x,s.y,s.startX,s.startY)) return;
      if (!s.source.isConnected) { finish(false); return; }
      fire(s.source,'dragstart',s);
      if (!s.transfer.types.length) { finish(false); return; }
      s.started = true;
      try { root.setPointerCapture?.(s.id); } catch {}
      doc.documentElement.classList.add('pp-pointer-dragging');
      preview = makePreview(s.source,s.transfer);
      win.getSelection()?.removeAllRanges();
      frame = win.requestAnimationFrame(scrollTick);
    }
    e.preventDefault(); updateTarget(s);
  }
  function up(e) {
    if (session?.id !== e.pointerId) return;
    session.x = e.clientX; session.y = e.clientY;
    if (session.started) e.preventDefault();
    finish(true);
  }
  function cancel() { finish(false); }
  function key(e) { if (e.key === 'Escape' && session) { e.preventDefault(); cancel(); } }
  function nativeStart(e) { if (e.isTrusted && session && root.contains(e.target)) e.preventDefault(); }
  function click(e) { if (e.ctrlKey||e.metaKey||e.shiftKey) { suppressClick=false; return; } if (suppressClick && root.contains(e.target) && e.detail > 0) { e.preventDefault(); e.stopImmediatePropagation(); suppressClick = false; } }
  const listeners = [[root,'pointerdown',down,true],[win,'pointermove',move,{capture:true,passive:false}],
    [win,'pointerup',up,true],[win,'pointercancel',cancel,true],[win,'blur',cancel,false],
    [win,'keydown',key,true],[root,'dragstart',nativeStart,true],[win,'click',click,true]];
  for (const [target,type,fn,options] of listeners) target.addEventListener(type,fn,options);
  return () => {
    cancel(); win.clearTimeout(clickTimer); suppressClick = false;
    for (const [target,type,fn,options] of listeners) target.removeEventListener(type,fn,options);
  };
}
