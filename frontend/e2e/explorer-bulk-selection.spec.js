import {test,expect} from '@playwright/test';

async function seed(page){
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.evaluate(()=>{
    const request=(id,name,folderPath=[],responseExamples=[])=>({id,name,requestName:name,method:'GET',url:'https://example.test/'+id,folderPath,responseExamples,rows:[],params:[],body:''});
    const example={id:'e-1',name:'Example success',statusCode:200,headers:{},body:'{}'};
    const collections=[{id:'bulk-a',name:'Bulk source',variables:[],folderDocs:{'["Source"]':''},requests:[
      request('r-1','First endpoint',['Source'],[example]),request('r-2','Second endpoint',['Source']),request('r-3','Third endpoint',['Source'])]},
      {id:'bulk-b',name:'Bulk destination',variables:[],folderDocs:{'["Destination"]':''},requests:[]}];
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections}));
  });
  await page.reload();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  await expect(page.locator('.pp-local-request').filter({hasText:'First endpoint'})).toBeVisible();
}
const request=(page,name)=>page.locator('.pp-local-request').filter({hasText:name});
const state=page=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pakpost_v5_collections_live')).collections.map(c=>({id:c.id,requests:c.requests.map(r=>({id:r.id,path:r.folderPath,examples:(r.responseExamples||[]).map(e=>e.id)}))})));

test('click and Delete on a response example deletes only the example',async({page})=>{
  await seed(page);
  const example=page.locator('.pp-tree-example').filter({hasText:'Example success'});
  if(!await example.isVisible())await page.getByRole('button',{name:'Expand 1 examples for First endpoint'}).click();
  await example.click();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('dialog',{name:'Delete Local items?'})).toContainText('0 folder(s), 0 request(s), 1 example(s)');
  await page.getByRole('button',{name:'Delete selected',exact:true}).click();
  await expect.poll(async()=>{const data=await state(page);return data[0].requests.find(r=>r.id==='r-1');}).toEqual({id:'r-1',path:['Source'],examples:[]});
  await expect(request(page,'First endpoint')).toBeVisible();
});

test('Ctrl/Command selected Local requests move together across collections',async({page})=>{
  await seed(page);
  await request(page,'First endpoint').click();
  await request(page,'Second endpoint').click({modifiers:['ControlOrMeta']});
  await expect(page.locator('.pp-cloud-selection-toolbar')).toContainText('2 selected');
  await page.locator('.pp-cloud-selection-toolbar').getByRole('button',{name:'Move',exact:true}).click();
  await page.getByRole('combobox',{name:'Bulk Local destination collection'}).selectOption('bulk-b');
  await page.getByRole('combobox',{name:'Bulk Local destination folder'}).selectOption({label:'Destination'});
  await page.getByRole('button',{name:'Move selected',exact:true}).click();
  await expect.poll(async()=>{const data=await state(page);return data[1].requests.map(r=>r.id);}).toEqual(['r-1','r-2']);
  await expect.poll(async()=>{const data=await state(page);return data[1].requests.map(r=>r.path);}).toEqual([['Destination'],['Destination']]);
});

test('Shift range bulk delete is confirmed; editor input Delete cannot delete explorer rows',async({page})=>{
  await seed(page);
  await request(page,'First endpoint').click();
  await request(page,'Third endpoint').click({modifiers:['Shift']});
  // The examples may be expanded by Expand All, so only assert all endpoints selected.
  for(const name of ['First endpoint','Second endpoint','Third endpoint'])await expect(request(page,name)).toHaveAttribute('aria-pressed','true');
  const url=page.getByRole('textbox',{name:'Request URL',exact:true});
  await url.click();await url.press('Delete');
  await expect(page.getByRole('dialog',{name:'Delete Local items?'})).toHaveCount(0);
  await expect(page.locator('.pp-explorer [aria-pressed="true"][data-local-select-key]')).toHaveCount(0);
  // Clicking the URL now intentionally clears the previous Explorer selection.
  await request(page,'First endpoint').click();
  await request(page,'Third endpoint').click({modifiers:['Shift']});
  await request(page,'Third endpoint').focus();await page.keyboard.press('Delete');
  await expect(page.getByRole('dialog',{name:'Delete Local items?'})).toBeVisible();
  await page.getByRole('button',{name:'Delete selected',exact:true}).click();
  await expect.poll(async()=>{const data=await state(page);return data[0].requests.length;}).toBe(0);
});

test('folder and selected requests highlight destination collection before drop',async({page})=>{
  await seed(page);
  const target=page.locator('.pp-local-collection-head').filter({has:page.getByRole('button',{name:'Actions for collection Bulk destination'})});
  // Folder drag across collections: highlight the receiving collection header.
  const folder=page.getByRole('button',{name:'Source',exact:true});
  await folder.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  let from=await folder.boundingBox(),to=await target.boundingBox();
  await page.mouse.move(from.x+Math.min(90,from.width/2),from.y+from.height/2);
  await page.mouse.down();
  try{
    await page.mouse.move(from.x+Math.min(90,from.width/2)+8,from.y+from.height/2);
    await expect(page.locator('.pp-pointer-drag-preview')).toBeVisible();
    to=await target.boundingBox();
    await page.mouse.move(to.x+Math.min(90,to.width/2),to.y+to.height/2,{steps:12});
    await expect(target).toHaveClass(/pp-folder-drop-target/);
    await expect(target).toHaveCSS('outline-style','solid');
    // Cancel by leaving the explorer without committing a move.
    await page.mouse.move(20,20,{steps:6});
  }finally{await page.mouse.up();}
  await expect(target).not.toHaveClass(/pp-folder-drop-target/);
  await request(page,'First endpoint').click();
  await request(page,'Second endpoint').click({modifiers:['ControlOrMeta']});
  from=await request(page,'First endpoint').boundingBox();to=await target.boundingBox();
  await page.mouse.move(from.x+Math.min(90,from.width/2),from.y+from.height/2);
  await page.mouse.down();
  try{
    await page.mouse.move(from.x+Math.min(90,from.width/2)+8,from.y+from.height/2);
    await expect(page.locator('.pp-pointer-drag-preview')).toBeVisible();
    to=await target.boundingBox();
    await page.mouse.move(to.x+Math.min(90,to.width/2),to.y+to.height/2,{steps:12});
    await expect(target).toHaveClass(/pp-folder-drop-target/);
    await expect(target).toHaveCSS('outline-style','solid');
  }finally{await page.mouse.up();}
  await expect.poll(async()=>{const data=await state(page);return data[1].requests.map(r=>r.id);}).toEqual(['r-1','r-2']);
  await expect(target).not.toHaveClass(/pp-folder-drop-target/);
});

