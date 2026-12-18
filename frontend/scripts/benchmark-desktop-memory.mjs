import {readdirSync,readFileSync} from 'node:fs';
const root=Number(process.argv[2]);
if(!Number.isSafeInteger(root)||root<=0)throw Error('Usage: node scripts/benchmark-desktop-memory.mjs <desktop PID>');
const statuses=new Map();
for(const entry of readdirSync('/proc')){
  if(!/^\d+$/.test(entry))continue;
  try{const text=readFileSync(`/proc/${entry}/status`,'utf8');statuses.set(Number(entry),{parent:Number(text.match(/^PPid:\s+(\d+)/m)?.[1]),rss:Number(text.match(/^VmRSS:\s+(\d+)/m)?.[1]||0)});}catch{}
}
if(!statuses.has(root))throw Error('PID not found');
const ids=new Set([root]);let changed=true;
while(changed){changed=false;for(const [pid,s] of statuses)if(ids.has(s.parent)&&!ids.has(pid)){ids.add(pid);changed=true;}}
let rss=0,pss=0,missing=0;
for(const pid of ids){rss+=statuses.get(pid).rss;try{const text=readFileSync(`/proc/${pid}/smaps_rollup`,'utf8'),value=text.match(/^Pss:\s+(\d+)/m);if(!value)throw Error();pss+=Number(value[1]);}catch{missing++;}}
console.log(JSON.stringify({rootPid:root,processes:ids.size,rssMiB:+(rss/1024).toFixed(2),pssMiB:+(pss/1024).toFixed(2),missingPss:missing},null,2));
console.log('RSS may count shared pages twice; PSS excludes unreadable processes. Only descendants included. Compare identical workloads.');
