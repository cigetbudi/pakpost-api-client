/** Single writer: replace queued (not in-flight) snapshots with the latest one. */
export function createLatestSnapshotWriter(write,onError=()=>{}){
  let queued=null,running=null;
  async function drain(){
    while(queued!==null){
      const value=queued;queued=null;
      try{await write(value);}catch(error){onError(error);}
    }
  }
  function enqueue(value){
    queued=value;
    if(!running)running=Promise.resolve().then(drain).finally(()=>{
      running=null;
      if(queued!==null)return enqueue(queued);
    });
    return running;
  }
  return {enqueue};
}
