import {test,expect} from '@playwright/test';

async function openIsolatedHost(page) {
  await page.route('**/advanced-workbench-test-host', route =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Advanced workbench test</title>'
    })
  );
  await page.goto('/advanced-workbench-test-host');
}

test('actual QuickJS JSON Schema rule accepts valid body and rejects invalid body',async({page})=>{
  await openIsolatedHost(page);
  const checks=await page.evaluate(async()=>{const {evaluateRulesAsync}=await import('/src/features/advanced-workbench/engine.js');const rule={source:'json',path:'',op:'schema',value:{type:'object',required:['id'],properties:{id:{type:'integer'}}}};return Promise.all(['{"id":1}','{"id":"1"}'].map(body=>evaluateRulesAsync({body,statusCode:200},[rule])));});
  expect(checks[0][0].passed).toBe(true);expect(checks[1][0].passed).toBe(false);
});
test('actual regex worker terminates runaway expressions and ordinary regex works',async({page})=>{
  await openIsolatedHost(page);
  const result=await page.evaluate(async()=>{const {regexJob}=await import('/src/features/advanced-workbench/toolbox.js');const matches=JSON.parse(await regexJob('one 123 two 456','\\d+','g'));let timeout=false;try{await regexJob('a'.repeat(60000)+'!','^(a+)+$','');}catch(e){timeout=/time limit/.test(e.message);}return {matches,timeout};});
  expect(result.matches.map(x=>x.match)).toEqual(['123','456']);expect(result.timeout).toBe(true);
});
test('Tools rail opens the module and all five panels without executing requests',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'API Workbench',exact:true}).click();
  const tools=page.getByRole('navigation',{name:'Workbench tools'});
  await expect(tools.getByRole('button')).toHaveCount(5);
  for(const label of ['Tests','Workflow','Toolbox','Security','Compare']){const button=tools.getByRole('button',{name:label,exact:true});await button.click();await expect(button).toHaveAttribute('aria-pressed','true');}
  const modules=page.getByRole('navigation',{name:'Main modules'});
  for(const label of ['WebSocket','SSE','GraphQL','gRPC']){
    await expect(tools.getByRole('button',{name:label,exact:true})).toHaveCount(0);
    await modules.getByRole('button',{name:label,exact:true}).click();
    await expect(page.getByRole('heading',{name:`${label} Workbench`,exact:true})).toBeVisible();
    await modules.getByRole('button',{name:'API Workbench',exact:true}).click();
    await expect(tools.getByRole('button')).toHaveCount(5);
  }
  await page.getByRole('button',{name:'REST',exact:true}).click();await expect(page.getByRole('region',{name:'Advanced API Workbench'})).toHaveCount(0);
});
test('Tools share PakPost custom dropdowns and searchable environment selection',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'API Workbench',exact:true}).click();
  const region=page.getByRole('region',{name:'Advanced API Workbench'});
  const nav=region.getByRole('navigation',{name:'Workbench tools'});
  const method=region.getByRole('combobox',{name:'HTTP method',exact:true});
  await expect(method).toContainText('GET');
  await method.click();
  await page.getByRole('listbox',{name:'HTTP method',exact:true}).getByRole('option',{name:'POST',exact:true}).click();
  await expect(method).toContainText('POST');
  await expect(region.getByText('Raw body',{exact:true})).toBeVisible();
  await method.focus();await method.press('ArrowDown');await method.press('ArrowDown');await method.press('Enter');
  await expect(method).toContainText('PUT');
  await region.getByRole('combobox',{name:'Environment A',exact:true}).click();
  const search=page.getByRole('combobox',{name:'Search environments',exact:true});
  await expect(search).toBeFocused();await search.fill('No environment');
  await search.press('Enter');
  await expect(region.getByRole('combobox',{name:'Environment A',exact:true})).toContainText('No environment');
  for(const label of ['Tests','Workflow','Toolbox','Security','Compare']){
    await nav.getByRole('button',{name:label,exact:true}).click();
    await expect(region.locator('select')).toHaveCount(0);
    await expect(region.locator('.pp-awx-page-heading h2')).toBeVisible();
  }
  await nav.getByRole('button',{name:'Toolbox',exact:true}).click();
  const utility=region.getByRole('combobox',{name:'Utility',exact:true});
  await utility.click();await page.getByRole('listbox',{name:'Utility',exact:true}).getByRole('option',{name:'HMAC-SHA256',exact:true}).click();
  await expect(region.getByLabel('HMAC secret (not saved)')).toHaveAttribute('type','password');
  await utility.click();await utility.press('Escape');await expect(utility).toHaveAttribute('aria-expanded','false');
});
