import {test,expect} from '@playwright/test';
const row=(page,id)=>page.locator(`[data-collection-select-key="${id}"]`);
async function seed(page){
  await page.setViewportSize({width:1440,height:900});await page.goto('/');
  await page.evaluate(()=>sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:['Alpha','Beta','Gamma','Destination'].map((name,i)=>({id:`group-${i}`,name,sortOrder:i+1,variables:[],folderDocs:{},requests:[]}))})));
  await page.reload();await expect(row(page,'group-0')).toBeVisible();
}
const state=page=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pakpost_v5_collections_live')).collections.map(c=>({id:c.id,parent:c.parentCollectionId||null,order:c.sortOrder})));
test('collection selection moves by keyboard, keeps both items and deletes only after confirmation',async({page})=>{
 await seed(page);
 await row(page,'group-0').click();await row(page,'group-1').click({modifiers:['ControlOrMeta']});
 await expect(row(page,'group-0')).toHaveAttribute('aria-pressed','true');await expect(row(page,'group-1')).toHaveAttribute('aria-pressed','true');
 await row(page,'group-1').press('Control+m');
 let dialog=page.getByRole('dialog',{name:'Move selected collections'});
 await dialog.getByLabel('Placement').selectOption('inside');await dialog.getByLabel('Destination').selectOption('group-3');await dialog.getByRole('button',{name:'Move selected',exact:true}).click();
 await expect.poll(async()=>{const c=await state(page);return c.filter(x=>x.parent==='group-3').map(x=>x.id).sort();}).toEqual(['group-0','group-1']);
 const destination=row(page,'group-3');if(await destination.getAttribute('aria-expanded')!=='true')await destination.locator('[data-collection-disclosure]').click();
 await row(page,'group-0').click();await row(page,'group-1').click({modifiers:['ControlOrMeta']});await row(page,'group-1').press('Delete');
 dialog=page.getByRole('dialog',{name:'Delete selected collections?'});await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect.poll(async()=>(await state(page)).length).toBe(4);
 await row(page,'group-1').press('Delete');await dialog.getByRole('button',{name:'Delete selected',exact:true}).click();await expect.poll(async()=>(await state(page)).map(c=>c.id).sort()).toEqual(['group-2','group-3']);
});
test('multiple collections display group drag preview and reorder together',async({page})=>{
 await seed(page);await row(page,'group-0').click();await row(page,'group-1').click({modifiers:['ControlOrMeta']});
 const from=await row(page,'group-0').boundingBox(),to=await row(page,'group-2').boundingBox();
 await page.mouse.move(from.x+Math.min(100,from.width/2),from.y+from.height/2);await page.mouse.down();
 try{await page.mouse.move(to.x+Math.min(100,to.width/2),to.y+to.height-2,{steps:16});const ghost=page.locator('.pp-pointer-drag-group');await expect(ghost).toContainText('Alpha');await expect(ghost).toContainText('Beta');}finally{await page.mouse.up();}
 await expect.poll(async()=>(await state(page)).sort((a,b)=>a.order-b.order).map(c=>c.id)).toEqual(['group-2','group-0','group-1','group-3']);
});
test('smart exchange previews mixed files before explicit import',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Import / Export',exact:true}).click();
 const collection={name:'Bruno test',version:'1',brunoConfig:{type:'collection'},items:[{type:'http',name:'Health',request:{method:'GET',url:'https://example.test/health',auth:{mode:'none'}}}]};
 const environment={name:'Demo env',info:{type:'bruno-environment'},variables:[{name:'host',value:'https://example.test',enabled:true}]};
 await page.locator('.pp-exchange-panel input[type=file]').setInputFiles([{name:'bruno.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(collection))},{name:'env.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(environment))}]);
 await expect(page.getByRole('region',{name:'Import preview'})).toContainText('1 collections · 1 requests · 1 environments');
 await page.getByRole('button',{name:'Import preview',exact:true}).click();await expect.poll(async()=>(await state(page)).length).toBe(1);
});
