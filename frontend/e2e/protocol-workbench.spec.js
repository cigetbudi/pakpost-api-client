import {test,expect} from '@playwright/test';
const approve=async(page,name)=>page.getByRole('dialog').getByRole('button',{name,exact:true}).click();
const rename=async(page,name)=>{const input=page.getByLabel('Request name',{exact:true});if(!await input.isVisible())await page.locator('.pp-proto-crumb .pp-editable-request-name').click();await input.fill(name);await input.press('Enter');};

const nav=page=>page.getByRole('navigation',{name:'Main modules'});
const open=async(page,name)=>{await nav(page).getByRole('button',{name,exact:true}).click();await expect(page.getByRole('heading',{name:`${name} Workbench`,exact:true})).toBeVisible();};

test('protocol menus, independent collection tree, tabs and template persistence',async({page})=>{

  await page.goto('/');
  await open(page,'GraphQL');
  await rename(page,'Find user');
  await expect(page.getByRole('button',{name:'Details',exact:true})).toHaveCount(0);
  await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');
  await page.getByRole('button',{name:'Authorization',exact:true}).click();
  await page.getByRole('combobox',{name:'Auth type',exact:true}).click();await page.getByRole('option',{name:'Bearer Token',exact:true}).click();await page.getByLabel('Bearer token',{exact:true}).fill('test-literal-credential');
  await page.getByRole('button',{name:'Save template',exact:true}).click();await page.getByRole('dialog').getByLabel('Collection name',{exact:true}).fill('GraphQL API');await page.getByRole('dialog').getByLabel('Folder path (optional)',{exact:true}).fill('Users/Queries');await approve(page,'Save template');
  await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeDisabled();
  await rename(page,'Temporary change');
  await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeEnabled();
  await rename(page,'Find user');
  await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeDisabled();
  const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});
  await expect(explorer.getByRole('button',{name:'Find user',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('pakpost.protocol.templates.v1:')).map(k=>localStorage.getItem(k)).join(' '))).not.toContain('test-literal-credential');
  await page.getByRole('button',{name:'New protocol tab',exact:true}).click();
  await rename(page,'Second query');
  await explorer.getByRole('button',{name:'Find user',exact:true}).click();
  await expect(page.getByRole('button',{name:'Rename '+'Find user',exact:true})).toBeVisible();
  // Explicitly collapsed folders must stay closed when the active saved request
  // survives navigation. Reopening Collections must not replay Expand all.
  const root=explorer.locator('.pp-local-collection-head .pp-tree-row').filter({hasText:'GraphQL API'});
  const users=explorer.locator('.pp-local-folder').filter({hasText:'Users'});
  await expect(users).toHaveAttribute('aria-expanded','true');await users.click();
  await nav(page).getByRole('button',{name:'REST',exact:true}).click();await open(page,'GraphQL');
  await expect(root).toHaveAttribute('aria-expanded','true');await expect(users).toHaveAttribute('aria-expanded','false');
  await root.click();await expect(root).toHaveAttribute('aria-expanded','false');
  await open(page,'WebSocket');
  await expect(page.getByRole('complementary',{name:'WebSocket Collections'}).getByText('Find user',{exact:true})).toHaveCount(0);
  await rename(page,'Socket echo');
  await page.getByLabel('WebSocket URL',{exact:true}).fill('wss://example.test/ws');
  await page.getByRole('button',{name:'Save template',exact:true}).click();await approve(page,'Save template');
  await open(page,'SSE');
  await expect(page.getByRole('complementary',{name:'SSE Collections'}).getByText('Socket echo',{exact:true})).toHaveCount(0);
  await open(page,'gRPC');
  await expect(page.getByText(/gRPC-Web binary unary only/)).toBeVisible();
  await nav(page).getByRole('button',{name:'API Workbench',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Workbench tools'}).getByRole('button',{name:'GraphQL',exact:true})).toHaveCount(0);
  await open(page,'GraphQL');
  await expect(page.getByRole('tab',{name:'Second query',exact:true})).toBeVisible();
  await expect(root).toHaveAttribute('aria-expanded','false');await root.click();
  await expect(users).toHaveAttribute('aria-expanded','false');await users.click();
  await expect(explorer.getByRole('button',{name:'Find user',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Authorization',exact:true}).click();
  await expect(page.getByLabel('Bearer token',{exact:true})).toHaveAttribute('type','password');
  await page.reload();
  await open(page,'GraphQL');
  await page.getByRole('complementary',{name:'GraphQL Collections'}).getByRole('button',{name:'Find user',exact:true}).click();
  await page.getByRole('button',{name:'Authorization',exact:true}).click();
  await expect(page.getByLabel('Bearer token',{exact:true})).toHaveValue('');
  await nav(page).getByRole('button',{name:'REST',exact:true}).click();
  await expect(page.getByRole('button',{name:'Authorization',exact:true})).toBeVisible();
});

test('GraphQL executes a mocked query without changing REST or sending before explicit execution',async({page})=>{
  let calls=0;

  await page.route('https://example.test/graphql',async route=>{
    if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});return;}
    calls++;expect(route.request().method()).toBe('POST');expect(route.request().postDataJSON().query).toBe('query { ping }');
    await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{data:{ping:'pong'}}});
  });
  await page.goto('/');await open(page,'GraphQL');
  await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');
  await page.getByLabel('GraphQL query / mutation',{exact:true}).fill('query { ping }');
  expect(calls).toBe(0);
  await page.getByRole('button',{name:'Execute',exact:true}).click();
  await expect(page.locator('.pp-response-body .cm-content')).toContainText('pong');expect(calls).toBe(1);
});

