// Drain only the isolated QuickJS microtask queue; no host timers or I/O.
// A promise waiting for an unavailable capability fails instead of hanging Send.
export function settleSandboxPromise(vm,runtime,handle,deadline) {
  let jobsRemaining=20000;
  try {
    for(;;){
      if(Date.now()>deadline)throw Error('Script execution timed out.');
      const state=vm.getPromiseState(handle);
      if(state.type==='fulfilled'){
        if(state.notAPromise)return {value:handle.dup()};
        return {value:state.value};
      }
      if(state.type==='rejected')return {error:state.error};
      if(jobsRemaining<=0)throw Error('Script promise job limit exceeded.');
      const jobs=runtime.executePendingJobs(Math.min(64,jobsRemaining));
      if(jobs.error)return {error:jobs.error};
      if(!jobs.value)throw Error('Script promise did not settle (external asynchronous operations are not supported).');
      jobsRemaining-=jobs.value;
    }
  } finally {handle.dispose();}
}

// Wait only while an explicitly installed capability has outstanding work.
export async function settleSandboxAsyncPromise(vm,runtime,handle,deadline,pending){
  let jobsRemaining=20000;
  try{
    for(;;){
      if(Date.now()>deadline)throw Error('Script execution timed out.');
      const state=vm.getPromiseState(handle);
      if(state.type==='fulfilled')return {value:state.notAPromise?handle.dup():state.value};
      if(state.type==='rejected')return {error:state.error};
      if(jobsRemaining<=0)throw Error('Script promise job limit exceeded.');
      const jobs=runtime.executePendingJobs(Math.min(64,jobsRemaining));
      if(jobs.error)return {error:jobs.error};
      jobsRemaining-=jobs.value;
      if(!jobs.value){if(!pending())throw Error('Script promise did not settle.');await new Promise(resolve=>setTimeout(resolve,5));}
      // Yield occasionally, even for guest-only promise chains.
      else if(jobsRemaining%512===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
  }finally{handle.dispose();}
}
