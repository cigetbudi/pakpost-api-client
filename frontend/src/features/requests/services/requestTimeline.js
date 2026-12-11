/** Monotonic client-side elapsed times; no network phase is inferred. */
export function createRequestTimeline(transport,clock=()=>performance.now()){
  const mode=['native','browser','proxy','extension'].includes(transport)?transport:'unknown';
  const stages=[];
  const start=clock();let previous=start;
  return {
    mark(id){const next=Math.max(previous,clock());stages.push({id,elapsedMs:next-previous});previous=next;},
    finish(reportedMs){return {version:1,transport:mode,totalMs:previous-start,stages:stages.map(s=>({...s})),reportedMs:Number.isFinite(reportedMs)&&reportedMs>=0?reportedMs:null};}
  };
}
