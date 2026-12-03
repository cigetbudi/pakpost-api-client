const schedulers=new WeakMap();
export function subscribeExplorerScroll(root,measure){
  let shared=schedulers.get(root);
  if(!shared){
    const subscribers=new Set();let frame=0;
    const win=root.ownerDocument.defaultView;
    const flush=()=>{
      frame=0;
      const commits=[];
      const viewport=root.getBoundingClientRect();
      for(const subscriber of subscribers){const commit=subscriber(viewport);if(commit)commits.push(commit);}
      for(const commit of commits)commit();
    };
    const schedule=()=>{if(!frame)frame=win.requestAnimationFrame(flush);};
    root.addEventListener('scroll',schedule,{passive:true});
    const resize=typeof win.ResizeObserver==='function'?new win.ResizeObserver(schedule):null;
    resize?.observe(root);
    shared={subscribers,schedule,resize,dispose:()=>{
      root.removeEventListener('scroll',schedule);resize?.disconnect();if(frame)win.cancelAnimationFrame(frame);
      schedulers.delete(root);
    }};
    schedulers.set(root,shared);
  }
  shared.subscribers.add(measure);shared.schedule();
  return {schedule:shared.schedule,observe:node=>shared.resize?.observe(node),unsubscribe:node=>{
    if(node)shared.resize?.unobserve(node);
    shared.subscribers.delete(measure);
    if(!shared.subscribers.size)shared.dispose();
  }};
}
