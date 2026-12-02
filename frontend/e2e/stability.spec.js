import {test,expect} from '@playwright/test';

async function seed(page){
  await page.goto('/');
  await page.evaluate(()=>{
    const items=['Alpha','Beta','Gamma'].map((name,i)=>({
      id:`stability-col-${i}`,name,variables:[],folderDocs:{},requests:[{
        id:`stability-req-${i}`,name:`${name} endpoint`,requestName:`${name} endpoint`,method:'GET',
        url:`https://example.test/${i}`,folderPath:['Outer','Inner'],responseExamples:[]
      }]
    }));
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:items}));
    localStorage.setItem('pakpost_v14_global_collection_sort','manual');
  });
  await page.reload();
  await expect(page.getByRole('button',{name:'Actions for collection Alpha'})).toBeVisible();
}

test('request rename accepts an empty intermediate value',async({page})=>{
  await page.goto('/');
  await page.locator('.pp-editable-request-name').click();
  const input=page.getByRole('textbox',{name:'Request name',exact:true});
  await input.fill('');
  await expect(input).toHaveValue('');
  await input.fill('Renamed request');
  await input.press('Enter');
  await expect(page.locator('.pp-editable-request-name')).toContainText('Renamed request');
});

test('Local tree starts collapsed and Collapse All closes nested folders',async({page})=>{
  await seed(page);
  await expect(page.getByText('Alpha endpoint',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Expand all collections and folders'}).click();
  await expect(page.getByText('Alpha endpoint',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Collapse all collections and folders'}).click();
  const alpha=page.locator('.pp-local-collection-head').filter({has:page.getByRole('button',{name:'Actions for collection Alpha'})});
  await alpha.locator('[data-collection-disclosure]').click();
  const outer=page.locator('button.pp-local-folder').filter({hasText:'Outer'});
  await expect(outer).toBeVisible();
  await expect(page.getByText('Alpha endpoint',{exact:true})).toHaveCount(0);
  await outer.click();
  await expect(page.locator('button.pp-local-folder').filter({hasText:'Inner'})).toBeVisible();
  await expect(page.getByText('Alpha endpoint',{exact:true})).toHaveCount(0);
});

test('pointer drag has a bounded overlay and supports collection reordering',async({page})=>{
  await seed(page);
  const source=page.locator('.pp-local-collection-head').last();
  const target=page.locator('.pp-local-collection-head').first();
  const from=await source.boundingBox(), to=await target.boundingBox();
  expect(from).not.toBeNull();expect(to).not.toBeNull();
  await page.mouse.move(from.x+Math.min(100,from.width/2),from.y+from.height/2);
  await page.mouse.down();
  try{
    await page.mouse.move(to.x+Math.min(100,to.width/2),to.y+2,{steps:12});
    const overlay=page.locator('.pp-pointer-drag-preview');
    await expect(overlay).toBeVisible();
    const bounds=await overlay.boundingBox();
    expect(bounds.height).toBeCloseTo(30,0);
    expect(bounds.width).toBeLessThanOrEqual(261);
  }finally{await page.mouse.up();}
  await expect(page.locator('.pp-pointer-drag-preview')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pakpost_v5_collections_live')).collections
    .filter(c=>!c.parentCollectionId).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0)).map(c=>c.id)))
    .toEqual(['stability-col-2','stability-col-0','stability-col-1']);
});
