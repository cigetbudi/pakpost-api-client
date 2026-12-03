import {test,expect} from '@playwright/test';

// Use a synthetic Local collection only; no API calls or real credentials.
for(const viewport of [{width:1280,height:420},{width:900,height:400}]) {
  test(`collection context menu fits and scrolls at ${viewport.width}x${viewport.height}`,async({page})=>{
    await page.setViewportSize(viewport);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/');
    await page.evaluate(()=>{
      sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[{
        id:'scroll-menu-col',name:'Scroll menu fixture',variables:[],folderDocs:{},requests:[{
          id:'scroll-menu-request',name:'Fixture request',requestName:'Fixture request',
          method:'GET',url:'https://example.test/',folderPath:[],responseExamples:[]
        }]
      }]}));
    });
    await page.reload();
    if(viewport.width<=960){
      await expect(page.locator('.pp-main-frame')).toHaveClass(/pp-navigator-collapsed/);
      await page.getByRole('navigation',{name:'Context panels'}).getByRole('button',{name:'Collections',exact:true}).click();
    }
    const row=page.locator('.pp-local-collection-head .pp-tree-row').filter({hasText:'Scroll menu fixture'});
    await expect(row).toBeVisible();
    await row.click({button:'right'});
    const menu=page.locator('.pp-collection-popup[role="menu"]');
    await expect(menu).toBeVisible();
    const geometry=()=>menu.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,
        viewportWidth:innerWidth,viewportHeight:innerHeight,
        scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollTop:el.scrollTop,
        overflowY:getComputedStyle(el).overflowY};
    });
    const bounds=await geometry();
    expect(bounds.left).toBeGreaterThanOrEqual(7);
    expect(bounds.top).toBeGreaterThanOrEqual(7);
    expect(bounds.right).toBeLessThanOrEqual(bounds.viewportWidth-7);
    expect(bounds.bottom).toBeLessThanOrEqual(bounds.viewportHeight-7);
    expect(bounds.overflowY).toBe('auto');
    expect(bounds.scrollHeight).toBeGreaterThan(bounds.clientHeight);
    await menu.hover();
    await page.mouse.wheel(0,1000);
    await expect.poll(async()=> (await geometry()).scrollTop).toBeGreaterThan(0);
    const last=menu.getByRole('menuitem',{name:'Delete collection',exact:true});
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await last.click({trial:true}); // Verify hit testing without actually deleting.
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });
}
