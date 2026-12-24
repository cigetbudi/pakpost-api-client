import {test,expect} from '@playwright/test';
const themes=['light','dark','oled','sakura','mint-mochi','peach-soda','ocean-candy','dreamy','rose-twilight','midnight-mochi','sakura-night','blueberry-milk','matcha-latte','peach-eclipse','sleepy-ocean'];
for(const theme of themes)test(`shared selection and collection spacing: ${theme}`,async({page})=>{
  await page.addInitScript(id=>localStorage.setItem('pakpost_theme',id),theme);await page.goto('/');
  const spacing=async()=>page.locator('.pp-collections-toolbar>.pp-explorer-search:visible').evaluate(el=>getComputedStyle(el).marginBottom);
  const restSpacing=await spacing();expect(parseFloat(restSpacing)).toBeGreaterThan(0);
  async function selectUrl(){const url=page.locator('.pp-url-field input:visible');await url.fill('https://example.test/graphql');await url.press('Control+a');const native=await url.locator('..').evaluate(el=>el.classList.contains('pp-variable-field-native'));if(!native)await expect(url.locator('..')).toHaveClass(/pp-variable-field-selecting/);
    const state=await url.evaluate(el=>({start:el.selectionStart,end:el.selectionEnd,length:el.value.length,fg:getComputedStyle(el,'::selection').color,bg:getComputedStyle(el,'::selection').backgroundColor,overlay:el.parentElement.querySelector('.pp-variable-highlight')?getComputedStyle(el.parentElement.querySelector('.pp-variable-highlight')).visibility:null}));
    expect(state.start).toBe(0);expect(state.end).toBe(state.length);expect(state.fg).not.toBe('rgba(0, 0, 0, 0)');expect(state.bg).not.toBe('rgba(0, 0, 0, 0)');expect(state.overlay).toBe(native?null:'hidden');await url.press('ArrowRight');await expect(url.locator('..')).not.toHaveClass(/pp-variable-field-selecting/);
  }
  await selectUrl();for(const name of ['GraphQL','WebSocket','gRPC','SSE']){await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name,exact:true}).click();await expect(page.locator('.pp-proto-urlbar')).toBeVisible();expect(await spacing()).toBe(restSpacing);await selectUrl();}
});

test('protocol root and nested folders receive pastel folder fill',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('pakpost_theme','blueberry-milk'));await page.goto('/');
  await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name:'GraphQL',exact:true}).click();
  await page.getByRole('button',{name:'Save template',exact:true}).click();await page.getByRole('dialog').getByLabel('Collection name',{exact:true}).fill('Theme test');await page.getByRole('dialog').getByLabel('Folder path (optional)',{exact:true}).fill('Nested');await page.getByRole('dialog').getByRole('button',{name:'Save template',exact:true}).click();
  const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});
  const icons=explorer.locator('svg.pp-cloud-folder-icon:visible');await expect(icons).toHaveCount(2);
  for(const icon of await icons.all())expect(await icon.evaluate(el=>getComputedStyle(el).fill)).not.toBe('none');
});

test('collection action icons follow REST and fit within each tree button',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('pakpost_theme','blueberry-milk'));
  await page.goto('/');
  await page.evaluate(()=>sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[{id:'icon-rest',name:'REST icon test',variables:[],folderDocs:{},requests:[{id:'icon-rest-request',name:'REST request',requestName:'REST request',method:'GET',url:'https://example.test',folderPath:['Nested'],responseExamples:[]}]}]})));
  await page.reload();
  async function checkIcons(collection){
    const row=page.locator('.pp-explorer-tree-row:visible').filter({hasText:collection}).first();
    await expect(row).toBeVisible();
    if(await row.getAttribute('aria-expanded')==='false')await row.click();
    const folder=page.locator('.pp-explorer-tree-row:visible').filter({hasText:'Nested'}).first();
    await expect(folder).toBeVisible();
    if(await folder.getAttribute('aria-expanded')==='false')await folder.click();
    await expect(page.locator('.pp-explorer-tree-request:visible').first()).toBeVisible();
    const actions=page.locator('.pp-explorer .pp-tree-action:visible');
    await expect(actions).toHaveCount(4);
    for(const button of await actions.all()){
      await button.hover();
      const icon=button.locator('svg');await expect(icon).toHaveCount(1);
      if(!(await button.getAttribute('aria-label')).startsWith('New request in'))await expect(icon).toHaveClass(/lucide-settings-?2/);
      const geometry=await button.evaluate(el=>{const b=el.getBoundingClientRect(),s=el.querySelector('svg').getBoundingClientRect(),r=el.closest('.pp-tree-item-container').getBoundingClientRect();return {left:s.left-b.left,right:b.right-s.right,top:s.top-b.top,bottom:b.bottom-s.bottom,rowRight:r.right-b.right};});
      expect(Math.min(geometry.left,geometry.right,geometry.top,geometry.bottom)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(geometry.left-geometry.right)).toBeLessThan(1);
      expect(Math.abs(geometry.top-geometry.bottom)).toBeLessThan(1);
      expect(geometry.rowRight).toBeGreaterThanOrEqual(2);
    }
  }
  await checkIcons('REST icon test');
  for(const name of ['GraphQL','WebSocket','gRPC','SSE']){
    await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name,exact:true}).click();
    await page.getByRole('button',{name:'Save template',exact:true}).click();
    const dialog=page.getByRole('dialog');await dialog.getByLabel('Collection name',{exact:true}).fill(`${name} icon test`);await dialog.getByLabel('Folder path (optional)',{exact:true}).fill('Nested');await dialog.getByRole('button',{name:'Save template',exact:true}).click();
    await checkIcons(`${name} icon test`);
  }
});