test('WebSocket disconnects on navigation and does not reuse event state in SSE',async({page})=>{
  let closed=false;

  await page.routeWebSocket('wss://example.test/ws',ws=>{ws.onMessage(message=>ws.send(`echo:${message}`));ws.onClose(()=>{closed=true;});});
  await page.goto('/');await open(page,'WebSocket');
  await page.getByLabel('WebSocket URL',{exact:true}).fill('wss://example.test/ws');
  await page.getByRole('button',{name:'Connect / reconnect',exact:true}).click();
  await expect(page.getByText('Connected',{exact:true})).toBeVisible();
  await page.getByLabel('Text message / saved message template',{exact:true}).fill('hello');
  await page.getByRole('button',{name:'Send message',exact:true}).click();
  await expect(page.getByText('echo:hello',{exact:true})).toBeVisible();
  await open(page,'SSE');await expect.poll(()=>closed).toBe(true);await expect(page.getByText('echo:hello',{exact:true})).toHaveCount(0);
});


test('protocol tabs reveal active request, preserve pinned tabs and show explicit GraphQL mode',async({page})=>{

  await page.setViewportSize({width:1024,height:800});
  await page.goto('/');await open(page,'GraphQL');
  const strip=page.getByRole('tablist',{name:'Protocol request tabs'});
  await expect(page.getByRole('button',{name:'Query / Mutation',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Subscription',exact:true}).click();
  await expect(page.getByRole('button',{name:'Subscription',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('GraphQL WebSocket URL',{exact:true})).toBeVisible();
  await rename(page,'Pinned request');
  await strip.getByRole('tab',{name:'Pinned request',exact:true}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Pin tab',exact:true}).click();
  for(let i=0;i<9;i++){await page.getByRole('button',{name:'New protocol tab'}).click();await rename(page,`Query ${i}`);}
  await expect.poll(()=>strip.evaluate(el=>{const t=el.querySelector('[aria-selected=true]');const a=el.getBoundingClientRect(),b=t.getBoundingClientRect();return b.left>=a.left-2&&b.right<=a.right+2;})).toBe(true);
  await strip.getByRole('tab',{name:'Query 8',exact:true}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Close others',exact:true}).click();await approve(page,'Discard & close');
  await expect(strip.getByRole('tab')).toHaveCount(2);
  await expect(strip.getByRole('tab',{name:'Pinned request',exact:true})).toBeVisible();
  await expect(strip.getByRole('tab',{name:'Query 8',exact:true})).toHaveAttribute('aria-selected','true');
});

test('shared protocol explorer has REST menus, folder drag, environment and code generator',async({page})=>{

  await page.goto('/');await open(page,'GraphQL');
  const rail=page.getByRole('navigation',{name:'Context panels'});
  const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});
  await rename(page,'Move me');
  await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');
  await page.getByRole('button',{name:'Save template',exact:true}).click();await approve(page,'Save template');
  await expect(explorer.getByRole('button',{name:'Move me',exact:true})).toBeVisible();
  await explorer.getByRole('button',{name:'Move me',exact:true}).click({button:'right'});
  await expect(page.getByRole('menuitem',{name:'Rename',exact:true})).toBeVisible();
  await expect(page.getByRole('menuitem',{name:'Documentation',exact:true})).toBeVisible();
  await page.getByRole('menuitem',{name:'Rename',exact:true}).click();
  await page.getByLabel('Collection item name').fill('Renamed query');
  await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('button',{name:'Rename '+'Renamed query',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeDisabled();
  await explorer.getByRole('button',{name:'New collection',exact:true}).click();
  await page.getByLabel('Collection item name').fill('Destination');
  await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();
  const source=explorer.getByRole('button',{name:'Renamed query',exact:true});
  const target=explorer.locator('.pp-local-collection-head .pp-tree-row').filter({hasText:'Destination'});
  await expect(target).toBeVisible();
  await source.dragTo(target);
  await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('pakpost.protocol.templates.v1:graphql:')).flatMap(k=>JSON.parse(localStorage.getItem(k)).requests).find(r=>r.name==='Renamed query')?.collection)).toBe('Destination');
  await rail.getByRole('button',{name:'Environments',exact:true}).click();
  await expect(page.getByLabel('Search environments',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'GraphQL Workbench',exact:true})).toBeVisible();
  await rail.getByRole('button',{name:'Generate Code',exact:true}).click();
  await expect(page.getByLabel('Generated request code')).toBeVisible();
  await expect(page.getByLabel('Generated request code')).toContainText('curl');
  await rail.getByRole('button',{name:'Collections',exact:true}).click();
  await expect(explorer.getByRole('button',{name:'Renamed query',exact:true})).toBeVisible();
});


test('protocol method labels are centered inside the request bar and match REST typography',async({page})=>{
  await page.goto('/');
  await nav(page).getByRole('button',{name:'REST',exact:true}).click();
  const restMethod=page.getByRole('combobox',{name:'HTTP method',exact:true}).locator('.pp-select-label');
  await expect(restMethod).toBeVisible();
  const metrics=el=>{const css=getComputedStyle(el);return {fontFamily:css.fontFamily,fontSize:css.fontSize,fontWeight:css.fontWeight,lineHeight:css.lineHeight};};
  const restTypography=await restMethod.evaluate(metrics);
  for(const [module,label] of [['GraphQL','GQL'],['WebSocket','WS'],['gRPC','gRPC'],['SSE','SSE']]){
    await open(page,module);
    const badge=page.locator('.pp-proto .pp-proto-method');
    await expect(badge).toHaveText(label);
    await expect(badge).toHaveCSS('align-items','center');
    expect(await badge.evaluate(metrics)).toEqual(restTypography);
    const offsets=await badge.evaluate(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      const text=range.getBoundingClientRect(),box=el.getBoundingClientRect();
      return {x:Math.abs((text.left+text.right-box.left-box.right)/2),y:Math.abs((text.top+text.bottom-box.top-box.bottom)/2)};
    });
    expect(offsets.x).toBeLessThanOrEqual(2);
    expect(offsets.y).toBeLessThanOrEqual(2);
  }
  await open(page,'GraphQL');
  await page.getByRole('button',{name:'Subscription',exact:true}).click();
  await expect(page.locator('.pp-proto .pp-proto-method')).toHaveText('SUB');
  expect(await page.locator('.pp-proto .pp-proto-method').evaluate(metrics)).toEqual(restTypography);
});

test('protocol editors use CodeMirror editing history, braces, paste and REST dialogs',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/');
  for(const [module,label] of [['GraphQL','GraphQL query / mutation'],['WebSocket','Text message / saved message template'],['gRPC','Encoded Protobuf request (hex)']]){
    await open(page,module);
    const editor=page.getByLabel(label,{exact:true});await expect(editor).toHaveClass(/cm-content/);
    // Exercise the real keyboard input path instead of replacing contenteditable DOM with fill().
    await editor.press('Control+a');await editor.press('Backspace');await expect(editor).toHaveText('');
    await page.waitForTimeout(750); // separate the clear operation from the next history group
    await editor.pressSequentially('{');await expect(editor).toHaveText('{}');
    await editor.press('Control+z');await expect(editor).toHaveText('');
    await editor.press('Control+y');await expect(editor).toHaveText('{}');
    await editor.press('Control+z');await expect(editor).toHaveText('');
    await editor.press('Control+Shift+KeyZ');await expect(editor).toHaveText('{}');
    await page.waitForTimeout(750);await editor.press('Control+a');await page.evaluate(()=>navigator.clipboard.writeText('hello'));await editor.press('Control+v');await expect(editor).toHaveText('hello');
    await editor.press('Control+z');await expect(editor).toHaveText('{}');
    await page.getByRole('button',{name:'New protocol tab',exact:true}).click();const name=page.getByLabel('Request name',{exact:true});await expect(name).toBeFocused();expect(await name.evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length)).toBe(true);
    await name.fill('Draft focus test');await name.press('Enter');await expect(page.locator('.pp-proto-crumb .pp-editable-request-name')).toHaveText('Draft focus test');
    await page.locator('.pp-tab-x[aria-label="Close Draft focus test"]').click();await expect(page.getByRole('dialog',{name:'Unsaved changes'})).toBeVisible();await approve(page,'Cancel');await expect(page.getByRole('tab',{name:'Draft focus test',exact:true})).toBeVisible();
    await page.locator('.pp-tab-x[aria-label="Close Draft focus test"]').click();await approve(page,'Discard & close');await expect(page.getByRole('tab',{name:'Draft focus test',exact:true})).toHaveCount(0);
  }
});

