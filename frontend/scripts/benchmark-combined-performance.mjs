import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const path='frontend/src/features/collections/services/collectionHierarchy.js';
const ref=process.argv[2]||'19be85a48684627e4f80092fa2869298b809ac2c';
if(!/^[a-f0-9]{7,40}$/i.test(ref))throw Error('Pass a baseline commit SHA');
const load=source=>import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const before=await load(execFileSync('git',['show',`${ref}:${path}`],{cwd:root,encoding:'utf8'}));
const after=await load(readFileSync(new URL(`../../${path}`,import.meta.url),'utf8'));
const sample=fn=>{const start=performance.now();for(let i=0;i<8;i++)fn();return (performance.now()-start)/8;};
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const results=[];
for(const size of [200,1000]){
  const items=Array.from({length:size},(_,i)=>({id:String(i),name:`Collection ${(i*7919)%size}`,sortOrder:i}));
  for(const sort of ['name-asc','name-desc','manual']){
    const a=()=>before.visibleCollectionNodes(items,{sort}),b=()=>after.visibleCollectionNodes(items,{sort});
    assert.deepEqual(a(),b());
    a();b();const x=[],y=[];
    for(let i=0;i<3;i++){if(i%2){y.push(sample(b));x.push(sample(a));}else{x.push(sample(a));y.push(sample(b));}}
    const old=median(x),now=median(y);
    results.push({collections:size,sort,beforeMs:+old.toFixed(3),afterMs:+now.toFixed(3),speedup:+(old/now).toFixed(2)});
  }
}
console.log('Synthetic collection hierarchy benchmark; not UI FPS, RAM, DB or startup. Milliseconds per operation.');
console.table(results);
