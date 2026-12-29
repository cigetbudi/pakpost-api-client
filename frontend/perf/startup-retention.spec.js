import {test, expect} from '@playwright/test';
import {performance} from 'node:perf_hooks';

const origin='http://127.0.0.1:4174';
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
const round=n=>Math.round(n*100)/100;
async function isolate(context){
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/api/auth/session')return route.fulfill({status:200,json:{authenticated:false}});
    if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/hubs/'))return route.fulfill({status:404,json:{}});
    return route.continue();
  });
}
async function openWorkbench(page){
  const start=performance.now();
  await page.goto(origin,{waitUntil:'load'});
  await expect(page.locator('.pp-url-field input')).toBeVisible();
  const readyMs=round(performance.now()-start);
  const navigation=await page.evaluate(()=>{
    const n=performance.getEntriesByType('navigation')[0];
    const paints=Object.fromEntries(performance.getEntriesByType('paint').map(p=>[p.name,p.startTime]));
    return {domContentLoadedMs:n.domContentLoadedEventEnd,loadMs:n.loadEventEnd,firstContentfulPaintMs:paints['first-contentful-paint']??null};
  });
  return {readyMs,...navigation};
}
async function heapSample(page,cdp,label){
  // Forced GC makes retained JS heap more comparable, not total process RAM.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await cdp.send('HeapProfiler.collectGarbage');
  const {usedSize,totalSize}=await cdp.send('Runtime.getHeapUsage');
  const {nodes,documents,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
  return {label,heapMiB:round(usedSize/1048576),heapCapacityMiB:round(totalSize/1048576),nodes,documents,jsEventListeners};
}

test('guest startup samples and retained heap after repeated tab cycles',async({browser})=>{
  const startup=[];
  for(let i=0;i<5;i++){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
    try{await isolate(context);startup.push(await openWorkbench(await context.newPage()));}
    finally{await context.close();}
  }
  console.log('STARTUP_PROFILE',JSON.stringify({samples:startup,medianReadyMs:median(startup.map(s=>s.readyMs))}));
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
  let page;
  const errors=[];
  const record=(kind,message)=>{
    if(errors.length>=20)errors.shift();
    errors.push({kind,message:String(message).slice(0,4000)});
  };
  try{
    await isolate(context);
    page=await context.newPage();
    page.on('pageerror',error=>record('pageerror',error.stack||error.message));
    page.on('console',message=>{if(message.type()==='error')record('console.error',message.text());});
    page.on('crash',()=>record('crash','Chromium page crashed'));
    await openWorkbench(page);
    const cdp=await context.newCDPSession(page);
    const strip=page.getByRole('tablist',{name:'Open requests'});
    const tabs=strip.getByRole('tab');
    // FastTooltip migrates title to data-pp-tip on hover/focus. Use stable controls.
    const add=strip.locator('button.pp-new-tab');
    await expect(tabs).toHaveCount(1);
    // Warm up the tab path once, then compare equivalent one-tab idle states.
    const cycle=async()=>{
      for(let i=0;i<8;i++){
        await test.step(`Open and edit tab ${i+1}`,async()=>{
          await add.click({timeout:5000});
          await expect(tabs).toHaveCount(i+2);
          const url=page.locator('.pp-url-field input');
          const value=`https://example.test/profiling/${i}`;
          await url.fill(value,{timeout:5000});
          await expect(url).toHaveValue(value);
          await expect(page.locator('.pp-app-fallback')).toHaveCount(0);
          await expect(add).toBeVisible({timeout:5000});
        });
      }
      await expect(tabs).toHaveCount(9);
      for(let i=0;i<8;i++){
        await test.step(`Close edited tab ${8-i}`,async()=>{
          const tab=tabs.last();
          await tab.click({timeout:5000});
          await expect(tab).toHaveAttribute('aria-selected','true');
          await tab.hover({timeout:5000});
          await tab.locator('.pp-tab-x').click({timeout:5000});
          const discard=page.getByRole('button',{name:'Discard & close',exact:true});
          // Closing can be immediate if draft normalization left no changes.
          await expect.poll(async()=>await discard.isVisible()||await tabs.count()===8-i,{timeout:5000}).toBe(true);
          if(await discard.isVisible())await discard.click({timeout:5000});
          await expect(tabs).toHaveCount(8-i);
        });
      }
      await expect(tabs).toHaveCount(1);
    };
    await cycle();
    const samples=[await heapSample(page,cdp,'warm-baseline')];
    for(let i=1;i<=5;i++){await cycle();samples.push(await heapSample(page,cdp,`cycle-${i}`));}
    console.log('HEAP_PROFILE',JSON.stringify({samples,deltaMiB:round(samples.at(-1).heapMiB-samples[0].heapMiB)}));
  }catch(error){
    // The context is isolated, uses synthetic data and blocks remote requests.
    // Collect evidence BEFORE closing it; never recover/reload a failed cycle.
    let state=null;
    if(page&&!page.isClosed()){
      try{
        state=await page.evaluate(()=>({
          pathname:location.pathname,
          fallback:!!document.querySelector('.pp-app-fallback'),
          fallbackHeading:document.querySelector('.pp-app-fallback h1')?.textContent||null,
          tabCount:document.querySelectorAll('[aria-label="Open requests"] [role="tab"]').length,
          addCount:document.querySelectorAll('[aria-label="Open requests"] button.pp-new-tab').length,
          addTitleCount:document.querySelectorAll('[title="New request tab"]').length,
          addTooltipCount:document.querySelectorAll('[data-pp-tip="New request tab"]').length,
          urlInputCount:document.querySelectorAll('.pp-url-field input').length,
          dialogs:[...document.querySelectorAll('[role="dialog"]')].map(node=>node.getAttribute('aria-label')||node.querySelector('h1,h2,h3')?.textContent||'dialog'),
        }));
      }catch(e){record('dom-evidence',e.message);}
    }
    console.error('PROFILER_FAILURE',JSON.stringify({state,errors}));
    throw error;
  }finally{await context.close().catch(error=>console.warn('Profiler context cleanup:',error.message));}
});