test('selected endpoints reorder within one folder and show all selected labels while dragging',async({page})=>{
  await seed(page);
  // Click in reverse order to verify the original stored order is retained.
  await request(page,'Second endpoint').click();
  await request(page,'First endpoint').click({modifiers:['ControlOrMeta']});
  const from=await request(page,'First endpoint').boundingBox();
  const target=request(page,'Third endpoint').locator('..');
  const to=await target.boundingBox();
  await page.mouse.move(from.x+Math.min(100,from.width/2),from.y+from.height/2);
  await page.mouse.down();
  try{
    await page.mouse.move(to.x+Math.min(100,to.width/2),to.y+to.height*0.8,{steps:16});
    const ghost=page.locator('.pp-pointer-drag-group');
    await expect(ghost).toContainText('2 items');
    await expect(ghost).toContainText('First endpoint');
    await expect(ghost).toContainText('Second endpoint');
    await expect(target).toHaveClass(/pp-request-drop-after/);
  }finally{await page.mouse.up();}
  await expect(page.locator('.pp-pointer-drag-group')).toHaveCount(0);
  await expect.poll(async()=>{const data=await state(page);return data[0].requests.map(r=>r.id);}).toEqual(['r-3','r-1','r-2']);
  await page.reload();
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  await expect.poll(async()=>{const data=await state(page);return data[0].requests.map(r=>r.id);}).toEqual(['r-3','r-1','r-2']);
});


test('Arrow navigation discloses folders and examples without activating tabs',async({page})=>{
  await seed(page);
  const source=page.locator('[data-collection-select-key="bulk-a"]');
  const folder=page.getByRole('button',{name:'Source',exact:true});
  const first=request(page,'First endpoint'),second=request(page,'Second endpoint');
  const example=page.locator('.pp-tree-example').filter({hasText:'Example success'});
  const tabs=await page.locator('.pp-open-tab').allTextContents();
  await source.focus();await page.keyboard.press('ArrowLeft');
  await expect(source).toHaveAttribute('aria-expanded','false');
  await expect(folder).toHaveCount(0);
  await page.keyboard.press('ArrowRight');await expect(folder).toBeVisible();
  await page.keyboard.press('ArrowDown');await expect(folder).toBeFocused();
  await page.keyboard.press('ArrowLeft');await expect(folder).toHaveAttribute('aria-expanded','false');
  await page.keyboard.press('ArrowRight');await expect(first).toBeVisible();
  await page.keyboard.press('ArrowDown');await expect(first).toBeFocused();
  await page.keyboard.press('ArrowLeft');await expect(first).toHaveAttribute('aria-expanded','false');
  await page.keyboard.press('ArrowRight');await expect(example).toBeVisible();
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowDown');await expect(example).toBeFocused();
  await page.keyboard.press('ArrowDown');await expect(second).toBeFocused();
  await page.keyboard.press('ArrowUp');await expect(example).toBeFocused();
  await page.keyboard.press('ArrowUp');await expect(first).toBeFocused();
  await page.keyboard.press('ArrowLeft');await expect(example).toHaveCount(0);
  expect(await page.locator('.pp-open-tab').allTextContents()).toEqual(tabs);
});

test('collection count is bulk-only and Escape/click-away clear every selection',async({page})=>{
  await seed(page);
  const source=page.locator('[data-collection-select-key="bulk-a"]');
  const destination=page.locator('[data-collection-select-key="bulk-b"]');
  const toolbar=page.locator('.pp-cloud-selection-toolbar');
  const pressed=page.locator('.pp-explorer [data-collection-select-key][aria-pressed="true"],.pp-explorer [data-local-select-key][aria-pressed="true"]');
  await source.click();await expect(toolbar).toHaveCount(0);
  await destination.click({modifiers:['ControlOrMeta']});await expect(toolbar).toContainText('2 collection(s) selected');
  await page.keyboard.press('Escape');await expect(toolbar).toHaveCount(0);await expect(pressed).toHaveCount(0);
  await expect(destination).not.toBeFocused();
  await source.click();await destination.click({modifiers:['ControlOrMeta']});await expect(toolbar).toContainText('2 collection(s) selected');
  await page.locator('.pp-explorer-search input').click();
  await expect(toolbar).toHaveCount(0);await expect(pressed).toHaveCount(0);
  await request(page,'First endpoint').click();await request(page,'Second endpoint').click({modifiers:['ControlOrMeta']});
  await expect(toolbar).toContainText('2 selected');
  await page.keyboard.press('Escape');await expect(toolbar).toHaveCount(0);await expect(pressed).toHaveCount(0);
});
