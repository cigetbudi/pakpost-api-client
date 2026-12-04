import React, {useEffect, useMemo, useRef, useState} from 'react';
import {requestKey} from '../services/cloudSelection.js';
import {ExplorerRequestWindow} from './ExplorerRequestWindow.jsx';
import {
  CLOUD_REQUEST_INITIAL_ROWS,
  filterCloudRequests,
  nextCloudRequestCount,
  visibleCloudRequestCount,
} from '../services/cloudRenderBudget.js';

// Large branches load progressively. Dense simple branches window loaded rows;
// selection remains based on all loaded keys, not only mounted buttons.
export function CloudRequestRows({requests, search, sortByName, depth, renderRequest, selection, choose, onContextMenu, virtualize=false}) {
  const rows = useMemo(() => filterCloudRequests(requests, search, sortByName), [requests, search, sortByName]);
  const selectedKeys = useMemo(() => new Set(selection), [selection]);
  const [requested, setRequested] = useState(CLOUD_REQUEST_INITIAL_ROWS);
  const sentinelRef = useRef(null);
  const count = visibleCloudRequestCount(rows.length, requested);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || count >= rows.length || typeof IntersectionObserver === 'undefined') return;
    const scrollRoot = sentinel.closest('.pp-side-scroll');
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setRequested(current => nextCloudRequestCount(rows.length, current));
      }
    }, {root: scrollRoot || null, rootMargin: '240px 0px'});
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [count, rows.length]);

  const loaded=useMemo(()=>rows.slice(0,count),[rows,count]);
  const keys=useMemo(()=>loaded.map(request=>requestKey(request.id)),[loaded]);
  return <>
    <ExplorerRequestWindow rows={loaded} enabled={virtualize} cloudKeys={keys} renderRow={request => {
      const key = requestKey(request.id);
      const selected = selectedKeys.has(key);
      return <React.Fragment key={request.id}>{renderRequest(request, depth, {
        'data-cloud-select-key': key,
        bulkDragIds: selection.includes(key)&&selection.length>1&&selection.every(k=>k.startsWith('request:'))?selection.map(k=>k.slice(8)):null,
        blockBulkDrag: selection.includes(key)&&selection.length>1&&(!selection.every(k=>k.startsWith('request:'))||selection.length>200),
        'aria-pressed': selected,
        className: selected ? 'pp-cloud-selected' : '',
        onClick: event => choose(event, key),
        onContextMenu: event => onContextMenu(event, key),
      })}</React.Fragment>;
    }}/>
    {count < rows.length && <div ref={sentinelRef} className="pp-cloud-more-requests">
      <button type="button" onClick={() => setRequested(current => nextCloudRequestCount(rows.length, current))}
        aria-label={`Show more requests, ${rows.length - count} remaining`}>
        Show more requests ({count} of {rows.length})
      </button>
    </div>}
  </>;
}
