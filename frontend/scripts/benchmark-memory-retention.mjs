import {readdirSync,readFileSync,appendFileSync} from 'node:fs';
import {createInterface} from 'node:readline';

// Read only Linux /proc. No request data, URLs, environment or credentials.
const root=Number(process.argv[2]);
const file=process.argv[3];
const interval=Number(process.argv[4]||5000);
if(!Number.isSafeInteger(root)||root<=0||!file||!Number.isFinite(interval)||interval<1000)throw Error('Usage: node scripts/benchmark-memory-retention.mjs <PID> <output.jsonl> [interval-ms >=1000]');
const start=Date.now();let label='idle',stopped=false,timer;
const input=createInterface({input:process.stdin,output:process.stdout});
function stop(){if(stopped)return;stopped=true;clearInterval(timer);input.close();}
function sample(){
  const statuses=new Map();
  for(const entry of readdirSync('/proc')){
    if(!/^\d+$/.test(entry))continue;
    try{const text=readFileSync(`/proc/${entry}/status`,'utf8');statuses.set(Number(entry),{name:text.match(/^Name:\s+(.+)$/m)?.[1]||'',parent:Number(text.match(/^PPid:\s+(\d+)/m)?.[1])});}catch{}
  }
  if(!statuses.has(root)){console.log('Root process exited; stop.');stop();return;}
  const ids=new Set([root]);let changed=true;while(changed){changed=false;for(const [pid,s] of statuses)if(ids.has(s.parent)&&!ids.has(pid)){ids.add(pid);changed=true;}}
  const processes=[];let missing=0;
  for(const pid of ids){
    try{
      const text=readFileSync(`/proc/${pid}/smaps_rollup`,'utf8');
      const field=key=>{const value=text.match(new RegExp(`^${key}:\\s+(\\d+)`,'m'));if(!value)throw Error('Missing '+key);return Number(value[1]);};
      processes.push({pid,name:statuses.get(pid).name,rssKiB:field('Rss'),pssKiB:field('Pss'),privateDirtyKiB:field('Private_Dirty')});
    }catch{missing++;}
  }
  const sum=key=>+(processes.reduce((n,p)=>n+p[key],0)/1024).toFixed(2);
  const data={at:new Date().toISOString(),seconds:+((Date.now()-start)/1000).toFixed(1),label,rootPid:root,pssMiB:sum('pssKiB'),rssMiB:sum('rssKiB'),privateDirtyMiB:sum('privateDirtyKiB'),missing,processes};
  appendFileSync(file,JSON.stringify(data)+'\n',{mode:0o600});
  console.log(`${data.seconds}s | ${label} | PSS ${data.pssMiB} MiB | RSS ${data.rssMiB} MiB | private dirty ${data.privateDirtyMiB} MiB${missing?' | missing '+missing:''}`);
}
console.log('Type a phase label and press Enter (idle, plain, scripted, tabs, cooldown, release). Ctrl+C stops. New records are appended to '+file);
input.on('line',text=>{const next=text.trim();if(/^[a-zA-Z0-9_-]{1,32}$/.test(next)){label=next;sample();}else console.log('Use a simple label, e.g. scripted-2.');});
input.on('SIGINT',stop);process.on('SIGINT',stop);input.on('close',stop);
timer=setInterval(sample,interval);sample();