test('GraphQL examples persist under a saved request and reopen without dispatch',async({page})=>{
  let calls=0;await page.route('https://example.test/graphql',async route=>{if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});return;}calls++;await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{data:{ping:'pong'}}});});
  await page.goto('/');await open(page,'GraphQL');await rename(page,'Example query');await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');await page.getByLabel('GraphQL query / mutation',{exact:true}).fill('query { ping }');
  const saveExample=page.getByRole('button',{name:'Save example',exact:true});await expect(saveExample).toBeDisabled();
  await page.getByRole('button',{name:'Save template',exact:true}).click();await approve(page,'Save template');await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Execute',exact:true}).click();await expect(saveExample).toBeEnabled();await page.getByRole('button',{name:'Timeline',exact:true}).click();await expect(page.getByLabel('Request timeline',{exact:true})).toContainText('Transport round trip');await page.getByRole('button',{name:'Body',exact:true}).click();await saveExample.click();
  const dialog=page.getByRole('dialog',{name:'Save response example'});await dialog.getByLabel('Example name').fill('Reviewed response');await dialog.getByRole('button',{name:'Save example',exact:true}).click();await expect(dialog).toHaveCount(0);
  await page.reload();await open(page,'GraphQL');const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});
  const collection=explorer.getByRole('button',{name:/My Collection/}).first();if(await collection.getAttribute('aria-expanded')==='false')await collection.click();
  await explorer.getByRole('button',{name:'Expand 1 examples for Example query',exact:true}).click();await explorer.getByRole('button',{name:/Reviewed response/}).first().click();await expect(page.getByRole('tab',{name:'Reviewed response',exact:true})).toBeVisible();await expect(page.getByLabel('Saved protocol example').locator('.pp-response-body .cm-content')).toContainText('pong');await expect(page.getByLabel('Captured request URL')).toHaveValue('https://example.test/graphql');const saved=page.getByLabel('Saved protocol example');await expect(saved.locator('.pp-panes')).toBeVisible();await expect(saved.getByLabel('Captured GraphQL query')).toHaveText('query { ping }');await saved.getByLabel('Captured GraphQL query').press('End');await saved.getByLabel('Captured GraphQL query').press('x');await expect(saved.getByLabel('Captured GraphQL query')).toHaveText('query { ping }');await expect(page.getByRole('tab',{name:'Reviewed response',exact:true}).getByLabel('Saved example')).toBeVisible();await saved.getByRole('button',{name:'Response headers',exact:true}).click();await expect(saved.getByText('Response headers were not captured in this saved example.')).toBeVisible();await saved.getByRole('button',{name:'Timeline',exact:true}).click();await expect(saved.getByText('No timing data',{exact:true})).toBeVisible();await saved.getByRole('button',{name:'Body',exact:true}).click();await saved.getByRole('button',{name:'Focus request',exact:true}).click();await expect(saved.locator('.pp-panes')).toHaveClass(/pp-response-collapsed/);await saved.getByRole('button',{name:'Restore request and response',exact:true}).click();await expect(saved.locator('.pp-panes')).toHaveClass(/pp-response-expanded/);await expect(page.getByRole('button',{name:'Execute',exact:true})).toHaveCount(0);await expect(saved.getByRole('button',{name:'Save example',exact:true})).toHaveCount(0);await expect(saved.getByRole('group',{name:'Request body editor tools'})).toHaveCount(0);expect(calls).toBe(1);
});

