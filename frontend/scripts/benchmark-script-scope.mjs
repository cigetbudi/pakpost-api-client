// Synthetic, dependency-free microbenchmark. Measures only dynamic snapshots,
// not the real QuickJS, renderer, network, memory or full request latency.
import {performance} from 'node:perf_hooks';
import {DYNAMIC_VARIABLES,dynamicVariableScope,dynamicValue,dynamicScriptValues} from '../src/features/requests/services/dynamicVariables.js';
const oldSnapshot=scope=>Object.fromEntries(Object.keys(DYNAMIC_VARIABLES).map(key=>[key,dynamicValue(key,scope)]));
const count=5000;
function measure(fn,scripted){
  const start=performance.now();let checksum=0;
  for(let i=0;i<count;i++){
    const scope=dynamicVariableScope();
    const first=fn(scope,scripted),second=fn(scope,scripted);
    checksum+=(first?.$guid?.length||0)+(second?.$guid?.length||0);
  }
  return {ms:performance.now()-start,checksum};
}
const current=(scope,scripted)=>scripted?dynamicScriptValues(scope):{};
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
for(const scripted of [false,true]){
  const baseline=[],updated=[];
  measure(oldSnapshot,scripted);measure(current,scripted);
  for(let i=0;i<5;i++){
    const order=i%2?[[current,updated],[oldSnapshot,baseline]]:[[oldSnapshot,baseline],[current,updated]];
    for(const [fn,samples] of order)samples.push(measure(fn,scripted).ms);
  }
  const before=median(baseline),after=median(updated);
  console.log(`${scripted?'Two script phases':'No script'} / ${count} scopes (median of 5): ${before.toFixed(2)} ms -> ${after.toFixed(2)} ms`);
}
