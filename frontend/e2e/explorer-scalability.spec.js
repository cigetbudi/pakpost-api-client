import {test,expect} from '@playwright/test';

const count=Math.max(100,Math.min(500,Number(process.env.PAKPOST_BENCH_ROWS)||500));
const benchmarkMode=process.env.PAKPOST_BENCH_MODE==='standard'?'standard':'optimized';
test('large Local explorer keeps last row, selection targets and current draft usable',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.evaluate(({total,mode})=>{
    localStorage.setItem('pakpost_explorer_rendering_v1',mode);
    const collections=Array.from({length:10},(_,c)=>({id:`perf-col-${c}`,name:`Perf collection ${c}`,variables:[],folderDocs:{},requests:
      Array.from({length:Math.ceil(total/10)},(_,i)=>({id:`perf-${c}-${i}`,name:`Endpoint ${c}-${i}`,requestName:`Endpoint ${c}-${i}`,method:'GET',url:`https://example.test/${c}/${i}`,folderPath:['Folder'],responseExamples:[]}))}));
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections}));
    localStorage.setItem('pakpost_v14_global_collection_sort','manual');
  },{total:count,mode:benchmarkMode});
  await page.reload();
  await expect(page.getByRole('button',{name:'Actions for collection Perf collection 0',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  const scroll=page.locator('.pp-explorer .pp-side-scroll');
  const rows=scroll.locator('.pp-local-request');
  if(benchmarkMode==='standard')await expect(rows).toHaveCount(Math.ceil(count/10)*10);
  else if(count>=400){
    await expect.poll(()=>scroll.locator('[data-pp-total-rows]').count()).toBeGreaterThan(0);
    await expect.poll(()=>rows.count()).toBeLessThan(Math.ceil(count/10)*10/2);
  }else await expect(rows).toHaveCount(Math.ceil(count/10)*10);
  const before=await scroll.evaluate(el=>({height:el.scrollHeight,nodes:el.querySelectorAll('*').length,mountedRows:el.querySelectorAll('.pp-local-request').length}));
  const result=await scroll.evaluate(async el=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const deltas=[];let prev=await frame();
    for(let i=1;i<=60;i++){
      el.scrollTop=(el.scrollHeight-el.clientHeight)*i/60;
      const now=await frame();deltas.push(now-prev);prev=now;
    }
    const ordered=deltas.slice().sort((a,b)=>a-b);
    return {p95FrameMs:ordered[Math.floor((ordered.length-1)*.95)],maxFrameMs:Math.max(...deltas),height:el.scrollHeight};
  });
  console.log('EXPLORER BENCHMARK',JSON.stringify({mode:benchmarkMode,count,...before,...result}));
  await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const last=rows.filter({hasText:`Endpoint 9-${Math.ceil(count/10)-1}`});
  await expect(last).toHaveCount(1);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  await last.click({button:'right'});
  await expect(page.getByRole('menu').getByRole('menuitem',{name:'Rename',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await last.click();
  const active=page.getByRole('tab',{selected:true});
  await expect(active).toContainText(`Endpoint 9-${Math.ceil(count/10)-1}`);
});

test('Explorer forwards latest draft actions after unrelated editor changes',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[
    {id:'perf-reveal',name:'Reveal',variables:[],folderDocs:{},requests:[{id:'perf-open',name:'Open target',requestName:'Open target',method:'GET',url:'https://example.test/target',folderPath:[],responseExamples:[]}]}
  ]})));
  await page.reload();
  await expect(page.getByRole('button',{name:'Actions for collection Reveal'})).toBeVisible();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  const url=page.locator('.pp-url-field input');
  await url.fill('https://example.test/edited');
  await page.getByText('Open target',{exact:true}).click();
  await expect(url).toHaveValue('https://example.test/target');
  await page.getByRole('tab').filter({hasText:'Untitled Request'}).click();
  await expect(url).toHaveValue('https://example.test/edited');
});

test('virtualized Local drag retains source across a long scroll',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.evaluate(()=>{
    localStorage.setItem('pakpost_explorer_rendering_v1','optimized');
    const requests=Array.from({length:500},(_,i)=>({id:`pin-${i}`,requestName:`Pin request ${i}`,name:`Pin request ${i}`,method:'GET',url:`https://example.test/${i}`,folderPath:[],responseExamples:[]}));
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[{id:'pin-col',name:'Pin collection',variables:[],folderDocs:{},requests}]}));
  });
  await page.reload();
  await expect(page.getByRole('button',{name:'Actions for collection Pin collection',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  const scroll=page.locator('.pp-explorer .pp-side-scroll');
  const first=scroll.locator('[data-pp-request-window-key="pin-0"] .pp-local-request');
  await expect(first).toBeVisible();
  const box=await first.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  try{
    await page.mouse.move(x+12,y+4,{steps:3});
    await expect(page.locator('html')).toHaveClass(/pp-pointer-dragging/);
    await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await expect(scroll.locator('[data-pp-request-window-key="pin-499"]')).toHaveCount(1);
    await expect(first).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/pp-pointer-dragging/);
  }finally{await page.mouse.up();}
});

test('dense Local folders and expanded examples share a virtual window and retain correct Delete target',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.evaluate(()=>{
    localStorage.setItem('pakpost_explorer_rendering_v1','optimized');
    const requests=Array.from({length:500},(_,i)=>({id:`flat-${i}`,name:`Flat request ${i}`,requestName:`Flat request ${i}`,method:'GET',url:`https://example.test/${i}`,folderPath:[`Folder ${i}`],responseExamples:i===0?[{id:'sample',name:'Flat example',statusCode:200,body:'{}',headers:{}}]:[]}));
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[{id:'flat',name:'Flat collection',requests,variables:[],folderDocs:{}}]}));
  });
  await page.reload();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  const scroll=page.locator('.pp-explorer .pp-side-scroll');
  await expect.poll(()=>scroll.locator('.pp-local-folder').count()).toBeLessThan(100);
  await expect(scroll.locator('[data-pp-total-rows="1000"]')).toHaveCount(1);
  const example=scroll.locator('.pp-tree-example').filter({hasText:'Flat example'});
  if(!await example.isVisible())await page.getByRole('button',{name:'Expand 1 examples for Flat request 0'}).click();
  await expect(scroll.locator('[data-pp-total-rows="1001"]')).toHaveCount(1);
  await example.click();await page.keyboard.press('Delete');
  await expect(page.getByRole('dialog',{name:'Delete Local items?'})).toContainText('0 folder(s), 0 request(s), 1 example(s)');
  await page.getByRole('button',{name:'Delete selected',exact:true}).click();
  await expect(scroll.locator('.pp-local-request').filter({hasText:'Flat request 0'})).toBeVisible();
  await expect(example).toHaveCount(0);
});