test('protocol headers and auth use REST forms, and GraphQL dispatch is direct',async({page})=>{
 let calls=0;await page.route('https://example.test/graphql',async route=>{if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type,x-test'}});return;}calls++;expect(route.request().headers()['x-test']).toBe('enabled');await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{data:{ping:'pong'}}});});
 await page.goto('/');await open(page,'GraphQL');await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');await page.getByRole('button',{name:'Headers',exact:true}).click();await page.getByRole('button',{name:'Add header',exact:true}).click();await page.getByLabel('Header key',{exact:true}).fill('X-Test');await page.getByLabel('Header value',{exact:true}).fill('enabled');
 await page.getByRole('button',{name:'Authorization',exact:true}).click();await expect(page.getByRole('combobox',{name:'Auth type',exact:true})).toContainText('No Auth');
 await page.getByRole('button',{name:'Execute',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.pp-response-body .cm-content')).toContainText('pong');expect(calls).toBe(1);
 await page.getByRole('navigation',{name:'Context panels'}).getByRole('button',{name:'History',exact:true}).click();await expect(page.getByRole('complementary',{name:'History'})).toContainText('/graphql');
 for(const module of ['gRPC','SSE']){await open(page,module);await page.getByRole('button',{name:module==='gRPC'?'Metadata':'Headers',exact:true}).click();await expect(page.getByRole('button',{name:'Add header',exact:true})).toBeVisible();await page.getByRole('button',{name:'Authorization',exact:true}).click();await expect(page.getByRole('combobox',{name:'Auth type',exact:true})).toBeVisible();}
});


test('protocol shell aligns the rail with tabs and reuses REST panel focus and collection variables',async({page})=>{
  await page.setViewportSize({width:1400,height:900});await page.goto('/');
  await open(page,'GraphQL');
  const geometry=await page.locator('.pp-proto-shared-shell').evaluate(el=>{const top=el.querySelector('.pp-tabs-bar').getBoundingClientRect().top;return Math.abs(top-el.querySelector('.pp-context-rail').getBoundingClientRect().top)<2&&Math.abs(top-el.querySelector('.pp-explorer').getBoundingClientRect().top)<2;});expect(geometry).toBe(true);
  await page.getByRole('button',{name:'Focus request',exact:true}).click();await expect(page.locator('.pp-panes')).toHaveClass(/pp-response-collapsed/);await expect(page.getByRole('button',{name:'Side-by-side',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Restore request and response',exact:true}).click();await page.getByRole('button',{name:'Maximize response panel',exact:true}).click();await expect(page.locator('.pp-proto .pp-request-pane')).toBeHidden();
  await page.getByRole('button',{name:'Restore response panel',exact:true}).click();await expect(page.locator('.pp-proto .pp-request-pane')).toBeVisible();
  await rename(page,'Variable query');await page.getByLabel('Endpoint URL',{exact:true}).fill('{{base_url}}/graphql');await page.getByRole('button',{name:'Save template',exact:true}).click();await approve(page,'Save template');
  const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});await explorer.getByRole('button',{name:/My Collection/}).first().click({button:'right'});await page.getByRole('menuitem',{name:'Variables',exact:true}).click();
  const dialog=page.getByLabel('Collection settings: My Collection',{exact:true});await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('tab',{name:'My Collection',exact:true})).toHaveAttribute('aria-selected','true');await dialog.getByRole('button',{name:'Add saved variable'}).click();await dialog.getByLabel('Variable name 1').fill('base_url');await dialog.getByLabel('Saved value of base_url').fill('https://example.test');await dialog.getByRole('button',{name:'Save settings'}).click();await expect(dialog.getByText(/Saved defaults updated/)).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('pakpost.protocol.templates.v1:graphql:')).map(k=>JSON.parse(localStorage.getItem(k))).find(d=>d.version===4)?.collections[0].variables[0].value)).toBe('https://example.test');
  await dialog.getByLabel('Saved value of base_url').fill('https://unsaved.example.test');
  const modules=page.getByRole('navigation',{name:'Main modules'});await modules.getByRole('button',{name:'WebSocket',exact:true}).click();await modules.getByRole('button',{name:'GraphQL',exact:true}).click();
  await expect(dialog.getByLabel('Saved value of base_url')).toHaveValue('https://unsaved.example.test');await dialog.getByLabel('Saved value of base_url').fill('https://example.test');
  await page.getByRole('tab',{name:'Variable query',exact:true}).click();
  const urlToken=page.locator('.pp-proto-urlbar .pp-var-token.pp-env-token-known');await expect(urlToken).toHaveText('{{base_url}}');await urlToken.hover();
  const preview=page.getByRole('dialog',{name:'Variable base_url',exact:true});await expect(preview.getByLabel('Resolved variable value')).toHaveText('https://example.test');await expect(preview.locator('.pp-var-popover-source')).toHaveText('Collection · My Collection');await preview.getByRole('button',{name:'Edit variable',exact:true}).click();await preview.getByLabel('Variable value').fill('https://session.example.test');await preview.getByRole('button',{name:'Save',exact:true}).click();await expect(preview).toHaveCount(0);
  await page.getByRole('tab',{name:'My Collection',exact:true}).click();await expect(dialog.getByLabel('Saved value of base_url')).toHaveValue('https://example.test');await expect(dialog.getByLabel('Session value of base_url')).toHaveValue('https://session.example.test');await page.getByRole('tab',{name:'Variable query',exact:true}).click();
  await page.getByRole('button',{name:'Operation variables',exact:true}).click();const vars=page.getByLabel('Variables (JSON object)',{exact:true});await vars.fill('{"id":"{{base_url}}"}');
  const bodyToken=vars.locator('.pp-cm-env-token-known');await expect(bodyToken).toHaveText('{{base_url}}');await bodyToken.hover();await expect(preview.getByLabel('Resolved variable value')).toHaveText('https://session.example.test');await expect(preview.locator('.pp-var-popover-source')).toHaveText('Collection · My Collection');await preview.getByRole('button',{name:'Edit variable',exact:true}).click();await preview.getByLabel('Variable value').fill('https://example.test');await preview.getByRole('button',{name:'Save',exact:true}).click();await expect(preview).toHaveCount(0);
  await page.keyboard.press('Control+s');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Save template',exact:true})).toBeDisabled();
  await explorer.getByRole('button',{name:'New collection',exact:true}).click();await page.getByLabel('Collection item name').fill('Destination');await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();
  await explorer.getByRole('button',{name:'Variable query',exact:true}).dragTo(explorer.locator('.pp-local-collection-head .pp-tree-row').filter({hasText:'Destination'}));
  await expect(page.locator('.pp-proto-urlbar .pp-var-token.pp-env-token-missing')).toHaveText('{{base_url}}');
  let calls=0;await page.route('https://example.test/**',async route=>{calls++;await route.abort();});await page.getByRole('button',{name:'Execute',exact:true}).click();
  await expect(page.locator('.pp-response-error')).toContainText('Unresolved variable: base_url');await expect(page.locator('.pp-proto-alert')).toHaveCount(0);expect(calls).toBe(0);

});

test('protocol beautify reuses REST tools and never formats binary or read-only data',async({page})=>{
  await page.goto('/');await open(page,'GraphQL');
  const query=page.getByLabel('GraphQL query / mutation',{exact:true});
  const beautify=page.locator('.pp-request-pane').getByRole('button',{name:'Beautify',exact:true});
  await query.fill('query GetUser{user{id name}}');await beautify.click();
  await expect.poll(()=>query.locator('.cm-line').allTextContents()).toEqual(['query GetUser {','  user {','    id','    name','  }','}','']);
  await query.fill('query {');await beautify.click();await expect(page.getByText('Cannot format: invalid syntax or size limit exceeded. Original text preserved.')).toBeVisible();await expect(query).toHaveText('query {');
  await query.fill('query { ping }');await query.press('Home');await page.getByRole('button',{name:'Toggle comment selection',exact:true}).click();await expect(query).toHaveText('# query { ping }');
  await page.getByRole('button',{name:'Operation variables',exact:true}).click();const vars=page.getByLabel('Variables (JSON object)',{exact:true});await vars.fill('{"id":1}');await beautify.click();await expect.poll(()=>vars.locator('.cm-line').allTextContents()).toEqual(['{','  "id": 1','}']);
  await open(page,'WebSocket');const message=page.getByLabel('Text message / saved message template',{exact:true});await message.fill('hello');await expect(beautify).toHaveCount(0);await message.fill('{"hello":true}');await beautify.click();await expect.poll(()=>message.locator('.cm-line').allTextContents()).toEqual(['{','  "hello": true','}']);
  await open(page,'gRPC');await expect(beautify).toHaveCount(0);await open(page,'SSE');await expect(beautify).toHaveCount(0);
});


test('protocol execution errors stay inside response or messages without a duplicate banner',async({page})=>{
  await page.goto('/');
  for(const [name,urlLabel,button] of [
    ['GraphQL','Endpoint URL','Execute'],
    ['WebSocket','WebSocket URL','Connect / reconnect'],
    ['gRPC','gRPC-Web server origin','Execute'],
    ['SSE','Endpoint URL','Connect / reconnect'],
  ]){
    await open(page,name);
    await page.getByLabel(urlLabel,{exact:true}).fill('{{missing_url}}');
    await page.getByRole('button',{name:button,exact:true}).click();
    await expect(page.locator('.pp-response-error')).toContainText('Unresolved variable: missing_url');
    await expect(page.locator('.pp-proto-alert')).toHaveCount(0);
  }
  await open(page,'GraphQL');
  await page.getByRole('button',{name:'Subscription',exact:true}).click();
  await page.getByLabel('GraphQL WebSocket URL',{exact:true}).fill('{{missing_url}}');
  await page.getByRole('button',{name:'Connect / reconnect',exact:true}).click();
  await expect(page.locator('.pp-response-error')).toContainText('Unresolved variable: missing_url');
  await expect(page.locator('.pp-proto-alert')).toHaveCount(0);
});


test('protocol environment quick edits use the shared active environment across modules',async({page})=>{
  await page.addInitScript(()=>{
    if(!localStorage.getItem('pakpost_guest_envs'))localStorage.setItem('pakpost_guest_envs',JSON.stringify([{id:'protocol-dev',name:'Protocol Dev',variables:[{key:'base_url',value:'https://example.test',isSecret:false}]}]));
    localStorage.setItem('pakpost_environment_selections_v6',JSON.stringify({local:'protocol-dev'}));
  });
  await page.goto('/');await expect(page.getByRole('combobox',{name:'Active environment'})).toContainText('Protocol Dev');
  for(const [name,label] of [['GraphQL','Endpoint URL'],['WebSocket','WebSocket URL'],['gRPC','gRPC-Web server origin'],['SSE','Endpoint URL']]){
    await open(page,name);await page.getByLabel(label,{exact:true}).fill('{{base_url}}');
    const token=page.locator('.pp-proto-urlbar .pp-env-token-known');await expect(token).toHaveText('{{base_url}}');await token.hover();
    const preview=page.getByRole('dialog',{name:'Variable base_url',exact:true});await expect(preview.locator('.pp-var-popover-source')).toHaveText('Environment · Protocol Dev');
    await preview.getByRole('button',{name:'Edit variable',exact:true}).click();await preview.getByLabel('Variable value').fill(`https://${name.toLowerCase()}.example.test`);await preview.getByRole('button',{name:'Save',exact:true}).click();await expect(preview).toHaveCount(0);
    await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('pakpost_guest_envs'))[0].variables[0].value)).toBe(`https://${name.toLowerCase()}.example.test`);
  }
});
