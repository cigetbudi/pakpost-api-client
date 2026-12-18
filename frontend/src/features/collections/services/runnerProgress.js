// The engine keeps exact results and counters; only UI publication is batched.
export function createRunnerProgressPublisher(publish,{delayMs=80,schedule=setTimeout,cancel=clearTimeout}={}){
  let timer=null,latest=null,closed=false;
  function flush(){if(timer!==null){cancel(timer);timer=null;}if(!closed&&latest!==null){const next=latest;latest=null;publish(next);}}
  return {
    push(summary){if(closed)return;latest=summary;if(summary.status!=='running'||summary.completed===0){flush();return;}if(timer===null)timer=schedule(()=>{timer=null;flush();},delayMs);},
    flush,
    close(){closed=true;latest=null;if(timer!==null){cancel(timer);timer=null;}},
  };
}
