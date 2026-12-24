import React from 'react';
const labels={attempt:'Remaining attempt',session:'Session duration',collection:'Load collection settings',pre:'Pre-request scripts',prepare:'Prepare request',transport:'Transport round trip',post:'Post-response scripts',finalize:'Finalize response'};
const tones={attempt:'var(--muted)',session:'var(--accent)',collection:'var(--yellow)',pre:'#9472d9',prepare:'#659db8',transport:'var(--accent)',post:'var(--green)',finalize:'var(--muted)'};
const format=n=>`${n.toFixed(1)} ms`;
export function RequestTimeline({result,pending=false}){
  const timeline=result?.requestTimeline;
  if(!timeline||timeline.version!==1||!Array.isArray(timeline.stages)||!Number.isFinite(timeline.totalMs)||timeline.totalMs<0)
    return <div className="pp-response-empty"><strong>{pending?'Measuring session…':'No timing data'}</strong><p>{pending?'Disconnect or wait for the session to finish.':'Send a request to measure its execution timeline. Saved examples do not contain a live timeline.'}</p></div>;
  const stages=timeline.stages.filter(s=>Object.hasOwn(labels,s.id)&&Number.isFinite(s.elapsedMs)&&s.elapsedMs>=0);
  return <div style={{padding:'16px',display:'grid',gap:14,alignContent:'start',width:'100%'}} aria-label="Request timeline">
    <div><strong style={{fontSize:20,fontVariantNumeric:'tabular-nums'}}>{format(timeline.totalMs)}</strong><div className="pp-muted-small">Measured workbench execution · {timeline.transport}</div></div>
    <div style={{display:'flex',height:8,overflow:'hidden',borderRadius:4,background:'var(--surface2)'}} aria-hidden="true">
      {stages.map(s=><div key={s.id} style={{width:`${timeline.totalMs?100*s.elapsedMs/timeline.totalMs:0}%`,background:tones[s.id]}}/>)}
    </div>
    {stages.map(s=><div key={s.id} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:6,alignItems:'center',fontSize:12}}>
      <span style={{display:'flex',alignItems:'center',gap:7}}><span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:tones[s.id]}}/>{labels[s.id]}</span><span style={{fontVariantNumeric:'tabular-nums'}}>{format(s.elapsedMs)}</span>
      <div style={{gridColumn:'1 / -1',height:4,borderRadius:4,background:'var(--surface2)',overflow:'hidden'}} aria-hidden="true"><div style={{height:'100%',width:`${timeline.totalMs?Math.min(100,100*s.elapsedMs/timeline.totalMs):0}%`,background:tones[s.id]}}/></div>
    </div>)}
    {Number.isFinite(timeline.reportedMs)&&<div className="pp-muted-small">Transport-reported HTTP time: {format(timeline.reportedMs)}</div>}
    <p className="pp-muted-small">{timeline.stages.some(s=>s.id==='session')?'Elapsed session includes connection setup and received messages. It is not an HTTP round trip.':'Round trip includes transport overhead and response decoding. DNS, TCP, TLS, TTFB and redirect timings are not available from this measurement.'}</p>
  </div>;
}
