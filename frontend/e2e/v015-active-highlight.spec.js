import {test,expect} from '@playwright/test';
test('active saved request survives click-away and Escape; a new tab clears the marker',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[{id:'marker-c',name:'Marker collection',variables:[],folderDocs:{},requests:[{id:'marker-r',name:'Marker endpoint',requestName:'Marker endpoint',method:'GET',url:'https://example.test/',folderPath:[],responseExamples:[],rows:[],params:[],body:''}]}]})));
  await page.reload();
  const collection=page.locator('[data-collection-select-key="marker-c"]');
  if(await collection.getAttribute('aria-expanded')!=='true')await collection.locator('[data-collection-disclosure]').click();
  const request=page.locator('.pp-local-request').filter({hasText:'Marker endpoint'});
  await request.click();await expect(request).toHaveAttribute('aria-current','page');
  await expect(collection).toHaveAttribute('data-pp-active-collection','true');
  await page.keyboard.press('Escape');await expect(request).toHaveAttribute('aria-current','page');
  await expect(request).toHaveAttribute('aria-pressed','false');
  await page.getByRole('textbox',{name:'Request URL',exact:true}).click();
  await expect(request).toHaveAttribute('aria-current','page');
  await expect(request).not.toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await page.getByRole('button',{name:'New request tab',exact:true}).click();
  await expect(request).not.toHaveAttribute('aria-current','page');
  await expect(collection).not.toHaveAttribute('data-pp-active-collection','true');
  await request.click();
  // Activate the collection settings tab and ensure the request is no longer current.
  await collection.dblclick();await expect(collection).toHaveAttribute('data-pp-active-collection','true');
  await expect(page.locator('.pp-explorer .pp-explorer-tree-request[aria-current="page"]')).toHaveCount(0);
});
